import type { AgentInfo, SessionMessage } from 'claude-code'

import type { Agent, Line } from '../types'
import { KEPT, baseName, dayOf, modelName, short } from './data'

const STATUS: Record<AgentInfo['status'], Agent['status']> = {
  pending: 'running',
  running: 'running',
  waiting: 'running',
  idle: 'idle',
  completed: 'done',
  failed: 'failed',
  killed: 'stopped',
}
const ENDED: Record<Agent['status'], string | undefined> = {
  running: undefined,
  idle: 'czeka',
  done: 'zakończony',
  failed: 'błąd',
  stopped: 'zatrzymany',
}
/** What an agent is at when it is not at work. */
export const statusName = (status: Agent['status']): string | undefined => ENDED[status]

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/**
 * The tokens an agent has used: what it was sent for the first time and what it wrote. What each request
 * reads again from the cache is left out, since it would count the same words over and over.
 */
const totalOf = ({ usage }: AgentInfo): number | undefined =>
  usage?.reduce((sum, one) => sum + one.input_tokens + one.cache_creation_input_tokens + one.output_tokens, 0)

/** What the panel keeps of an agent. */
export function agentOf(info: AgentInfo): Agent {
  const { lastRequest } = info
  // Its last request tells how hard it thinks, or by saying nothing that its model takes no level.
  // Before the first, only a level set for the agent itself is sure to be the one it gets.
  const effort = lastRequest === undefined ? info.effort : lastRequest.effort

  return {
    id: info.id,
    title: oneLine(info.description),
    type: info.type,
    model: lastRequest?.model ?? info.model,
    effort: effort === undefined ? undefined : String(effort),
    doing: info.label === info.description ? undefined : oneLine(info.label),
    status: STATUS[info.status],
    startedAt: info.startTime,
    endedAt: isOver(STATUS[info.status]) ? (lastRequest?.at ?? info.startTime) : undefined,
    total: totalOf(info),
    days: {},
  }
}

const isOver = (status: Agent['status']): boolean => status !== 'running' && status !== 'idle'
export const hasEnded = (agent: Agent): boolean => isOver(agent.status)

/** The agent with what it used since it was last read put to the day it is now. */
function counted(agent: Agent, before: Agent | undefined, now: number): Agent {
  const ending = hasEnded(agent) ? (before === undefined ? agent.endedAt : (before.endedAt ?? now)) : undefined
  const { total } = agent
  if (total === undefined) {
    return { ...agent, endedAt: ending, total: before?.total, days: before?.days ?? {} }
  }
  const known = before?.total ?? 0
  // The engine starts its count over with a new process, and then all it has is new.
  const fresh = total < known ? total : total - known
  // One that had ended before the panel first saw it did its work back then.
  const day = dayOf(before === undefined ? (ending ?? now) : now)
  const days = before?.days ?? {}

  return { ...agent, endedAt: ending, days: fresh === 0 ? days : { ...days, [day]: (days[day] ?? 0) + fresh } }
}

/** What an agent used on a day, and in all where it worked on others too: `45,2 tys. tok.`, `3 tys. z 45,2 tys. tok.`. */
export function tokensText({ days }: Pick<Agent, 'days'>, day: string): string | undefined {
  const all = Object.values(days).reduce((sum, count) => sum + count, 0)
  const then = days[day] ?? 0

  return all === 0 ? undefined : `${then === 0 || then === all ? '' : `${short(then)} z `}${short(all)} tok.`
}

/** The model an agent runs on and how hard it thinks: `Opus 5.6 · high`. */
export const thinking = ({ model, effort }: Pick<Agent, 'model' | 'effort'>): string | undefined =>
  model === undefined ? effort : [modelName(model), effort].filter(Boolean).join(' · ')

/**
 * The session's agents after the engine listed those it holds. One it let go of has ended. Those at
 * work or waiting come first in the order they started, so a new one moves none; then the last to have ended.
 */
export function withAgents(old: readonly Agent[], listed: readonly Agent[], now: number): Agent[] {
  const held = new Set(listed.map(agent => agent.id))
  const gone = old
    .filter(agent => !held.has(agent.id))
    .map((agent): Agent => (hasEnded(agent) ? agent : { ...agent, status: 'done', endedAt: now }))
  const read = listed.map(agent => counted(agent, old.find(one => one.id === agent.id), now))
  const all = [...read, ...gone].sort((a, b) => a.startedAt - b.startedAt)
  const ended = all.filter(hasEnded).reverse().sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))

  return [...all.filter(agent => !hasEnded(agent)), ...ended.slice(0, KEPT)]
}

/** What the engine adds to a message for the model alone. */
const ASIDE = /<system-reminder>[\s\S]*?<\/system-reminder>/g
const cut = (text: string, length: number): string => (text.length > length ? `${text.slice(0, length)}…` : text)

/** What a tool was used on, in a few words: the call's own description, else the plainest of its inputs. */
function aim(input: Record<string, unknown>): string {
  for (const key of ['description', 'command', 'file_path', 'path', 'pattern', 'query', 'url', 'skill', 'prompt']) {
    const value = input[key]
    if (typeof value === 'string' && value !== '') {
      return cut(oneLine(key.endsWith('path') ? baseName(value) : value), 160)
    }
  }

  return ''
}

/** Characters one drawing of a conversation may take, well under what a surface draws. */
const ROOM = 60_000

/** An agent's conversation as the panel tells it: what it was asked, what it said, and what it did. */
export function linesOf(messages: readonly SessionMessage[]): Line[] {
  const lines = messages.flatMap((message): Line[] => {
    const text = message.text.replace(ASIDE, '').trim()
    if (message.role === 'user') {
      return text === '' ? [] : [{ kind: 'asked', text: cut(text, 3000) }]
    }

    return [
      ...(text === '' ? [] : [{ kind: 'said' as const, text: cut(text, 6000) }]),
      ...message.toolUses.map(use => ({
        kind: 'did' as const,
        tool: use.tool.split('__').at(-1) ?? use.tool,
        text: aim(use.input),
        isFailed: use.isError === true,
      })),
    ]
  })
  let room = ROOM
  const first = lines.findLastIndex(line => (room -= line.text.length + 20) < 0)

  return lines.slice(first + 1)
}
