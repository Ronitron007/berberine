/**
 * The shape of the answer of the query `view` of the tracker (`TrackerView` of `src/model.ts`). The page keeps its own
 * copy of the types, and reads the answer at this boundary.
 */
export type NodeState = 'done' | 'active' | 'needs-you' | 'blocked' | 'todo' | 'progress' | 'stale' | 'deferred' | 'dropped'
export type ChatTool = 'claude' | 'cursor' | 'codex' | 'gemini' | 'grok' | 'human'
export type MapState = 'done' | 'deferred' | 'dropped'

/** One button of a node or a chat (`NodeAction` of `src/model.ts`). */
export type NodeAction =
  | { kind: 'open', label: string, target: string }
  | { kind: 'mark', label: string, spec: string, state: MapState }
  | { kind: 'dismiss', label: string, chats: string[] }
  | { kind: 'drop-pr', label: string, pr: number }

export interface TrackerLink { label: string, url?: string, path?: string, text?: string }

export interface Rollup { done: number, units: number, active: number, blocked: number, needsYou: number, chats: number }

export interface TrackerNode {
  id: string
  kind: 'root' | 'facet' | 'spec' | 'unit' | 'pr' | 'issue' | 'chat' | 'loose' | 'missing' | 'parked'
  name: string
  icon: string
  what: string
  where?: string
  next?: string
  state?: NodeState
  rollup?: Rollup
  chats: string[]
  chat?: string
  links: TrackerLink[]
  actions?: NodeAction[]
  /** The time of the last update of the node, in ms. */
  updatedAt?: number
  /** Who currently owns or is working on this item. */
  assignee?: string
  /** Who last acted on this item. */
  lastActor?: string
  /** Timestamp (ms) of the last action by `lastActor`. */
  lastActedAt?: number
  children: TrackerNode[]
}

export interface TrackerChat {
  id: string
  tool: ChatTool
  title: string
  status: string
  state: NodeState
  statusLine?: string
  needsYou?: string
  lastAt: number
  activityAt?: number
  branches: string[]
  folder?: string
  link?: string
  resume?: string
  actions?: NodeAction[]
}

export interface BoardActivity {
  id: number
  kind: string
  status: string
  from: string
  to?: string
  claimedBy?: string
  title: string
  lastActor: string
  lastActedAt: number
  nodes: string[]
}

export type SourceName = 'docs' | 'prs' | 'issues' | 'events' | 'sessions' | 'board' | 'machine'

export interface TrackerView {
  repo: string | null
  root: TrackerNode | null
  chats: TrackerChat[]
  errors: Partial<Record<SourceName, { error: string, since: number, goodAt?: number }>>
  lock: boolean
  chip: string
  now: number
  readAt: Partial<Record<SourceName, number>>
  freeBytes?: number
  /** The order of the tree: the order of the map, or the newest update first. Undefined is `map`. */
  order?: 'map' | 'recent'
  /** A search text that an agent set (`setSearch`). The page puts it in its search field. */
  search?: string
  /** GitHub can not be reached: the sources that fail on the network, and the time of the data of the tree. */
  offline?: { sources: SourceName[], dataFrom: number }
  /** Recent Message Board handoffs, reviews, and notes linked to this repository. */
  boardActivity?: BoardActivity[]
}

/** The answer as a view, or undefined for a value of another form. */
export function asView(value: unknown): TrackerView | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const view = value as Partial<TrackerView>
  if (!('repo' in view) || !Array.isArray(view.chats) || typeof view.now !== 'number') return undefined
  return view as TrackerView
}
