import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Agent, Board, Task } from '../types'
import { agentOf, linesOf, withAgents } from './agents'
import {
  SHELLS,
  add,
  answerOf,
  backgroundTask,
  commandTitle,
  contextOf,
  end,
  endedTask,
  engineLimits,
  merge,
  overheadOf,
  planLimits,
  sessionOf,
  shellName,
} from './data'
import { conversation } from './talk'
import { glance, panel } from './view'
import type { Act, AppPane, Ui } from './view'

const PANE = 'pixel-panel'
const TITLE = 'Aktywność'
/** Kept across sessions: whether the person last left the panel open. */
const IS_ON = 'isOn'
/** How the last open went and the room the app gave, for when the panel does not look or show right. */
const LAST_OPEN = 'lastOpen'
const LAST_ROOM = 'lastRoom'
/** How the app answered when last asked for an agent's conversation, for when a click seems to do nothing. */
const LAST_VIEW = 'lastView'
/** Kept across sessions: whether the person left the agents at work folded, what has ended, and the commands. */
const IS_FOLDED = 'isFolded'
const IS_ENDED_FOLDED = 'isEndedFolded'
const ARE_TASKS_FOLDED = 'areTasksFolded'
/** How many of its newest messages an agent's conversation is read from. */
const STEPS = 120

const NOBODY: Board['live'] = { agents: [], commands: [] }
const EMPTY: Board = {
  now: 0,
  context: { before: 0 },
  overhead: { tools: 0, rules: 0 },
  limits: [],
  tasks: [],
  agents: [],
  isListOpen: true,
  areTasksOpen: true,
  isEndedOpen: true,
  isAllShown: false,
  areAllTasksShown: false,
  isAllEndedShown: false,
  live: NOBODY,
  remote: 'unknown',
  isWorking: false,
  isRefreshing: false,
}
const board = atom({ plugin: 'pixel-panel', key: 'board' } as const, EMPTY, { shape: 'board-9' })

const patch = ($: EngineInterface, change: Partial<Board>) => update($, board, now => ({ ...now, ...change }))

const alter = ($: EngineInterface, change: (live: Board['live']) => Board['live']) =>
  update($, board, old => ({ ...old, live: change(old.live) }))

/** Lets work run on past its hook. What it cannot do, as when the mod reloads, only the log hears. */
function run($: EngineInterface, work: Promise<unknown>): void {
  work.catch((error: unknown) => $.ui.log(`pixel-panel: ${String(error)}`))
}

const myPane = async ($: EngineInterface) => (await $.ui.panes()).find(pane => pane.id === PANE)

/** On screen, kept until the app's window joins the session, or kept for want of room. */
type Opened = 'shown' | 'waiting' | 'cramped'

/**
 * Opens the panel beside the chat, in front, and has the fox run in from the start. One that is there
 * already, undrawn or minimized or behind another tab, is closed first: the app picks the seat only
 * as it first shows a pane.
 */
async function openPanel($: EngineInterface): Promise<Opened> {
  if ((await myPane($)) !== undefined) {
    await $.ui.close({ id: PANE })
  }
  await update($, board, old => ({ ...old, context: { ...old.context, before: 0 } }))
  const opened = await $.ui.open({ id: PANE, title: TITLE })
  await $.store.set(LAST_OPEN, opened.isPlaced ? 'shown' : opened.reason)
  if (opened.isPlaced) {
    return 'shown'
  }
  if (!opened.reason.startsWith('no-surface')) {
    return 'cramped'
  }
  // A session that was put to sleep wakes with the command, a moment before its window joins. The
  // engine keeps the pane and draws it then, so this only waits to say what is true.
  for (let tries = 0; tries < 8; tries += 1) {
    await $.clock.sleep(200)
    if ((await myPane($))?.isPlaced === true) {
      return 'shown'
    }
  }

  return 'waiting'
}

const OPENED: Record<Opened, string> = {
  shown: 'Panel otwarty. Wpisz /panel, aby go zamknąć.',
  waiting: 'Panel pokaże się sam, gdy okno połączy się z tą rozmową.',
  cramped: 'Za mało miejsca na panel. Poszerz okno i wpisz /panel jeszcze raz.',
}

/** Asks one of the desktop app's own tools. Undefined outside the app, or when it refuses. */
async function ask($: EngineInterface, server: string, tool: string, args: Record<string, unknown>) {
  try {
    return answerOf(await $.mcp.call(server, tool, args))
  } catch {
    return undefined
  }
}

async function gitOf($: EngineInterface, path: string): Promise<Board['git']> {
  try {
    const copy = await $.vcs.detect({ path })
    if (copy === null) {
      return undefined
    }
    const diff = await $.vcs.diff({ path, vcs: copy.vcs, base: 'head', isStatOnly: true })
    const files = diff.unknown === undefined ? diff.files : []

    return {
      branch: copy.branch ?? copy.revision?.slice(0, 7) ?? '?',
      files: files.length,
      added: files.reduce((sum, file) => sum + file.added, 0),
      removed: files.reduce((sum, file) => sum + file.removed, 0),
    }
  } catch {
    return undefined
  }
}

/** The context as newly read. What it was before stays, so the picture can walk from there. */
function filled(old: Board['context'], used: number | undefined, size: number | undefined): Board['context'] {
  if (used === undefined || used === old.used) {
    return { ...old, size: size ?? old.size }
  }

  return { used, size: size ?? old.size, before: old.used ?? 0 }
}

/** What Claude is doing has changed: the fox gets up or sits down where it is, with no walk to repeat. */
const setWorking = ($: EngineInterface, isWorking: boolean) =>
  update($, board, old => ({ ...old, isWorking, context: { ...old.context, before: old.context.used ?? 0 } }))

/** The figures the engine already holds: free, so they follow every answer. */
async function measure($: EngineInterface): Promise<void> {
  const [now, usage] = await Promise.all([$.clock.now(), $.session.usage()])
  await update($, board, old => {
    const fresh = engineLimits(usage.rateLimits)
    const known = old.limits.map(limit => fresh.find(one => one.key === limit.key) ?? limit)
    const added = fresh.filter(limit => !old.limits.some(one => one.key === limit.key))

    return {
      ...old,
      now,
      context: filled(old.context, usage.context.tokens, usage.context.window),
      limits: [...added, ...known],
    }
  })
}

/** The readings of the agents, numbered: one overtaken by a later one is dropped, or tokens would count twice. */
let asked = 0
let taken = 0

async function readAgents($: EngineInterface): Promise<void> {
  const turn = (asked += 1)
  const [listed, now] = await Promise.all([$.agent.list(), $.clock.now()])
  if (turn < taken) {
    return
  }
  taken = turn
  await update($, board, old => ({ ...old, agents: withAgents(old.agents, listed.map(agentOf), now) }))
}

/** Reads an agent's conversation into the panel. */
async function readTalk($: EngineInterface, agentId: string): Promise<void> {
  const rows = await $.session.messages({ agentId, last: STEPS })
  const talk = Array.isArray(rows)
    ? { agentId, lines: linesOf(rows), isCut: rows.length === STEPS }
    : { agentId, lines: [], isGone: true }
  await patch($, { talk })
}

/** The looking at agents every few seconds, while any is at work. */
let watching: Timer | undefined

/** Reads again what the agents are at, and the conversation the panel shows. Ends the looking with the last of them. */
async function look($: EngineInterface): Promise<void> {
  await readAgents($)
  const { agents, talk } = await read($, board)
  if (talk !== undefined) {
    await readTalk($, talk.agentId)
  }
  if (!agents.some(agent => agent.status === 'running')) {
    watching?.cancel()
    watching = undefined
  }
}

function watch($: EngineInterface): void {
  watching ??= $.clock.every(3000, () => run($, look($)))
}

/**
 * Shows an agent's conversation: the real one, in the app's main view, or where the app does not move,
 * as for an agent it let go of, a plainer one in the panel.
 */
async function openAgent($: EngineInterface, agent: Agent): Promise<void> {
  const deny = await $.ui.view({ agentId: agent.id }).then(
    shown => shown.deny,
    (error: unknown) => String(error),
  )
  await $.store.set(LAST_VIEW, deny ?? 'shown')
  if (deny !== undefined) {
    await readTalk($, agent.id)
    // What an agent at work does last is what one looks for, and of one that is done, the whole. A
    // surface that cannot scroll for a mod shows the conversation all the same.
    await $.ui.scroll({ in: PANE, to: agent.status === 'running' ? 'end' : 'start' }).catch(() => undefined)
  }
}

/** Everything, the app's own tools included. */
async function refresh($: EngineInterface): Promise<void> {
  await patch($, { isRefreshing: true })
  try {
    const folder = await $.session.cwd()
    await Promise.all([
      measure($),
      readAgents($),
      $.session.model().then(model => patch($, { model })),
      gitOf($, folder).then(git => patch($, { folder, git })),
      ask($, 'ccd_session_mgmt', 'get_session', { session_id: 'self' }).then(
        session => session && patch($, sessionOf(session)),
      ),
      ask($, 'ccd_session_mgmt', 'get_usage', { session_id: 'self' }).then(async usage => {
        if (usage === undefined) {
          return
        }
        const { plan, limits } = planLimits(usage)
        const { used, size } = contextOf(usage)
        await update($, board, old => ({
          ...old,
          plan: plan ?? old.plan,
          limits: limits.length > 0 ? limits : old.limits,
          overhead: overheadOf(usage),
          context: old.context.used === undefined ? filled(old.context, used, size) : old.context,
        }))
      }),
    ])
  } catch (error) {
    $.ui.log(`pixel-panel: ${String(error)}`)
  } finally {
    await patch($, { isRefreshing: false, refreshedAt: await $.clock.now() })
  }
}

async function switchRemote($: EngineInterface, isOn: boolean): Promise<void> {
  await patch($, { remote: 'connecting', note: undefined })
  const answer = await ask($, 'ccd_session_mgmt', 'set_remote_control', { session_id: 'self', enabled: isOn })
  const session = await ask($, 'ccd_session_mgmt', 'get_session', { session_id: 'self' })
  await patch($, {
    ...(session === undefined ? { remote: 'unknown' as const } : sessionOf(session)),
    note: answer === undefined ? 'Nie udało się przełączyć. Użyj przełącznika w sekcji Environment aplikacji.' : undefined,
  })
}

/** Stops a task or an agent, and says so when it could not. */
async function stop($: EngineInterface, { id, title }: { id: string; title: string }): Promise<void> {
  const isStopped = await $.tool.call({ tool: 'TaskStop', task_id: id }).then(
    ran => ran.deny === undefined,
    () => false,
  )
  const now = await $.clock.now()
  await update($, board, old => ({
    ...old,
    tasks: isStopped ? end(old.tasks, id, now) : old.tasks,
    note: isStopped ? undefined : `Nie udało się zatrzymać: ${title}`,
  }))
  await readAgents($)
}

const PANES: Record<AppPane, string> = { diff: 'Zmiany', terminal: 'Terminal', tasks: 'Zadania' }

/** The app's name for the tab of a pane that a mod drew. */
const MOD_TAB = 'other'

/** The app's tab of a kind: whether one is in front, and a terminal's id. Undefined when it lists none. */
async function tabOf($: EngineInterface, kind: string): Promise<{ isShown: boolean; id?: string } | undefined> {
  const layout = await ask($, 'ccd_view', 'get_layout', {})
  const tabs = (Array.isArray(layout?.tabs) ? (layout.tabs as Record<string, unknown>[]) : []).filter(
    one => one.pane === kind,
  )
  const tab = tabs.find(one => one.shown === true) ?? tabs[0]

  return tab && { isShown: tab.shown === true, id: typeof tab.tab_id === 'string' ? tab.tab_id : undefined }
}

/**
 * Brings one of the app's own panes to the front. The app opens a new one behind the tab the person
 * is in, which is this panel, and raises it when asked again.
 */
async function showPane($: EngineInterface, pane: AppPane): Promise<void> {
  const show = async (args: Record<string, unknown> = {}) => {
    const { isError } = await $.mcp.call('ccd_view', 'show_pane', { pane, ...args })
    if (isError) {
      throw new Error('refused')
    }
  }
  try {
    await patch($, { note: undefined })
    await show()
    for (let tries = 0; tries < 3; tries += 1) {
      await $.clock.sleep(200)
      const tab = await tabOf($, pane)
      if (tab?.isShown === true) {
        return
      }
      await show(tab?.id === undefined ? {} : { tab_id: tab.id })
    }
  } catch (error) {
    $.ui.log(`pixel-panel: ${pane}: ${String(error)}`)
    await patch($, { note: `Aplikacja nie otworzyła okienka „${PANES[pane]}”.` })
  }
}

/**
 * A panel left open comes back by itself: with the window in a conversation that has begun, and with
 * the first prompt in a new one, which has nothing to show before it.
 */
let isDue = false
let isBegun = false

/** Takes a list of running tasks as the whole of what runs. */
async function take($: EngineInterface, running: Task[], isAll: boolean): Promise<void> {
  const now = await $.clock.now()
  await update($, board, old => ({ ...old, tasks: merge(old.tasks, running, now), live: isAll ? NOBODY : old.live }))
}

async function finish($: EngineInterface, id: string): Promise<void> {
  const now = await $.clock.now()
  await update($, board, old => ({ ...old, tasks: end(old.tasks, id, now) }))
}

/** What the person left: whether the panel was open, and which lists were folded. */
async function recall($: EngineInterface): Promise<void> {
  if ((await myPane($)) !== undefined) {
    // It stayed up through a reload of the mod, which counts as left open.
    await $.store.set(IS_ON, true)
  } else {
    isDue = (await $.store.get(IS_ON)) === true
  }
  // Nobody heard what ended while the mod was away.
  const [isFolded, isEndedFolded, areTasksFolded] = await Promise.all([
    $.store.get(IS_FOLDED),
    $.store.get(IS_ENDED_FOLDED),
    $.store.get(ARE_TASKS_FOLDED),
  ])
  await patch($, {
    live: NOBODY,
    isListOpen: isFolded !== true,
    isEndedOpen: isEndedFolded !== true,
    areTasksOpen: areTasksFolded !== true,
  })
}

/** Someone looks on. The first time everything is read and kept fresh, and later what has grown old is read again. */
async function begin($: EngineInterface): Promise<void> {
  if (isBegun) {
    const { refreshedAt = 0 } = await read($, board)
    if ((await $.clock.now()) - refreshedAt > 30_000) {
      await refresh($)
    }

    return
  }
  isBegun = true
  // The countdowns move by the minute.
  $.clock.every(60_000, () => run($, measure($)))
  if (isDue && (await $.session.turns()) > 0 && (await openPanel($)) === 'shown') {
    isDue = false
  }
  await refresh($)
  // Agents may have been at work before anyone looked. With none, the first look is the last.
  watch($)
}

export const register: Register = on => {
  // Where the app last drew the panel, so that /panel knows whether to grow it or close it.
  let seat: string | undefined
  let room = ''

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'panel', description: 'Otwórz lub zamknij panel aktywności' })
    await recall($)
    // In the desktop app a session starts before its window joins it, and nobody looks on yet. When the
    // mod reloads the window is there already, and does not join again.
    if (e.isInteractive || (await $.session.surfaces()).length > 0) {
      run($, begin($))
    }

    return next(e)
  })

  on('session.attach', ($, e, next) => {
    run($, begin($))

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (isDue) {
      isDue = false
      // Undrawn too: what opens with a prompt gets room that what opens by itself may not.
      if ((await myPane($))?.isPlaced !== true) {
        run($, openPanel($))
      }
    }

    return next(e)
  })

  on('command.run', { command: 'panel' }, async $ => {
    isDue = false
    const isBehind = (await tabOf($, MOD_TAB))?.isShown === false
    const isUp = (await myPane($))?.isPlaced === true && seat !== 'widget' && !isBehind
    await $.store.set(IS_ON, !isUp)
    if (isUp) {
      await $.ui.close({ id: PANE })

      return { text: 'Panel zamknięty. Wpisz /panel, aby go otworzyć.' }
    }
    run($, refresh($))

    return { text: OPENED[await openPanel($)] }
  })

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE && e.origin.kind === 'person') {
      isDue = false
      await $.store.set(IS_ON, false)
    }

    return next(e)
  })

  on('session.measure', ($, e, next) => {
    run($, measure($))

    return next(e)
  })

  on('turn.start', ($, e, next) => {
    const { agentId } = e
    if (agentId === undefined) {
      run($, setWorking($, true))
    } else {
      const begin = alter($, live => ({ ...live, agents: [...live.agents.filter(id => id !== agentId), agentId] }))
      run($, begin.then(() => readAgents($)))
      watch($)
    }

    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    const { agentId } = e
    if (agentId === undefined) {
      run($, setWorking($, false).then(() => refresh($)))
    } else {
      const finish = alter($, live => ({
        agents: live.agents.filter(id => id !== agentId),
        commands: live.commands.filter(command => command.agentId !== agentId),
      }))
      run($, finish.then(() => readAgents($)))
    }

    return next(e)
  })

  // Commands. One left running is a task: seen as it starts, listed whole as a turn stops, ended by its
  // notice. One an agent waits for counts while it runs. The main conversation's own are in the chat.
  on('tool.call', { tool: SHELLS }, async ($, e, next) => {
    const { agentId, tool_use_id: call } = e
    const title = commandTitle(e)
    const shell = shellName(e.tool)
    const without = (live: Board['live']) => live.commands.filter(command => command.id !== call)
    const begun =
      agentId === undefined
        ? undefined
        : alter($, live => ({ ...live, commands: [...without(live), { id: call, agentId, title, shell }] }))
    if (begun !== undefined) {
      // By its first command an agent has made a request, which tells how hard it thinks.
      run($, begun.then(() => readAgents($)))
    }
    try {
      const ran = await next(e)
      const id = ran.deny === undefined ? backgroundTask(ran.result) : undefined
      if (id !== undefined) {
        run($, update($, board, old => ({ ...old, tasks: add(old.tasks, { id, kind: 'shell', title, isRunning: true, shell }) })))
      }

      return ran
    } finally {
      if (begun !== undefined) {
        // After the first write, or a quick command would be taken off before it was put on.
        run($, begun.then(() => alter($, live => ({ ...live, commands: without(live) }))))
      }
    }
  })

  on('classic.Stop', ($, e, next) => {
    const listed = e.background_tasks
    if (listed !== undefined) {
      const running = listed
        // Agents have a list of their own, which says more of them.
        .filter(task => task.type !== 'subagent' && task.type !== 'teammate')
        .map(
          (task): Task => ({
            id: task.id,
            kind: task.type,
            title: (task.description || task.command || task.name || task.type).slice(0, 120),
            isRunning: true,
          }),
        )
      run($, take($, running, listed.length === 0))
    }

    return next(e)
  })

  on('session.receive', ($, e, next) => {
    const id = e.origin.kind === 'task-notification' ? endedTask(e.text) : undefined
    if (id !== undefined) {
      run($, finish($, id))
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { placement, bodyColumns, scroll } = e.props
    seat = placement
    const given = `${placement}: ${bodyColumns} × ${scroll.bodyRows}, window ${e.viewport?.columns ?? '?'}`
    if (given !== room) {
      room = given
      $.store.set(LAST_ROOM, given).catch(() => undefined)
    }
    const elements: Ui = $.ui.resolve(e)
    const now = await read($, board)
    if (placement === 'widget') {
      return glance(elements, now, bodyColumns)
    }
    const act: Act = {
      show: pane => run($, showPane($, pane)),
      switchRemote: isOn => run($, switchRemote($, isOn)),
      stop: task => run($, stop($, task)),
      stopAgent: agent => run($, stop($, agent)),
      refresh: () => run($, refresh($)),
      open: agent => openAgent($, agent),
      toMain: async () => {
        await $.ui.view({})
      },
      back: () => run($, patch($, { talk: undefined })),
      toggleAgents: () => {
        const isListOpen = !now.isListOpen
        run($, patch($, { isListOpen }))
        run($, $.store.set(IS_FOLDED, !isListOpen))
      },
      toggleTasks: () => {
        const areTasksOpen = !now.areTasksOpen
        run($, patch($, { areTasksOpen }))
        run($, $.store.set(ARE_TASKS_FOLDED, !areTasksOpen))
      },
      toggleAllTasks: () => run($, patch($, { areAllTasksShown: !now.areAllTasksShown })),
      toggleEnded: () => {
        const isEndedOpen = !now.isEndedOpen
        run($, patch($, { isEndedOpen }))
        run($, $.store.set(IS_ENDED_FOLDED, !isEndedOpen))
      },
      toggleAll: () => run($, patch($, { isAllShown: !now.isAllShown })),
      toggleAllEnded: () => run($, patch($, { isAllEndedShown: !now.isAllEndedShown })),
    }
    const { talk } = now
    if (talk !== undefined) {
      return conversation(elements, talk, now.agents.find(agent => agent.id === talk.agentId), act)
    }

    return panel(elements, now, act, bodyColumns, e.props.view.agentId)
  })
}
