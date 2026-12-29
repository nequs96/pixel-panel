import type { Elements, RenderElement } from 'claude-code'

import type { Agent, Board, Kind, Limit, Remote, Task } from '../types'
import { hasEnded, statusName, thinking, tokensText } from './agents'
import { bar, dot, icon, strip } from './art'
import {
  activityOf,
  activityText,
  baseName,
  countdown,
  dayName,
  dayOf,
  grouped,
  kindName,
  levelOf,
  modeName,
  modelName,
  partsOf,
  short,
  shortfall,
} from './data'

type Desktop = Elements['desktop']
/** The elements the panel is drawn with. The terminal has no `Svg`, and gets plain progress bars. */
export type Ui = Pick<Desktop, 'Box' | 'Text' | 'Button' | 'Progress' | 'Markdown'> & { Svg?: Desktop['Svg'] }

export type AppPane = 'diff' | 'terminal' | 'tasks'
export type Act = {
  show: (pane: AppPane) => void
  switchRemote: (isOn: boolean) => void
  stop: (task: Task) => void
  stopAgent: (agent: Agent) => void
  refresh: () => void
  /** Shows an agent's conversation. The app moves its main view only within the press that asks. */
  open: (agent: Agent) => Promise<void>
  /** Puts the main conversation back in the app's main view. */
  toMain: () => Promise<void>
  /** From a conversation in the panel to the panel. */
  back: () => void
  toggleAgents: () => void
  toggleTasks: () => void
  toggleEnded: () => void
  /** Shows a long list whole, or its first few again: of what is at work, and of what has ended. */
  toggleAll: () => void
  toggleAllTasks: () => void
  toggleAllEnded: () => void
}

/** The column's width in cells where the pane is wider than a column should be. */
const COLUMN = 58
/**
 * CSS pixels to a cell, and to one drawn pixel. The first is a guess, since a surface keeps its own:
 * being off makes the drawing's pixels a little larger or smaller, and never moves an edge.
 */
const CELL = 8
const PIXEL = 2.9
/** How many agents at work, and how many commands, are listed before a button shows the rest, and how much of what has ended. */
const LISTED = 6
const ENDED = 5

const NAMES: Record<Kind, string> = { talk: 'Rozmowa', tools: 'Narzędzia', rules: 'Instrukcje' }
/** What the button beside it does not say by itself. */
const REMOTE: Record<Remote, string | undefined> = {
  on: 'włączony',
  off: undefined,
  connecting: 'łączenie…',
  unavailable: 'niedostępny',
  unknown: 'nieznany',
}

/** The strip's width in drawn pixels, for a column of so many cells. */
const pixelsOf = (cells: number): number => Math.min(240, Math.max(76, Math.round((cells * CELL) / PIXEL)))

/** The context window: the figure, and the trees standing on its bar. */
function contextOf(ui: Ui, { context, overhead, isWorking }: Board, width: number) {
  const { Box, Text, Progress, Svg } = ui
  const { used, size, before } = context
  const isKnown = used !== undefined && size !== undefined && size > 0
  const percent = isKnown ? (used / size) * 100 : 0
  const parts = isKnown ? partsOf(used, overhead) : []
  const head = (
    <Box justifyContent="space-between" alignItems="center" gap="sm">
      <Text dimColor tabular>
        <Text weight="semibold" color="text">Kontekst</Text>
        {isKnown ? `  ${Math.round(percent)}%` : ''}
      </Text>
      {isKnown ? (
        <Text tabular dimColor>
          <Text weight="semibold" color="text">{grouped(used)}</Text> / {grouped(size)}
        </Text>
      ) : (
        <Text dimColor>po pierwszej odpowiedzi</Text>
      )}
    </Box>
  )
  const picture = Svg ? (
    <Svg
      source={strip({
        width,
        from: isKnown ? before / size : 0,
        to: percent / 100,
        level: levelOf(percent),
        parts,
        isWorking,
      })}
      alt={`Zajęte ${Math.round(percent)}% okna kontekstu`}
    />
  ) : (
    <Progress label="Kontekst" value={percent} max={100} />
  )

  return { head, picture, parts, free: isKnown ? Math.max(0, size - used) : undefined }
}

/** The small form the app gives a minimized pane: what reads at a glance, and nothing to press. */
export function glance(ui: Ui, board: Board, columns: number): RenderElement {
  const { Box } = ui
  const { head, picture } = contextOf(ui, board, pixelsOf(columns))

  return (
    <Box flexDirection="column" gap="xs">
      {head}
      {picture}
    </Box>
  )
}

/** `viewed` is the agent whose conversation the app's main view shows, if it shows one's. */
export function panel(ui: Ui, board: Board, act: Act, columns: number, viewed?: string): RenderElement {
  const { Box, Text, Button, Progress, Svg } = ui
  const isWide = columns > COLUMN + 8
  const width = pixelsOf(isWide ? COLUMN : columns - 4)
  const { head, picture, parts, free } = contextOf(ui, board, width)
  const running = board.tasks.filter(task => task.isRunning)
  const activity = activityText(activityOf(board))

  const divider = <Box height={0.05} width="100%" backgroundColor="promptBorder" />
  const heading = (title: string, aside?: string) => (
    <Box justifyContent="space-between" alignItems="center" gap="sm">
      <Text weight="semibold">{title}</Text>
      {aside !== undefined && <Text dimColor>{aside}</Text>}
    </Box>
  )
  /** A name at the left edge, what it is at the right, and what can be done about it last. */
  const row = (name: string, value?: string, button?: RenderElement | false) => (
    <Box justifyContent="space-between" alignItems="center" gap="md">
      <Text>{name}</Text>
      <Box alignItems="center" gap="sm" flexShrink={1}>
        {value !== undefined && <Text dimColor tabular wrap="end">{value}</Text>}
        {button}
      </Box>
    </Box>
  )
  const part = (kind: Kind | 'free', name: string, count: number) => (
    <Box justifyContent="space-between" alignItems="center" gap="md">
      <Box alignItems="center" gap="sm">
        {Svg && <Svg source={icon(kind)} alt="" width={16} height={16} />}
        <Text>{name}</Text>
      </Box>
      <Text dimColor tabular>{grouped(count)}</Text>
    </Box>
  )
  const limit = (one: Limit) => {
    const lasts = shortfall(one, board.now)
    const reset = one.resetsAt === undefined ? undefined : `reset za ${countdown(one.resetsAt - board.now)}`

    return (
      <Box flexDirection="column" gap="xs">
        {row(one.label, `${Math.round(one.percent)}%`)}
        {Svg ? (
          <Svg source={bar(width, one.percent, levelOf(one.percent))} alt="" />
        ) : (
          <Progress label={one.label} value={one.percent} max={100} />
        )}
        {reset !== undefined && (
          <Text size="footnote" dimColor>
            {lasts === undefined ? `R${reset.slice(1)}` : `Starczy na ok. ${countdown(lasts)}, ${reset}`}
          </Text>
        )}
      </Box>
    )
  }
  /** A command or another process, set as an agent is: the light, the name, and beneath it what it is. */
  const process = (key: string, title: string, kind: string, isRunning: boolean, button?: RenderElement) => (
    <Box key={key} justifyContent="space-between" alignItems="center" gap="sm">
      <Box gap="sm" flexShrink={1}>
        {Svg && (
          <Box height={1} alignItems="center">
            <Svg source={dot(isRunning)} alt="" width={8} height={8} />
          </Box>
        )}
        <Box flexDirection="column" flexShrink={1}>
          <Text wrap="end" dimColor={!isRunning}>{title}</Text>
          <Text size="footnote" dimColor wrap="end">{kind}</Text>
        </Box>
      </Box>
      {button}
    </Box>
  )
  const task = (one: Task) =>
    process(
      `task-${one.id}`,
      one.title,
      one.shell ?? kindName(one.kind),
      one.isRunning,
      one.isRunning ? <Button key={`stop-${one.id}`} label="Stop" onPress={() => act.stop(one)} /> : undefined,
    )

  const today = dayOf(board.now)
  /** The model and how hard it thinks, and of one not at work its tokens on the day, and how it ended unless done. */
  const about = (one: Agent, day: string): string =>
    [
      thinking(one) ?? one.type,
      one.status === 'running' ? undefined : tokensText(one, day),
      one.status === 'done' ? undefined : statusName(one.status),
    ].filter(Boolean).join(' · ')
  /** The tokens of an agent at work, first since the button beside it leaves little room, and what it runs or says it does. */
  const doing = (one: Agent): string => {
    const commands = board.live.commands.filter(command => command.agentId === one.id)
    const latest = commands.at(-1)

    const now =
      latest === undefined
        ? one.doing
        : `${latest.shell}${commands.length > 1 ? ` ×${commands.length}` : ''}: ${latest.title}`

    return [tokensText(one, today), now].filter(Boolean).join(' · ')
  }
  // A Button round a Box is drawn without a frame, so the row itself is what is pressed. Its width is
  // given in cells: a frameless button is as wide as what it holds, and a long title would run on.
  const room = (isWide ? COLUMN : columns) - 7
  const agent = (one: Agent, day: string) => {
    const isWorking = one.status === 'running'
    const now = isWorking ? doing(one) : ''

    return (
      <Box key={`agent-${one.id}`} justifyContent="space-between" alignItems="center" gap="sm">
        <Button key={`open-${one.id}`} label={`Pokaż rozmowę: ${one.title}`} plain onPress={() => act.open(one)}>
          <Box gap="sm" width={isWorking ? room - 7 : room}>
            {Svg && (
              // As tall as a line of text, so the light sits beside the name and not between the lines.
              <Box height={1} alignItems="center">
                <Svg source={dot(isWorking)} alt="" width={8} height={8} />
              </Box>
            )}
            <Box flexDirection="column" flexShrink={1}>
              <Text
                wrap="end"
                dimColor={!isWorking && one.id !== viewed}
                color={one.id === viewed ? 'success' : undefined}
                hover={{ underline: true }}
              >
                {one.title}
              </Text>
              <Text size="footnote" dimColor wrap="end">{about(one, day)}</Text>
              {now !== '' && <Text size="footnote" dimColor wrap="end">{now}</Text>}
            </Box>
          </Box>
        </Button>
        {isWorking && <Button key={`stop-${one.id}`} label="Stop" onPress={() => act.stopAgent(one)} />}
      </Box>
    )
  }
  /** A line that folds and unfolds the list beneath it. */
  const fold = (key: string, name: string, count: number, isOpen: boolean, toggle: () => void, isTitle = false) => (
    <Button key={key} label={`${isOpen ? 'Zwiń' : 'Rozwiń'}: ${name}`} plain onPress={toggle}>
      <Box key={`${key}-line`} gap="sm">
        <Text weight={isTitle ? 'semibold' : undefined} hover={{ underline: true }}>{isOpen ? '▾' : '▸'} {name}</Text>
        <Text dimColor tabular>{count}</Text>
      </Box>
    </Button>
  )
  /** Under a list too long to show whole at first. */
  const more = (key: string, count: number, limit: number, isAll: boolean, toggle: () => void) =>
    count > limit && <Button key={key} label={isAll ? 'Pokaż mniej' : `Pokaż wszystkie (${count})`} onPress={toggle} />

  const present = board.agents.filter(one => !hasEnded(one))
  const agents = present.length > 0 && (
    <Box flexDirection="column" gap="sm">
      {fold('agents', 'Agenci', present.length, board.isListOpen, act.toggleAgents)}
      {board.isListOpen && (
        <Box flexDirection="column" gap="sm" paddingLeft="md">
          {present.slice(0, board.isAllShown ? undefined : LISTED).map(one => agent(one, today))}
          {more('all', present.length, LISTED, board.isAllShown, act.toggleAll)}
        </Box>
      )}
    </Box>
  )
  // What was left running, then what agents wait for this moment: together what the line above counts.
  const processes = [
    ...running.map(task),
    ...board.live.commands.map(({ id, agentId, title, shell }) => {
      const owner = board.agents.find(one => one.id === agentId)

      return process(`command-${id}`, title, owner ? `${shell} · agent: ${owner.title}` : `${shell} · agent`, true)
    }),
  ]
  const commands = processes.length > 0 && (
    <Box flexDirection="column" gap="sm">
      {fold('commands', 'Polecenia', processes.length, board.areTasksOpen, act.toggleTasks)}
      {board.areTasksOpen && (
        <Box flexDirection="column" gap="sm" paddingLeft="md">
          {processes.slice(0, board.areAllTasksShown ? undefined : LISTED)}
          {more('all-commands', processes.length, LISTED, board.areAllTasksShown, act.toggleAllTasks)}
        </Box>
      )}
    </Box>
  )
  const spentToday = board.agents.reduce((sum, one) => sum + (one.days[today] ?? 0), 0)

  /** What has ended, agents and tasks together, the last one first. */
  const past = [
    ...board.agents.filter(hasEnded).map(one => ({ at: one.endedAt ?? one.startedAt, agent: one, task: undefined })),
    ...board.tasks.filter(one => !one.isRunning).map(one => ({ at: one.endedAt ?? board.now, agent: undefined, task: one })),
  ]
    .map(one => ({ ...one, day: dayOf(one.at) }))
    .sort((a, b) => b.at - a.at)
  const shown = past.slice(0, board.isAllEndedShown ? undefined : ENDED)
  const day = (name: string) => {
    const spent = past.reduce((sum, one) => sum + (one.day === name ? (one.agent?.days[name] ?? 0) : 0), 0)

    const ofDay = shown.filter(one => one.day === name)
    const tasks = ofDay.flatMap(one => (one.task ? [task(one.task)] : []))

    return (
      <Box key={`day-${name}`} flexDirection="column" gap="sm">
        <Box justifyContent="space-between" alignItems="center" gap="sm">
          <Text size="footnote" dimColor>{dayName(name, board.now)}</Text>
          {spent > 0 && <Text size="footnote" dimColor tabular>{short(spent)} tokenów</Text>}
        </Box>
        {ofDay.flatMap(one => (one.agent ? [agent(one.agent, name)] : []))}
        {tasks.length > 0 && <Text size="footnote" dimColor>Polecenia</Text>}
        {tasks}
      </Box>
    )
  }
  const history = past.length > 0 && (
    <Box flexDirection="column" gap="sm">
      {fold('ended', 'Zakończone', past.length, board.isEndedOpen, act.toggleEnded, true)}
      {board.isEndedOpen && (
        <Box flexDirection="column" gap="md" paddingLeft="md">
          {[...new Set(shown.map(one => one.day))].map(day)}
          {more('all-ended', past.length, ENDED, board.isAllEndedShown, act.toggleAllEnded)}
        </Box>
      )}
    </Box>
  )

  const { git } = board
  const model = board.model && [modelName(board.model), board.effort].filter(Boolean).join(' · ')
  const canSwitch = board.remote === 'on' || board.remote === 'off'
  const age = board.refreshedAt === undefined ? 0 : Math.floor((board.now - board.refreshedAt) / 60_000)
  const freshness = board.isRefreshing ? 'Odświeżam…' : age < 1 ? 'Odświeżono przed chwilą' : `Odświeżono ${age} min temu`

  // Four buttons need this much. In less, the last one is a sign, on the line it is about.
  const isNarrow = columns < 42
  const again = (
    <Button key="refresh" label="Odśwież" onPress={act.refresh}>
      {isNarrow ? '↻' : 'Odśwież'}
    </Button>
  )

  return (
    <Box flexDirection="column" alignItems={isWide ? 'center' : 'stretch'} paddingX="lg" paddingY="lg">
      <Box flexDirection="column" gap="lg" width={isWide ? COLUMN : '100%'}>
        <Box flexDirection="column" gap="md">
          <Box flexDirection="column" gap="xs">
            {head}
            {picture}
          </Box>
          {free !== undefined && (
            <Box flexDirection="column" gap="xs">
              {parts.filter(one => one.tokens > 0).map(one => part(one.kind, NAMES[one.kind], one.tokens))}
              {part('free', 'Wolne', free)}
            </Box>
          )}
        </Box>
        {divider}
        <Box flexDirection="column" gap="md">
          {heading('Limity', board.plan)}
          {board.limits.length === 0 ? <Text dimColor>Pojawią się po pierwszej odpowiedzi.</Text> : board.limits.map(limit)}
        </Box>
        {divider}
        <Box flexDirection="column" gap="sm">
          <Box justifyContent="space-between" alignItems="center" gap="sm">
            <Text weight="semibold">W tle</Text>
            <Box alignItems="center" gap="sm">
              {Svg && <Svg source={dot(activity !== undefined, activity !== undefined)} alt="" width={8} height={8} />}
              <Text dimColor={activity === undefined} tabular>{activity ?? 'nic nie działa'}</Text>
            </Box>
          </Box>
          {viewed !== undefined && <Button key="to-main" label="‹ Wróć do głównej rozmowy" onPress={act.toMain} />}
          {spentToday > 0 && row('Tokeny agentów dziś', short(spentToday))}
          {agents}
          {commands}
        </Box>
        {divider}
        <Box flexDirection="column" gap="sm">
          {heading('Środowisko')}
          {row(
            'Remote Control',
            REMOTE[board.remote],
            canSwitch && (
              <Button
                key="remote"
                label={board.remote === 'on' ? 'Wyłącz' : 'Włącz'}
                onPress={() => act.switchRemote(board.remote !== 'on')}
              />
            ),
          )}
          {board.folder !== undefined && row('Folder', baseName(board.folder))}
          {git && row('Gałąź', git.branch)}
          {git && row('Zmiany', git.files === 0 ? 'brak' : `${git.files} · +${git.added} −${git.removed}`)}
          {model !== undefined && row('Model', model)}
          {board.permissionMode !== undefined && row('Uprawnienia', modeName(board.permissionMode))}
        </Box>
        {history && divider}
        {history}
        {divider}
        {board.note !== undefined && <Text color="warning">{board.note}</Text>}
        <Box flexDirection="column" gap="sm">
          <Box flexWrap="wrap" justifyContent="space-between" gap="sm">
            <Box flexWrap="wrap" gap="sm">
              <Button key="diff" label="Zmiany" onPress={() => act.show('diff')} />
              <Button key="terminal" label="Terminal" onPress={() => act.show('terminal')} />
              <Button key="tasks" label="Zadania" onPress={() => act.show('tasks')} />
            </Box>
            {!isNarrow && again}
          </Box>
          <Box justifyContent="space-between" alignItems="center" gap="sm">
            <Text size="footnote" dimColor>{freshness}</Text>
            {isNarrow && again}
          </Box>
        </Box>
      </Box>
    </Box>
  )
}
