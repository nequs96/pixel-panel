import type { Elements, RenderElement } from 'claude-code'

import type { Agent, Board, Kind, Limit, Remote, Task } from '../types'
import { statusName, thinking } from './agents'
import { bar, dot, icon, strip } from './art'
import {
  activityOf,
  activityText,
  baseName,
  countdown,
  grouped,
  kindName,
  levelOf,
  modeName,
  modelName,
  partsOf,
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
}

/** The column's width in cells where the pane is wider than a column should be. */
const COLUMN = 58
/**
 * CSS pixels to a cell, and to one drawn pixel. The first is a guess, since a surface keeps its own:
 * being off makes the drawing's pixels a little larger or smaller, and never moves an edge.
 */
const CELL = 8
const PIXEL = 2.9
/** How many of what runs is listed, and of agents that ended. The figures above count the rest. */
const LISTED = 6
const ENDED = 4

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
  const task = (one: Task) => (
    <Box key={`task-${one.id}`} justifyContent="space-between" alignItems="center" gap="md">
      <Box flexDirection="column" flexShrink={1}>
        <Text wrap="end" dimColor={!one.isRunning}>{one.title}</Text>
        <Text size="footnote" dimColor>{one.shell ?? kindName(one.kind)}{one.isRunning ? '' : ', zakończone'}</Text>
      </Box>
      {one.isRunning && <Button key={`stop-${one.id}`} label="Stop" onPress={() => act.stop(one)} />}
    </Box>
  )

  const working = board.agents.filter(agent => agent.status === 'running')
  const ended = board.agents.filter(agent => agent.status !== 'running')
  /** The model and how hard it thinks, then what the agent runs or says it does, or how it ended. */
  const about = (one: Agent): string => {
    const commands = board.live.commands.filter(command => command.agentId === one.id)
    const latest = commands.at(-1)
    const now =
      latest === undefined
        ? one.doing
        : `${latest.shell}${commands.length > 1 ? ` ×${commands.length}` : ''}: ${latest.title}`

    return [thinking(one) ?? one.type, one.status === 'running' ? now : statusName(one.status)].filter(Boolean).join(' · ')
  }
  // A Button round a Box is drawn without a frame, so the row itself is what is pressed. Its width is
  // given in cells: a frameless button is as wide as what it holds, and a long title would run on.
  const room = (isWide ? COLUMN : columns) - 7
  const agent = (one: Agent) => {
    const isWorking = one.status === 'running'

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
              <Text size="footnote" dimColor wrap="end">{about(one)}</Text>
            </Box>
          </Box>
        </Button>
        {isWorking && <Button key={`stop-${one.id}`} label="Stop" onPress={() => act.stopAgent(one)} />}
      </Box>
    )
  }
  const hidden = Math.max(0, working.length - LISTED) + Math.max(0, ended.length - ENDED)
  const agents = board.agents.length > 0 && (
    <Box flexDirection="column" gap="sm">
      <Button key="agents" label={board.isListOpen ? 'Zwiń agentów' : 'Rozwiń agentów'} plain onPress={act.toggleAgents}>
        <Box key="agents-line" gap="sm">
          <Text hover={{ underline: true }}>{board.isListOpen ? '▾' : '▸'} Agenci</Text>
          <Text dimColor tabular>{board.agents.length}</Text>
        </Box>
      </Button>
      {board.isListOpen && (
        <Box flexDirection="column" gap="sm" paddingLeft="md">
          {[...working.slice(0, LISTED), ...ended.slice(0, ENDED)].map(agent)}
          {hidden > 0 && <Text size="footnote" dimColor>i jeszcze {hidden}</Text>}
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
          {agents}
          {running.slice(0, LISTED).map(task)}
          {running.length > LISTED && (
            <Text size="footnote" dimColor>i jeszcze {running.length - LISTED}</Text>
          )}
          {board.tasks.filter(one => !one.isRunning).map(task)}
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
