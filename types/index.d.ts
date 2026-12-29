export type Limit = {
  key: string
  label: string
  percent: number
  /** Milliseconds since the epoch; absent when the reset is not known. */
  resetsAt?: number
  /** The window's whole length, for telling how fast it is used; absent when not known. */
  lengthMs?: number
}

export type Task = {
  id: string
  kind: string
  title: string
  isRunning: boolean
  /** For a command, the shell it runs in, where the panel saw it start. */
  shell?: string
  /** When it was seen to have ended. */
  endedAt?: number
}

/** An agent of this session, at work or not. */
export type Agent = {
  id: string
  title: string
  /** What it was started as: `Explore`, `general-purpose`. */
  type: string
  model?: string
  /** How hard it thinks: a level's name or a number. Absent where not known, or its model takes none. */
  effort?: string
  /** Its latest word on what it is doing, when it gave one. */
  doing?: string
  status: 'running' | 'idle' | 'done' | 'failed' | 'stopped'
  startedAt: number
  /** When it ended, for one that is done. */
  endedAt?: number
  /** The tokens it had used when last read. Absent before its first request is counted. */
  total?: number
  /** The tokens it used on each day, by the day's name: `2026-12-29`. */
  days: Record<string, number>
}

/** A step of an agent's conversation: what it was asked, what it said, or a tool it used. */
export type Line =
  | { kind: 'asked' | 'said'; text: string }
  | { kind: 'did'; tool: string; text: string; isFailed: boolean }

/** The conversation the panel shows in place of itself. */
export type Talk = {
  agentId: string
  lines: Line[]
  /** True when steps before these were left out. */
  isCut?: boolean
  /** True when nothing keeps the conversation any more. */
  isGone?: boolean
}

/** A command an agent is running this moment, and waits for. */
export type Command = { id: string; agentId: string; title: string; shell: string }

export type Remote = 'on' | 'off' | 'connecting' | 'unavailable' | 'unknown'

/** What a part of the context window holds: the conversation, the tools' descriptions, or instructions. */
export type Kind = 'talk' | 'tools' | 'rules'
export type Part = { kind: Kind; tokens: number }

export type Board = {
  now: number
  /** In tokens: what is used, the window's size, and what was used the time before, for the walk between. */
  context: { used?: number; size?: number; before: number }
  /** What is there before anyone speaks. The rest of what is used is the conversation. */
  overhead: { tools: number; rules: number }
  plan?: string
  limits: Limit[]
  /** What runs in the background besides agents. */
  tasks: Task[]
  agents: Agent[]
  /** Whether the agents at work are listed, or folded into one line. */
  isListOpen: boolean
  /** The same for commands and whatever else runs. */
  areTasksOpen: boolean
  /** The same for what has ended. */
  isEndedOpen: boolean
  /** Whether a long list is shown whole: of what is at work, and of what has ended. */
  isAllShown: boolean
  areAllTasksShown: boolean
  isAllEndedShown: boolean
  talk?: Talk
  /** What agents are at this moment, told by their own turns and calls: which are at work, on what. */
  live: { agents: string[]; commands: Command[] }
  folder?: string
  git?: { branch: string; files: number; added: number; removed: number }
  model?: string
  effort?: string
  permissionMode?: string
  remote: Remote
  /** True while Claude answers. */
  isWorking: boolean
  isRefreshing: boolean
  /** When everything was last read, in milliseconds since the epoch. */
  refreshedAt?: number
  /** One line for the person when something they pressed did not work. */
  note?: string
}

declare module 'claude-code' {
  interface PluginState {
    'pixel-panel': { board: Shaped<Board> }
  }
}
