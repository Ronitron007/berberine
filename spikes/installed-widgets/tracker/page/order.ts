/**
 * The order and status filter of the tracker page. Pure functions, so the bundle check runs the same code as the page.
 * @module
 */
import type { NodeState, TrackerChat, TrackerNode } from './schema.ts'
import type { SearchResult } from './search.ts'

/** Which items the page shows: open (not done), all (including done and parked), or done only. */
export type StatusFilter = 'open' | 'all' | 'done'

const CLOSED_STATES = new Set<NodeState>(['done', 'deferred', 'dropped'])

/** True when a node's own state represents open (not done, not parked) work. */
export function isOpenNodeState(state: NodeState | undefined, kind?: TrackerNode['kind']): boolean {
  if (state !== undefined) return !CLOSED_STATES.has(state)
  return kind === 'missing'
}

/** True when a node (or a relevant descendant of a container) should be shown under `filter`. */
export function matchesStatusFilter(node: TrackerNode, filter: StatusFilter): boolean {
  if (filter === 'all') return true
  if (node.kind === 'parked') return false
  if (filter === 'open') {
    if (isOpenNodeState(node.state, node.kind)) return true
    return node.children.some((child) => matchesStatusFilter(child, 'open'))
  }
  if (node.state === 'done') return true
  if (node.kind === 'root' || node.kind === 'facet' || node.kind === 'loose') {
    return node.children.some((child) => matchesStatusFilter(child, 'done'))
  }
  if (node.kind === 'spec') {
    return node.children.some((child) => child.kind !== 'chat' && matchesStatusFilter(child, 'done'))
  }
  return false
}

/** True when a chat in the rail matches `filter`. */
export function matchesChatFilter(chat: TrackerChat, filter: StatusFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'open') return isOpenNodeState(chat.state, 'chat')
  return chat.state === 'done'
}

/**
 * The children that the tree shows: the matches of a search and the path to them, else each child matching `filter`
 * (also accepts legacy boolean `hideDone`, where `true` means `'open'` and `false` means `'all'`), in the order of the
 * map, or by the time of the last update, the newest first. A child with no known time goes after the children with a
 * time. The sort is stable, so children with the same time keep the order of the map.
 */
export function shownChildren(
  node: TrackerNode,
  filter: StatusFilter | boolean,
  byRecency = false,
  search?: SearchResult,
): TrackerNode[] {
  const mode: StatusFilter = typeof filter === 'boolean' ? (filter ? 'open' : 'all') : filter
  // A search shows only the matches and the path to them, done ones too.
  const shown = search !== undefined ? node.children.filter((child) => search.shown.has(child.id))
    : node.children.filter((child) => matchesStatusFilter(child, mode))
  return byRecency ? [...shown].sort((a, b) => (b.updatedAt ?? -1) - (a.updatedAt ?? -1)) : shown
}
