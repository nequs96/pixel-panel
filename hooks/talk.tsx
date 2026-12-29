import type { RenderElement } from 'claude-code'

import type { Agent, Line, Talk } from '../types'
import { statusName, thinking } from './agents'
import { short } from './data'
import type { Act, Ui } from './view'

/** An agent's conversation in the panel itself, for one the app does not show in its main view. */
export function conversation(ui: Ui, talk: Talk, agent: Agent | undefined, act: Act): RenderElement {
  const { Box, Text, Button, Markdown } = ui
  const spent = Object.values(agent?.days ?? {}).reduce((sum, count) => sum + count, 0)
  const about =
    agent && [
      thinking(agent),
      agent.type,
      spent > 0 && `${short(spent)} tok.`,
      agent.status === 'running' ? 'działa' : statusName(agent.status),
    ]
  const step = (one: Extract<Line, { kind: 'did' }>) => (
    <Text size="footnote" dimColor={!one.isFailed} color={one.isFailed ? 'error' : undefined} wrap="end">
      {one.tool}{one.text === '' ? '' : `: ${one.text}`}
    </Text>
  )
  // Tools used one after another stand close together, as one stretch of work between two remarks.
  const blocks: RenderElement[] = []
  let steps: RenderElement[] = []
  const endSteps = () => {
    if (steps.length > 0) {
      blocks.push(<Box flexDirection="column" gap="xs">{steps}</Box>)
      steps = []
    }
  }
  for (const one of talk.lines) {
    if (one.kind === 'did') {
      steps.push(step(one))
      continue
    }
    endSteps()
    blocks.push(
      one.kind === 'said' ? (
        <Markdown text={one.text} />
      ) : (
        <Box flexDirection="column" gap="xs">
          <Text size="footnote" dimColor>Zadanie</Text>
          <Text maxLines={10}>{one.text}</Text>
        </Box>
      ),
    )
  }
  endSteps()

  return (
    <Box flexDirection="column" paddingX="lg" paddingY="lg" gap="md">
      <Box justifyContent="space-between" alignItems="center" gap="sm">
        <Button key="back" label="Wróć" onPress={act.back}>‹ Wróć</Button>
        {agent?.status === 'running' && <Button key="stop" label="Stop" onPress={() => act.stopAgent(agent)} />}
      </Box>
      <Box flexDirection="column" gap="xs">
        <Text weight="semibold">{agent?.title ?? 'Agent'}</Text>
        {about && <Text size="footnote" dimColor>{about.filter(Boolean).join(' · ')}</Text>}
      </Box>
      <Box height={0.05} width="100%" backgroundColor="promptBorder" />
      {talk.isCut === true && <Text size="footnote" dimColor>Wcześniejsze kroki pominięte.</Text>}
      {talk.lines.length === 0 ? (
        <Text dimColor>{talk.isGone === true ? 'Tej rozmowy nie da się już odczytać.' : 'Agent jeszcze nic nie napisał.'}</Text>
      ) : (
        blocks
      )}
    </Box>
  )
}
