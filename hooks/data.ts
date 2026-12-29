import type { Board, Limit, Part, Remote, Task } from '../types'

const HOUR = 3_600_000
const DAY = 24 * HOUR

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined
const number = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined
const time = (value: unknown): number | undefined => {
  const at = Date.parse(text(value) ?? '')

  return Number.isNaN(at) ? undefined : at
}

/** The JSON object a desktop tool answered with, or undefined. */
export function answerOf(result: { isError: boolean; content: { text?: string }[] }): Json | undefined {
  if (result.isError) {
    return undefined
  }
  for (const block of [...result.content].reverse()) {
    try {
      const value: unknown = JSON.parse(block.text ?? '')
      if (isObject(value)) {
        return value
      }
    } catch {
      // Not the JSON block.
    }
  }

  return undefined
}

/** The last part of a path, as either system writes one: `/praca/projekt` and `C:\praca\projekt`. */
export const baseName = (path: string): string => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

/** The tools that run commands. On Windows Claude may have both, or PowerShell alone. */
export const SHELLS = /^(Bash|PowerShell)$/
export const shellName = (tool: string): string => (tool === 'PowerShell' ? tool : 'bash')

/** What a command is for: the words given with it, else the command itself. */
export const commandTitle = (call: unknown): string =>
  (isObject(call) ? (text(call.description) ?? text(call.command) ?? '') : '').slice(0, 120)

/** The id of the task a command was left running as, if it was. */
export const backgroundTask = (result: unknown): string | undefined =>
  isObject(result) ? text(result.backgroundTaskId) : undefined

const FIVE_HOURS = '5 godzin'
const WEEK = 'Tydzień'

/** The engine's own rate limits: always there on a subscription, with no names of models. */
export function engineLimits(
  rows: readonly { kind: string; percentUsed: number; resetsAt?: string }[],
): Limit[] {
  const known = { five_hour: [FIVE_HOURS, 5 * HOUR], seven_day: [WEEK, 7 * DAY] } as const

  return rows.flatMap(row => {
    if (row.kind !== 'five_hour' && row.kind !== 'seven_day') {
      return []
    }
    const [label, lengthMs] = known[row.kind]

    return [{ key: row.kind, label, percent: row.percentUsed, resetsAt: time(row.resetsAt), lengthMs }]
  })
}

/** The limits of the app's own usage card. A model's own weekly limit counts once some of it is used. */
export function planLimits(usage: Json): { plan?: string; limits: Limit[] } {
  const plan = isObject(usage.plan) ? usage.plan : {}
  const windows = Array.isArray(plan.windows) ? plan.windows.filter(isObject) : []
  const limits = windows.flatMap((row): Limit[] => {
    const name = text(row.label)
    const percent = number(row.percentUsed)
    if (name === undefined || percent === undefined) {
      return []
    }
    const model = /^weekly\s*·\s*(.+)$/i.exec(name)?.[1]
    const isFiveHour = /^5.?hour/i.test(name)
    const isWeekly = /^weekly/i.test(name)
    const isOfModel = isWeekly && model !== undefined && !/all models/i.test(model)
    if (isOfModel && percent === 0) {
      return []
    }

    return [
      {
        key: isFiveHour ? 'five_hour' : isWeekly && !isOfModel ? 'seven_day' : name,
        label: isFiveHour ? FIVE_HOURS : isOfModel ? `${WEEK} · ${model}` : isWeekly ? WEEK : name,
        percent,
        resetsAt: time(row.resetsAt),
        lengthMs: isFiveHour ? 5 * HOUR : isWeekly ? 7 * DAY : undefined,
      },
    ]
  })

  return { plan: text(plan.plan), limits }
}

/** The window as the app's composer shows it, for when the engine has no figure of its own yet. */
export function contextOf(usage: Json): { used?: number; size?: number } {
  const context = isObject(usage.context) ? usage.context : {}

  return { used: number(context.tokensUsed), size: number(context.contextWindow) }
}

/** What fills the window besides the conversation. */
export function overheadOf(usage: Json): Board['overhead'] {
  const context = isObject(usage.context) ? usage.context : {}
  const rows = Array.isArray(context.categories) ? context.categories.filter(isObject) : []
  const overhead = { tools: 0, rules: 0 }
  for (const row of rows) {
    const name = text(row.name) ?? ''
    if (!/^messages$|free|buffer/i.test(name)) {
      overhead[/tools$/i.test(name) ? 'tools' : 'rules'] += number(row.tokens) ?? 0
    }
  }

  return overhead
}

/** The parts of what is used, in the order they came: instructions, tools, then the conversation. */
export function partsOf(used: number, { rules, tools }: Board['overhead']): Part[] {
  return [
    { kind: 'rules', tokens: Math.min(used, rules) },
    { kind: 'tools', tokens: Math.min(Math.max(0, used - rules), tools) },
    { kind: 'talk', tokens: Math.max(0, used - rules - tools) },
  ]
}

export function sessionOf(session: Json): {
  effort?: string
  permissionMode?: string
  remote: Remote
} {
  const state = session.remoteControlState
  const remote: Remote =
    state === 'on' || state === 'off' || state === 'connecting' || state === 'unavailable' ? state : 'unknown'

  return { effort: text(session.effort), permissionMode: text(session.permissionMode), remote }
}

const stopped = (task: Task, now: number): Task => (task.isRunning ? { ...task, isRunning: false, endedAt: now } : task)

/** The tasks after the engine listed the running ones. A task it no longer lists has ended. */
export function merge(tasks: readonly Task[], running: readonly Task[], now: number): Task[] {
  const live = new Set(running.map(task => task.id))
  const ended = tasks.filter(task => !live.has(task.id)).map(task => stopped(task, now))
  // The engine's list does not say which shell, so what was seen as a command started stays.
  const known = running.map(task => ({ ...tasks.find(one => one.id === task.id), ...task }))

  return trim([...known, ...ended])
}

export const add = (tasks: readonly Task[], task: Task): Task[] =>
  trim([task, ...tasks.filter(one => one.id !== task.id)])

export const end = (tasks: readonly Task[], id: string, now: number): Task[] =>
  trim(tasks.map(task => (task.id === id ? stopped(task, now) : task)))

/** How many that ended are kept, of tasks and of agents each. */
export const KEPT = 100

/** Every running task, then those that ended, the last one first. */
function trim(tasks: readonly Task[]): Task[] {
  const ended = tasks.filter(task => !task.isRunning).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))

  return [...tasks.filter(task => task.isRunning), ...ended.slice(0, KEPT)]
}

/** The day a moment falls on, by the computer's own clock: `2026-12-29`. */
export function dayOf(at: number): string {
  const date = new Date(at)
  const two = (part: number) => String(part).padStart(2, '0')

  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia']

/** `Dziś`, `Wczoraj`, `27 grudnia`. */
export function dayName(day: string, now: number): string {
  const today = new Date(now)
  if (day === dayOf(now)) {
    return 'Dziś'
  }
  // Noon, so that a day an hour shorter or longer than others changes nothing.
  if (day === dayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1, 12).getTime())) {
    return 'Wczoraj'
  }
  const [, month, date] = day.split('-').map(Number)

  return `${date} ${MONTHS[(month ?? 1) - 1]}`
}

/** `840`, `45,2 tys.`, `1,25 mln`. */
export function short(count: number): string {
  const said = (value: number, digits: number) => String(Number(value.toFixed(digits))).replace('.', ',')
  if (count < 1000) {
    return String(Math.round(count))
  }

  return count < 999_950 ? `${said(count / 1000, 1)} tys.` : `${said(count / 1_000_000, 2)} mln`
}

/** How much runs in the background now, by kind. A command counts whether its agent waits for it or not. */
export function activityOf({ agents, tasks, live }: Pick<Board, 'agents' | 'tasks' | 'live'>): {
  agents: number
  /** How many commands, by the shell they run in. */
  shells: Record<string, number>
  others: number
} {
  const running = tasks.filter(task => task.isRunning)
  const commands = running.filter(task => task.kind === 'shell')
  const shells: Record<string, number> = {}
  for (const { shell = 'bash' } of [...commands, ...live.commands]) {
    shells[shell] = (shells[shell] ?? 0) + 1
  }
  // A workflow's agents are in no list of the engine's. Any other loop that is in none is the engine's
  // own, such as the one that keeps memory, and nobody started it.
  const isUnlisted = (id: string) => !agents.some(agent => agent.id === id)
  const inWorkflow = running.some(task => task.kind === 'workflow') ? live.agents.filter(isUnlisted).length : 0

  return {
    agents: agents.filter(agent => agent.status === 'running').length + inWorkflow,
    shells,
    others: running.length - commands.length,
  }
}

/** `1 polecenie`, `3 polecenia`, `5 poleceń`. */
function commandsText(count: number): string {
  const isFew = count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14)

  return `${count} ${count === 1 ? 'polecenie' : isFew ? 'polecenia' : 'poleceń'}`
}

/**
 * `2 agentów · 3 bash`, or undefined when nothing runs. On Windows both shells may be at work, and two
 * names would not fit the line, so there it is `2 agentów · 3 polecenia`.
 */
export function activityText({ agents, shells, others }: ReturnType<typeof activityOf>): string | undefined {
  const names = Object.keys(shells)
  const total = Object.values(shells).reduce((sum, count) => sum + count, 0)
  const parts = [
    agents > 0 && `${agents} ${agents === 1 ? 'agent' : 'agentów'}`,
    names.length === 1 ? `${total} ${names[0]}` : total > 0 && commandsText(total),
    others > 0 && `${others} inne`,
  ].filter(Boolean)

  return parts.length === 0 ? undefined : parts.join(' · ')
}

/** The id of the task a notification says has ended. */
export function endedTask(notice: string): string | undefined {
  const status = /<status>\s*(\w+)\s*<\/status>/.exec(notice)?.[1]

  return status === undefined || status === 'running'
    ? undefined
    : /<task-id>\s*([^<\s]+)\s*<\/task-id>/.exec(notice)?.[1]
}

export function countdown(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) {
    return `${days} d ${hours} h`
  }

  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`
}

/**
 * How long a limit lasts at the pace so far, when that is short of its reset. Early in a window the
 * pace says little, so nothing is said in its first tenth.
 */
export function shortfall(limit: Limit, now: number): number | undefined {
  if (limit.resetsAt === undefined || limit.lengthMs === undefined || limit.percent <= 0) {
    return undefined
  }
  const left = limit.resetsAt - now
  const gone = limit.lengthMs - left
  if (left <= 0 || gone < limit.lengthMs / 10) {
    return undefined
  }
  const lasts = (gone * (100 - limit.percent)) / limit.percent

  return lasts < left * 0.9 ? Math.max(0, lasts) : undefined
}

export type Level = 'calm' | 'busy' | 'full'
export const levelOf = (percent: number): Level => (percent >= 90 ? 'full' : percent >= 70 ? 'busy' : 'calm')

/** `294468` as `294 468`, with spaces a line never breaks at. */
export const grouped = (count: number): string =>
  String(Math.round(count)).replace(/\B(?=(\d{3})+$)/g, '\u00a0')

/** `claude-opus-5-6` as `Opus 5.6`. */
export function modelName(id: string): string {
  const found = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id)
  if (found === null) {
    return id
  }
  const [, family = '', major, minor] = found

  return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}${minor === undefined ? '' : `.${minor}`}`
}

const MODES: Record<string, string> = {
  default: 'pyta o zgodę',
  acceptEdits: 'akceptuje edycje',
  plan: 'plan',
  auto: 'auto',
  bypassPermissions: 'bez pytania',
}
export const modeName = (mode: string): string => MODES[mode] ?? mode

const KINDS: Record<string, string> = {
  shell: 'bash',
  monitor: 'monitor',
  workflow: 'workflow',
}
export const kindName = (kind: string): string => KINDS[kind] ?? kind
