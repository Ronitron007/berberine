/**
 * Kanban board projection of the tracker tree. Pure functions, so the bundle check runs the same code as the page.
 * @module
 */
import type { StatusFilter } from './order.ts'
import type { NodeState, TrackerNode } from './schema.ts'
import type { SearchResult } from './search.ts'

export type KanbanColumnId = 'needs-you' | 'active' | 'todo' | 'blocked' | 'done' | 'parked'

export interface KanbanCard {
  node: TrackerNode
  column: KanbanColumnId
  /** Short context label (parent spec or group), shown on the card. */
  context: string
  /** Full ancestor path for tooltips. */
  fullPath: string
  prCount: number
  issueCount: number
  chatCount: number
}

export interface KanbanColumn {
  id: KanbanColumnId
  label: string
  cards: KanbanCard[]
}

const COLUMN_LABEL: Record<KanbanColumnId, string> = {
  'needs-you': 'Needs you',
  'active': 'Active',
  'todo': 'Todo',
  'blocked': 'Blocked',
  'done': 'Done',
  'parked': 'Parked',
}

const OPEN_COLUMNS: readonly KanbanColumnId[] = ['needs-you', 'active', 'todo', 'blocked']
const ALL_COLUMNS: readonly KanbanColumnId[] = ['needs-you', 'active', 'todo', 'blocked', 'done', 'parked']

/** Map a tracker node state to its Kanban column. */
export function columnOfState(state: NodeState | undefined): KanbanColumnId {
  switch (state) {
    case 'needs-you':
    case 'stale':
      return 'needs-you'
    case 'active':
    case 'progress':
      return 'active'
    case 'blocked':
      return 'blocked'
    case 'done':
      return 'done'
    case 'deferred':
    case 'dropped':
      return 'parked'
    case 'todo':
    case undefined:
      return 'todo'
  }
}

function makeCard(node: TrackerNode, trail: readonly string[]): KanbanCard {
  const prCount = node.children.filter((child) => child.kind === 'pr').length
  const issueCount = node.children.filter((child) => child.kind === 'issue').length
  return {
    node,
    column: columnOfState(node.state),
    context: trail.at(-1) ?? '',
    fullPath: trail.join(' / '),
    prCount,
    issueCount,
    chatCount: node.chats.length,
  }
}

/**
 * Extract canonical trackable work items from the tree without parent+child duplication:
 * - Specs with units expand into their units (plus any direct PR/issue children on the spec itself).
 * - Unitless specs and parked specs appear as single cards.
 * - Loose PRs, issues, chats, and missing specs appear as cards under "Loose ends".
 */
export function collectKanbanCards(root: TrackerNode): KanbanCard[] {
  const cards: KanbanCard[] = []
  const walk = (node: TrackerNode, trail: readonly string[]): void => {
    if (node.kind === 'root') {
      for (const child of node.children) walk(child, trail)
      return
    }
    if (node.kind === 'facet' || node.kind === 'loose' || node.kind === 'parked') {
      const next = [...trail, node.name]
      for (const child of node.children) walk(child, next)
      return
    }
    if (node.kind === 'spec') {
      const parked = node.state === 'deferred' || node.state === 'dropped'
      const units = node.children.filter((child) => child.kind === 'unit')
      if (parked || units.length === 0) {
        cards.push(makeCard(node, trail))
        return
      }
      const next = [...trail, node.name]
      for (const child of node.children) {
        if (child.kind === 'unit' || child.kind === 'pr' || child.kind === 'issue') {
          cards.push(makeCard(child, next))
        }
      }
      return
    }
    cards.push(makeCard(node, trail))
  }
  walk(root, [])
  return cards
}

function cardIncluded(card: KanbanCard, filter: StatusFilter, search: SearchResult | undefined): boolean {
  if (search !== undefined) return search.shown.has(card.node.id)
  if (filter === 'all') return true
  if (filter === 'open') return card.column !== 'done' && card.column !== 'parked'
  return card.column === 'done'
}

/** Build the ordered Kanban columns for `root` under `filter`, `byRecency`, and optional `search`. */
export function buildKanban(
  root: TrackerNode,
  filter: StatusFilter,
  byRecency = false,
  search?: SearchResult,
): KanbanColumn[] {
  const buckets = new Map<KanbanColumnId, KanbanCard[]>(ALL_COLUMNS.map((id) => [id, []]))
  for (const card of collectKanbanCards(root)) {
    if (!cardIncluded(card, filter, search)) continue
    buckets.get(card.column)?.push(card)
  }

  for (const [id, list] of buckets) {
    if (byRecency) {
      list.sort((a, b) => (b.node.updatedAt ?? -1) - (a.node.updatedAt ?? -1))
    } else if (id === 'needs-you') {
      // Actionable needs-you cards stay above stale items in map order.
      list.sort((a, b) => (a.node.state === 'stale' ? 1 : 0) - (b.node.state === 'stale' ? 1 : 0))
    }
  }

  const columnIds: readonly KanbanColumnId[] = search !== undefined
    ? ALL_COLUMNS.filter((id) => (buckets.get(id)?.length ?? 0) > 0)
    : filter === 'open'
      ? OPEN_COLUMNS
      : filter === 'done'
        ? ['done']
        : ALL_COLUMNS.filter((id) => id !== 'parked' || (buckets.get(id)?.length ?? 0) > 0)

  return columnIds.map((id) => ({ id, label: COLUMN_LABEL[id], cards: buckets.get(id) ?? [] }))
}
