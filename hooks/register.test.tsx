import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { AgentInfo, On, SessionMessage } from 'claude-code'

import {
  activityText, baseName, countdown, dayName, dayOf, endedTask, grouped, levelOf, merge, modelName, overheadOf, partsOf, planLimits, short,
  shortfall,
} from './data'
import { agentOf, linesOf, thinking, tokensText, withAgents } from './agents'
import { strip } from './art'

const NOW = Date.parse('2026-12-22T19:57:00Z')
const HOUR = 3_600_000
/** Generous, since a busy computer takes its time. */
const SLOW = { timeoutMs: 60_000 }

const pane = (surface: 'desktop' | 'terminal', placement: 'dock' | 'widget' = 'dock', bodyColumns = 44) =>
  ({
    plugin: 'pixel-panel',
    component: 'Pane',
    requestId: 'pixel-panel',
    surface,
    props: {
      title: 'Aktywność',
      isFocused: false,
      bodyColumns,
      placement,
      scroll: { offset: 0, bodyRows: 40 },
      view: {},
    },
  }) as const
/** As the desktop app starts a session: drawing nowhere yet, and with nobody at a terminal. */
const START = { cwd: '/praca/projekt', surface: null, isInteractive: false } as const
const WINDOW = { surface: 'desktop', clientId: 'window' } as const
/** The session starts, and its window joins a moment later. */
const enter = async ($: Parameters<TestBody>[0]) => {
  await $.session.start(START)
  await $.session.attach(WINDOW)
}
const COMMAND = {
  command: 'panel',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const
const json = (value: unknown) => ({
  value: { isError: false, content: [{ type: 'text', text: JSON.stringify(value) }] },
})
const USAGE = {
  plan: {
    plan: 'Max',
    windows: [
      { label: '5-hour limit', percentUsed: 15, resetsAt: '2026-12-23T00:00:00Z' },
      { label: 'Weekly · all models', percentUsed: 76, resetsAt: '2026-12-29T14:00:00Z' },
      { label: 'Weekly · Fable', percentUsed: 0, resetsAt: '2026-12-29T14:00:00Z' },
    ],
  },
  context: {
    categories: [
      { name: 'Messages', tokens: 222_172 },
      { name: 'MCP tools', tokens: 30_713 },
      { name: 'System tools', tokens: 16_454 },
      { name: 'System prompt', tokens: 24_000 },
      { name: 'Free space', tokens: 700_000 },
    ],
  },
}

/** An agent as the engine lists it. */
const info = (id: string, more: Partial<AgentInfo> = {}): AgentInfo => ({
  id,
  description: `Zadanie ${id}`,
  label: `Zadanie ${id}`,
  type: 'Explore',
  status: 'running',
  kind: 'local_agent',
  taskStatus: 'running',
  startTime: NOW + Number(id.slice(1)),
  cwd: '/praca/projekt',
  tokenCount: 0,
  tokenSamples: [],
  hasRow: true,
  model: 'claude-opus-5-6',
  lastRequest: { at: NOW, model: 'claude-opus-5-6', effort: 'high' },
  ...more,
})
/** So many tokens, and many more read again from the cache, which are not counted. */
const usage = (tokens: number): AgentInfo['usage'] => [
  {
    model: 'claude-opus-5-6',
    input_tokens: 100,
    output_tokens: 200,
    cache_creation_input_tokens: tokens - 300,
    cache_read_input_tokens: 900_000,
  },
]
const TALK: SessionMessage[] = [
  { role: 'user', text: 'Znajdź błąd.<system-reminder>dla modelu</system-reminder>', toolUses: [] },
  {
    role: 'assistant',
    text: 'Sprawdzam **testy**.',
    toolUses: [
      { tool_use_id: 'u1', tool: 'Bash', input: { command: 'npm test', description: 'Testy' }, text: 'źle', isError: true },
      { tool_use_id: 'u2', tool: 'Read', input: { file_path: '/praca/projekt/src/a.ts' }, text: 'ok' },
    ],
  },
  { role: 'user', text: '', toolUses: [], toolResults: [] },
  { role: 'assistant', text: 'Błąd jest w a.ts.', toolUses: [] },
]

/** Stands for the engine and the desktop app beneath the mod. */
function world(on: On, isInApp = true, stored: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on, stored)
  const seen = {
    calls: [] as string[],
    opened: 0,
    used: 294_468,
    turns: 0,
    surfaces: [] as 'desktop'[],
    folder: '/praca/projekt',
    /** How often the agents were asked for. */
    looks: 0,
    /** The agents the engine holds. */
    agents: [] as AgentInfo[],
    /** Whose conversation the app's main view shows, and why it would not show one. */
    viewed: undefined as string | undefined,
    noView: undefined as string | undefined,
    /** Holds a command back until the test lets it end. */
    held: undefined as Promise<void> | undefined,
    /** Why the app does not place the pane, when it does not. */
    reason: undefined as string | undefined,
    pane: undefined as boolean | undefined,
    remote: 'off',
    /** The app's own tabs, by kind, and whether each is in front. */
    tabs: {} as Record<string, boolean>,
    settle: () => clock.advance(0),
    wait: () => clock.advance(1000),
  }
  on('command.register', () => ({ value: { command: 'panel' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => {
    seen.surfaces = ['desktop']

    return { clientId: e.clientId }
  })
  on('session.surfaces', () => ({ value: seen.surfaces }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('ui.open', () => {
    seen.opened += 1
    seen.pane = seen.reason === undefined

    return { value: seen.reason === undefined ? { isPlaced: true } : { isPlaced: false, reason: seen.reason } }
  })
  on('ui.close', () => {
    seen.pane = undefined

    return { value: undefined }
  })
  on('ui.panes', () => ({
    value:
      seen.pane === undefined
        ? []
        : [{ id: 'pixel-panel', title: 'Aktywność', isShown: seen.pane, isFocused: false, isPlaced: seen.pane }],
  }))
  on('session.cwd', () => ({ value: seen.folder }))
  on('session.model', () => ({ value: 'claude-opus-5-6' }))
  on('session.turns', () => ({ value: seen.turns }))
  on('session.usage', () => ({
    value: {
      startedAt: NOW,
      context: { tokens: seen.used, window: 1_000_000 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 15, resetsAt: '2026-12-23T00:00:00Z' }],
    },
  }))
  on('agent.list', () => {
    seen.looks += 1

    return { value: seen.agents }
  })
  on('ui.view', (_, e) => {
    if (seen.noView !== undefined) {
      return { value: { deny: seen.noView } }
    }
    seen.viewed = e.agentId

    return { value: {} }
  })
  on('session.messages', (_, e) => ({ value: e.agentId === 'a9' ? { deny: 'gone' } : TALK }))
  on('vcs.detect', () => null)
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', { tool: /^(Bash|PowerShell)$/ }, async (_, e) => {
    await seen.held
    const isLeft = 'run_in_background' in e && e.run_in_background === true

    return { result: { stdout: '', stderr: '', interrupted: false, ...(isLeft && { backgroundTaskId: 'b1' }) } }
  })
  on('tool.call', { tool: 'TaskStop' }, (_, e) => {
    seen.calls.push(`stop ${String(e.task_id)}`)

    return { result: {} }
  })
  on('mcp.call', (_, e) => {
    if (!isInApp) {
      throw new Error('no such server')
    }
    seen.calls.push(e.tool)
    if (e.tool === 'show_pane') {
      // As the app does: a new pane opens behind the one in front, and a second ask raises it.
      const name = String(e.args.pane)
      seen.tabs[name] = name in seen.tabs

      return json({ open_panes: Object.keys(seen.tabs) })
    }
    if (e.tool === 'get_layout') {
      return json({ tabs: Object.entries(seen.tabs).map(([name, shown]) => ({ pane: name, shown, tab_id: '0' })) })
    }
    if (e.tool === 'set_remote_control') {
      seen.remote = 'on'

      return json({ state: 'on' })
    }

    return json(
      e.tool === 'get_session' ? { effort: 'max', permissionMode: 'auto', remoteControlState: seen.remote } : USAGE,
    )
  })

  return seen
}

test('the panel shows context, limits, tasks and environment', SLOW, async ($, on) => {
  const seen = world(on)
  await enter($)
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'Serwer', run_in_background: true })
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  for (const words of [
    /^294\u00a0468 \/ 1\u00a0000\u00a0000$/, /^Kontekst\s+29%$/, /^Rozmowa$/, /^223\u00a0301$/, /^Wolne$/, /^705\u00a0532$/,
    /^5 godzin$/, /^Tydzień$/, /^Reset za 4 h 3 min$/, /^Serwer$/, /^projekt$/, /^Opus 5\.6 · max$/, /^Odświeżono przed chwilą$/,
  ]) {
    expect(await ui.find({ type: 'Text', text: words })).toBeDefined()
  }
  // A model's own weekly limit stays out until some of it is used.
  expect(await ui.find({ type: 'Text', text: /Fable/ })).toBeUndefined()
  await ui.unmount()
})

test('the dot counts agents and their commands as they come and go', SLOW, async ($, on) => {
  const seen = world(on)
  await enter($)
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  expect(await has(/^nic nie działa$/)).toBe(true)

  // Two agents start. One waits for a command, the other leaves one running.
  seen.agents = [info('a1'), info('a2', { model: 'claude-haiku-5-5', lastRequest: { at: NOW, model: 'claude-haiku-5-5' } })]
  await $.turn.start({ text: 'a', turnId: 't1', agentId: 'a1' })
  await $.turn.start({ text: 'b', turnId: 't2', agentId: 'a2' })
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', description: 'Serwer', run_in_background: true, agentId: 'a2' })
  let release = () => {}
  seen.held = new Promise(done => { release = done })
  const slow = $.tool.call({ tool: 'Bash', command: 'npm test', description: 'Testy', agentId: 'a1' })
  await seen.settle()
  expect(await has(/^2 agentów · 2 bash$/)).toBe(true)
  expect(await has(/^bash: Testy$/)).toBe(true)
  expect(await has(/^Haiku 5\.5$/)).toBe(true)

  release()
  await slow
  await seen.settle()
  expect(await has(/^2 agentów · 1 bash$/)).toBe(true)

  // What the main conversation runs itself is in the chat, and not in the background.
  seen.held = new Promise(done => { release = done })
  const own = $.tool.call({ tool: 'Bash', command: 'ls' })
  await seen.settle()
  expect(await has(/^2 agentów · 1 bash$/)).toBe(true)
  release()
  await own

  seen.agents = [info('a1', { status: 'completed' }), info('a2')]
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', agentId: 'a1', reason: 'answer' })
  await seen.settle()
  expect(await has(/^1 agent · 1 bash$/)).toBe(true)
  expect(await has(/^Zakończone$|▾ Zakończone$/)).toBe(true)
  await ui.unmount()
})

test('on Windows the folder is named right and PowerShell commands count too', SLOW, async ($, on) => {
  const seen = world(on)
  seen.folder = 'C:\\Users\\ja\\projekt'
  seen.agents = [info('a1')]
  await enter($)
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  expect(await has(/^projekt$/)).toBe(true)

  await $.tool.call({ tool: 'PowerShell', command: 'npm run dev', description: 'Serwer', run_in_background: true } as never)
  await $.tool.call({ tool: 'Bash', command: 'npm run watch', run_in_background: true })
  let release = () => {}
  seen.held = new Promise(done => { release = done })
  const slow = $.tool.call({ tool: 'PowerShell', command: 'Get-ChildItem', agentId: 'a1' } as never)
  await seen.settle()
  expect(await has(/^PowerShell: Get-ChildItem$/)).toBe(true)
  release()
  await slow
  await ui.unmount()
})

test('the level shows once the first request tells it, and the looking ends with the agents', SLOW, async ($, on) => {
  const seen = world(on)
  await enter($)
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  seen.agents = [info('a1', { lastRequest: undefined })]
  await $.turn.start({ text: 'a', turnId: 't1', agentId: 'a1' })
  await seen.settle()
  expect(await has(/^Opus 5\.6$/)).toBe(true)
  seen.agents = [info('a1')]
  for (let i = 0; i < 4; i += 1) {
    await seen.wait()
  }
  expect(await has(/^Opus 5\.6 · high$/)).toBe(true)

  seen.agents = [info('a1', { status: 'completed' })]
  for (let i = 0; i < 4; i += 1) {
    await seen.wait()
  }
  expect(await has(/▾ Zakończone$/)).toBe(true)
  const asked = seen.looks
  for (let i = 0; i < 8; i += 1) {
    await seen.wait()
  }
  expect(seen.looks).toBe(asked)
  await ui.unmount()
})

test('the agents fold and unfold, and the choice is kept', SLOW, async ($, on) => {
  const seen = world(on)
  seen.agents = [info('a1'), info('a2', { status: 'completed' })]
  await enter($)
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  const names = async () => (await ui.findAll({ type: 'Text', text: /^Zadanie a\d$/ })).map(found => found.text)
  expect(await names()).toEqual(['Zadanie a1', 'Zadanie a2'])
  await ui.press({ key: 'agents' })
  await seen.settle()
  expect(await names()).toEqual(['Zadanie a2'])
  await ui.press({ key: 'ended' })
  await seen.settle()
  expect(await names()).toEqual([])

  await enter($)
  await seen.settle()
  expect(await names()).toEqual([])
  await ui.press({ key: 'agents' })
  await seen.settle()
  await ui.press({ key: 'ended' })
  await seen.settle()
  expect(await names()).toEqual(['Zadanie a1', 'Zadanie a2'])
  await ui.unmount()
})

test('long lists open whole, and what has ended stands apart', SLOW, async ($, on) => {
  const seen = world(on)
  seen.agents = [
    ...Array.from({ length: 8 }, (_, i) => info(`a${i + 1}`)),
    ...Array.from({ length: 14 }, (_, i) => info(`a${i + 11}`, { status: 'completed', usage: usage(1000) })),
  ]
  await enter($)
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  const count = async () => (await ui.findAll({ type: 'Text', text: /^Zadanie a\d+$/ })).length
  expect(await count()).toBe(6 + 5)
  await ui.press({ key: 'all' })
  await seen.settle()
  expect(await count()).toBe(8 + 5)
  await ui.press({ key: 'all-ended' })
  await seen.settle()
  expect(await count()).toBe(8 + 14)
  expect(await ui.find({ type: 'Text', text: /^14 tys\. tokenów$/ })).toBeDefined()
  await ui.press({ key: 'all-ended' })
  await seen.settle()
  expect(await count()).toBe(8 + 5)
  await ui.unmount()
})

test('commands have a list of their own, with those agents wait for, and it folds', SLOW, async ($, on) => {
  const seen = world(on)
  seen.agents = [info('a1')]
  await enter($)
  await $.tool.call({ tool: 'Bash', command: 'python sym.py', description: 'Symulacja', run_in_background: true })
  let release = () => {}
  seen.held = new Promise(done => { release = done })
  const slow = $.tool.call({ tool: 'Bash', command: 'npm test', description: 'Testy', agentId: 'a1' })
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  expect([await has(/▾ Polecenia$/), await has(/^Symulacja$/), await has(/^bash · agent: Zadanie a1$/)]).toEqual([true, true, true])
  await ui.press({ key: 'commands' })
  await seen.settle()
  expect([await has(/▸ Polecenia$/), await has(/^Symulacja$/), await has(/^Zadanie a1$/)]).toEqual([true, false, true])
  await enter($)
  await seen.settle()
  expect(await has(/^Symulacja$/)).toBe(false)
  release()
  await slow
  await ui.unmount()
})

test('tokens count to the day they were used on', () => {
  const day = 24 * HOUR
  const at = (tokens: number, more: Partial<AgentInfo> = {}) => [agentOf(info('a1', { usage: usage(tokens), ...more }))]
  const [today, tomorrow] = [dayOf(NOW), dayOf(NOW + day)]
  const first = withAgents([], at(30_000), NOW)
  const second = withAgents(first, at(45_200), NOW + day)
  expect(second[0]?.days).toEqual({ [today]: 30_000, [tomorrow]: 15_200 })
  expect(tokensText(second[0]!, tomorrow)).toBe('15,2 tys. z 45,2 tys. tok.')
  // Reading the same again adds nothing, and a count that starts over goes on from where it was.
  expect(withAgents(second, at(45_200), NOW + day)[0]?.days).toEqual(second[0]?.days)
  expect(withAgents(second, at(800), NOW + day)[0]?.days[tomorrow]).toBe(16_000)
  // One that ended before the panel saw it counts to its own day, and an ended one keeps when it ended.
  const late = withAgents([], at(500, { status: 'completed' }), NOW + 3 * day)
  expect(late[0]?.days).toEqual({ [today]: 500 })
  expect(withAgents(late, at(500, { status: 'completed' }), NOW + 4 * day)[0]?.endedAt).toBe(NOW)
  expect(withAgents(first, at(30_000, { status: 'completed' }), NOW + day)[0]?.endedAt).toBe(NOW + day)

  expect([dayName(today, NOW), dayName(today, NOW + day), dayName('2026-12-02', NOW)]).toEqual(['Dziś', 'Wczoraj', '2 grudnia'])
  expect([840, 45_230, 999_990, 1_254_000].map(short)).toEqual(['840', '45,2 tys.', '1 mln', '1,25 mln'])
})

test('an agent opens in the main view, and in the panel where the app does not show it', SLOW, async ($, on) => {
  const seen = world(on)
  seen.agents = [info('a1'), info('a9', { status: 'completed' })]
  await enter($)
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  await ui.press({ key: 'open-a1' })
  await seen.settle()
  expect(seen.viewed).toBe('a1')
  expect(await has(/^Kontekst/)).toBe(true)

  seen.noView = 'the tasks list shows none for it'
  await ui.press({ key: 'open-a1' })
  await seen.settle()
  expect(await has(/^Kontekst/)).toBe(false)
  expect(await has(/^Opus 5\.6 · high · Explore · działa$/)).toBe(true)
  expect(await has(/^Znajdź błąd\.$/)).toBe(true)
  expect(await has(/^Bash: Testy$/)).toBe(true)
  expect(await ui.find({ type: 'Markdown' })).toBeDefined()
  await ui.press({ key: 'back' })
  await seen.settle()
  expect(await has(/^Kontekst/)).toBe(true)

  await ui.press({ key: 'open-a9' })
  await seen.settle()
  expect(await has(/nie da się już odczytać/)).toBe(true)
  await ui.unmount()
})

test('with an agent in the main view, a button leads back to the conversation', SLOW, async ($, on) => {
  const seen = world(on)
  seen.agents = [info('a1')]
  seen.viewed = 'a1'
  await enter($)
  await seen.settle()
  const shown = pane('desktop')
  const ui = await $.ui.mount({ ...shown, props: { ...shown.props, view: { agentId: 'a1' } } })
  await ui.press({ key: 'to-main' })
  await seen.settle()
  expect(seen.viewed).toBeUndefined()
  await ui.unmount()
})

test('agents and their conversations are told right', () => {
  expect(thinking(agentOf(info('a1')))).toBe('Opus 5.6 · high')
  // A model that takes no level says so with its first request. Before it, only a set one is told.
  const early = { lastRequest: undefined, model: 'claude-haiku-5-5' }
  expect(thinking(agentOf(info('a1', early)))).toBe('Haiku 5.5')
  expect(thinking(agentOf(info('a1', { ...early, effort: 'low' })))).toBe('Haiku 5.5 · low')
  expect(agentOf(info('a1', { label: 'Czyta\n pliki' })).doing).toBe('Czyta pliki')

  const [first, second] = [agentOf(info('a1')), agentOf(info('a2'))]
  expect(withAgents([second, first], [second], NOW).map(agent => [agent.id, agent.status])).toEqual([['a2', 'running'], ['a1', 'done']])

  expect(linesOf(TALK)).toEqual([
    { kind: 'asked', text: 'Znajdź błąd.' },
    { kind: 'said', text: 'Sprawdzam **testy**.' },
    { kind: 'did', tool: 'Bash', text: 'Testy', isFailed: true },
    { kind: 'did', tool: 'Read', text: 'a.ts', isFailed: false },
    { kind: 'said', text: 'Błąd jest w a.ts.' },
  ])
  const long: SessionMessage[] = Array.from({ length: 40 }, (_, i) => ({ role: 'assistant', text: `${i} ${'x'.repeat(5000)}`, toolUses: [] }))
  const kept = linesOf(long)
  expect(kept.length < 13 && kept.at(-1)?.text.startsWith('39 ')).toBe(true)
})

test('the buttons switch Remote Control, stop a task, and bring a pane to the front', SLOW, async ($, on) => {
  const seen = world(on)
  await enter($)
  await $.tool.call({ tool: 'Bash', command: 'npm run dev', run_in_background: true })
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  expect(seen.calls.includes('set_remote_control')).toBe(false)
  await ui.press({ key: 'remote' })
  await ui.press({ key: 'stop-b1' })
  await seen.settle()
  expect(seen.calls.includes('set_remote_control')).toBe(true)
  expect(seen.calls.includes('stop b1')).toBe(true)
  expect(await ui.find({ type: 'Text', text: /^włączony$/ })).toBeDefined()
  expect(await ui.find({ key: 'stop-b1' })).toBeUndefined()
  for (const key of ['diff', 'terminal', 'tasks'] as const) {
    await ui.press({ key })
    await seen.wait()
    await seen.wait()
    expect(seen.tabs[key]).toBe(true)
  }
  const before = seen.calls.filter(tool => tool === 'get_usage').length
  await ui.press({ key: 'refresh' })
  await seen.settle()
  expect(seen.calls.filter(tool => tool === 'get_usage').length).toBe(before + 1)
  await ui.unmount()
})

test('outside the app the engine figures still show, and every surface and seat draws', SLOW, async ($, on) => {
  const seen = world(on, false)
  await enter($)
  await seen.settle()
  for (const [surface, seat, columns] of [['desktop', 'dock', 30], ['desktop', 'dock', 120], ['desktop', 'widget', 30], ['terminal', 'dock', 44]] as const) {
    const ui = await $.ui.mount(pane(surface, seat, columns))
    expect(await ui.find({ type: 'Text', text: /^294\u00a0468 \/ 1\u00a0000\u00a0000$/ })).toBeDefined()
    expect(await ui.find({ key: 'remote' })).toBeUndefined()
    await ui.unmount()
  }
})

test('/panel opens, closes, and raises a panel that lies behind another tab', SLOW, async ($, on) => {
  const seen = world(on)
  await enter($)
  await seen.settle()
  expect(seen.opened).toBe(0)

  await $.command.run(COMMAND)
  await (await $.ui.mount(pane('desktop'))).unmount()
  expect([seen.opened, seen.pane]).toEqual([1, true])

  seen.tabs.other = false
  await $.command.run(COMMAND)
  expect([seen.opened, seen.pane]).toEqual([2, true])

  seen.tabs.other = true
  await $.command.run(COMMAND)
  expect([seen.opened, seen.pane]).toEqual([2, undefined])
  await seen.settle()
})

test('/panel says what became of it when the window joins late, never, or is too narrow', SLOW, async ($, on) => {
  const seen = world(on)
  await enter($)
  await seen.settle()
  const run = async () => {
    const ran = $.command.run(COMMAND)
    await seen.settle()

    return ran
  }
  seen.reason = 'no-surface: no surface is attached'
  const late = $.command.run(COMMAND)
  await seen.settle()
  seen.pane = true
  await seen.wait()
  expect((await late).text).toMatch(/^Panel otwarty/)

  seen.pane = undefined
  const never = $.command.run(COMMAND)
  await seen.settle()
  await seen.wait()
  await seen.wait()
  expect((await never).text).toMatch(/pokaże się sam/)

  seen.reason = 'unasked below 144 columns'
  expect((await run()).text).toMatch(/^Za mało miejsca/)
  await seen.settle()
})

test('nothing is asked of the app before its window joins, and everything once it does', SLOW, async ($, on) => {
  const seen = world(on)
  await $.session.start(START)
  await seen.settle()
  expect(seen.calls).toEqual([])
  await $.session.attach(WINDOW)
  await seen.settle()
  expect(seen.calls.includes('get_session') && seen.calls.includes('get_usage')).toBe(true)
  const ui = await $.ui.mount(pane('desktop'))
  expect(await ui.find({ key: 'remote' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Reset za 4 h 3 min$/ })).toBeDefined()

  // A window that comes back soon finds it fresh, and one that comes back late has it read again.
  const asked = seen.calls.length
  await $.session.attach(WINDOW)
  await seen.settle()
  expect(seen.calls.length).toBe(asked)
  for (let i = 0; i < 61; i += 1) {
    await seen.wait()
  }
  expect(await ui.find({ type: 'Text', text: /^Reset za 4 h 2 min$/ })).toBeDefined()
  await $.session.attach(WINDOW)
  await seen.settle()
  expect(seen.calls.length > asked).toBe(true)
  await ui.unmount()
})

const LEFT_OPEN = { isOn: true }
const ASK = { text: 'cześć', wait: false, origin: { kind: 'composer' } } as const

test('a panel left open is back with the window in a conversation that has begun', SLOW, async ($, on) => {
  const seen = world(on, true, LEFT_OPEN)
  seen.turns = 3
  await enter($)
  await seen.settle()
  expect([seen.opened, seen.pane]).toEqual([1, true])
})

test('where the app has no room for what opens by itself, the next prompt opens it', SLOW, async ($, on) => {
  const seen = world(on, true, LEFT_OPEN)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  seen.turns = 3
  seen.reason = 'unasked below 144 columns'
  await enter($)
  await seen.settle()
  expect([seen.opened, seen.pane]).toEqual([1, false])
  seen.reason = undefined
  await $.prompt.submit(ASK)
  await $.prompt.submit(ASK)
  await seen.settle()
  expect([seen.opened, seen.pane]).toEqual([2, true])
})

test('in a new conversation it is back with the first prompt, though that comes before the window', SLOW, async ($, on) => {
  const seen = world(on, true, LEFT_OPEN)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await $.session.start(START)
  await seen.settle()
  expect(seen.opened).toBe(0)
  await $.prompt.submit(ASK)
  await $.session.attach(WINDOW)
  await $.prompt.submit(ASK)
  await seen.settle()
  expect([seen.opened, seen.pane]).toEqual([1, true])
})

test('a panel that was closed stays closed', SLOW, async ($, on) => {
  const seen = world(on, true, { isOn: false })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  seen.turns = 3
  await enter($)
  await $.prompt.submit(ASK)
  await seen.settle()
  expect(seen.opened).toBe(0)
})

test('the fox trots while Claude works, and walks on from where it was', SLOW, async ($, on) => {
  const seen = world(on)
  await enter($)
  await seen.settle()
  const ui = await $.ui.mount(pane('desktop'))
  const picture = async () => String((await ui.findAll({ type: 'Svg' }))[0]?.props?.source)
  const resting = await picture()
  await $.turn.start({ text: 'a', turnId: 't' })
  await seen.settle()
  const working = await picture()
  expect(resting.includes('class="puff"')).toBe(false)
  expect(working.includes('class="puff"')).toBe(true)
  seen.used = 420_000
  await $.session.measure({ context: { window: 1_000_000 }, rateLimits: [], changed: ['context'] })
  await seen.settle()
  expect((await picture()).includes('class="grow"')).toBe(true)
  expect(working.includes('class="grow"')).toBe(false)
  await ui.unmount()
})

test('the figures read right', () => {
  expect(countdown(6 * 24 * HOUR + 18 * HOUR)).toBe('6 d 18 h')
  expect(countdown(-5)).toBe('0 min')
  expect(activityText({ agents: 1, shells: { PowerShell: 2 }, others: 0 })).toBe('1 agent · 2 PowerShell')
  expect(activityText({ agents: 1, shells: { bash: 2, PowerShell: 1 }, others: 0 })).toBe('1 agent · 3 polecenia')
  expect([5, 12, 22].map(bash => activityText({ agents: 0, shells: { bash, PowerShell: 0 }, others: 0 }))).toEqual(['5 poleceń', '12 poleceń', '22 polecenia'])
  expect(['/praca/projekt', 'C:\\praca\\projekt\\', '\\\\serwer\\praca\\projekt'].map(baseName)).toEqual(['projekt', 'projekt', 'projekt'])
  expect(activityText({ agents: 5, shells: {}, others: 1 })).toBe('5 agentów · 1 inne')
  expect(activityText({ agents: 0, shells: {}, others: 0 })).toBeUndefined()
  expect(grouped(1_000_000)).toBe('1\u00a0000\u00a0000')
  expect(modelName('claude-opus-5-6')).toBe('Opus 5.6')
  expect(modelName('claude-haiku-4-5-20251001')).toBe('Haiku 4.5')
  expect([levelOf(69), levelOf(70), levelOf(90)]).toEqual(['calm', 'busy', 'full'])
  expect(endedTask('<task-id>b1</task-id><status>completed</status>')).toBe('b1')
  expect(endedTask('<task-id>b1</task-id>')).toBeUndefined()
  expect(planLimits({ plan: { status: 'unavailable' } }).limits).toEqual([])
  expect(overheadOf(USAGE)).toEqual({ tools: 47_167, rules: 24_000 })
  expect(partsOf(30_000, { tools: 47_167, rules: 24_000 }).map(part => part.tokens)).toEqual([24_000, 6_000, 0])

  const limit = { key: 'x', label: 'x', percent: 50, resetsAt: NOW + 4 * HOUR, lengthMs: 5 * HOUR }
  expect(shortfall(limit, NOW)).toBe(HOUR)
  expect(shortfall({ ...limit, percent: 10 }, NOW)).toBeUndefined()
  expect(shortfall({ ...limit, resetsAt: NOW + 4.9 * HOUR }, NOW)).toBeUndefined()

  const shell = { id: 'a', kind: 'shell', title: 'a', isRunning: true }
  expect(merge([shell], [], NOW)).toEqual([{ ...shell, isRunning: false, endedAt: NOW }])
  // The engine lists a command with no word of its shell, which the panel saw as it started.
  expect(merge([{ ...shell, shell: 'PowerShell' }], [shell], NOW)).toEqual([{ ...shell, shell: 'PowerShell' }])
})

test('the picture stays well-formed and small at any width and fill', () => {
  for (const width of [76, 121, 240]) {
    for (const to of [0, 0.01, 0.35, 1, 3]) {
      const svg = strip({ width, from: 0, to, level: 'calm', parts: partsOf(to * 1000, { tools: 47, rules: 25 }), isWorking: false })
      expect(svg.startsWith('<svg ') && svg.endsWith('</svg>')).toBe(true)
      expect(/NaN|undefined|Infinity/.test(svg)).toBe(false)
      expect(svg.length < 60_000).toBe(true)
    }
  }
})
