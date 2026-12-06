/**
 * The shape of the answer of the query `view` of the tracker (`TrackerView` of `@deepwidgets/widget-tracker`). The page
 * keeps its own copy of the types, as the page of main does (`main-widget/schema.ts`), and reads the answer at this
 * boundary.
 * @module @deepwidgets/shell/tracker/schema
 */
export type NodeState = 'done' | 'active' | 'needs-you' | 'blocked' | 'todo'
export type ChatTool = 'claude' | 'cursor' | 'codex'

export interface TrackerLink { label: string, url?: string, path?: string, text?: string }

export interface Rollup { done: number, units: number, active: number, blocked: number, needsYou: number, chats: number }

export interface TrackerNode {
  id: string
  kind: 'root' | 'facet' | 'spec' | 'unit' | 'pr' | 'chat' | 'loose' | 'missing'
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
  branches: string[]
  folder?: string
  link?: string
  resume?: string
}

export type SourceName = 'docs' | 'prs' | 'events' | 'machine'

export interface TrackerView {
  repo: string | null
  root: TrackerNode | null
  chats: TrackerChat[]
  errors: Partial<Record<SourceName, { error: string, since: number }>>
  lock: boolean
  chip: string
  now: number
  readAt: Partial<Record<SourceName, number>>
  freeBytes?: number
}

/** The answer as a view, or undefined for a value of another form. */
export function asView(value: unknown): TrackerView | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const view = value as Partial<TrackerView>
  if (!('repo' in view) || !Array.isArray(view.chats) || typeof view.now !== 'number') return undefined
  return view as TrackerView
}
