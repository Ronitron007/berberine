/**
 * The search of the tracker page: a pure filter of the tree, so the bundle check runs the same code as the page.
 * @module
 */
import type { TrackerChat, TrackerNode } from './schema.ts'

/** The result of one search: the nodes that match, the nodes that show, and the nodes that open. */
export interface SearchResult {
  /** The text of the search, trimmed and in lower case. */
  text: string
  /** The nodes whose own text has the search text. */
  matched: Set<string>
  /** The nodes that show: each match and each node above a match. */
  shown: Set<string>
  /** The nodes above a match: they open, so the path to each match shows. */
  open: Set<string>
}

/** The texts of one node that the search reads. */
function textsOf(node: TrackerNode, chats: ReadonlyMap<string, TrackerChat>): string[] {
  const texts = [node.name, node.what, node.where ?? '']
  if (node.assignee !== undefined) texts.push(node.assignee)
  if (node.lastActor !== undefined) texts.push(node.lastActor)
  // A PR or an issue row: its number with and without `#`. Its title is `what`.
  if (node.kind === 'pr' || node.kind === 'issue') texts.push(node.id.slice(node.id.indexOf(':') + 1))
  const chat = node.chat === undefined ? undefined : chats.get(node.chat)
  if (chat !== undefined) texts.push(chat.title, ...chat.branches)
  return texts
}

/**
 * Search the tree under `root` for `query`, with no case. Undefined for an empty query. A match keeps the nodes
 * above it, so the path shows. A node that does not match and has no match under it does not show.
 */
export function searchTree(root: TrackerNode, chats: ReadonlyMap<string, TrackerChat>, query: string): SearchResult | undefined {
  const text = query.trim().toLowerCase()
  if (text === '') return undefined
  const result: SearchResult = { text, matched: new Set(), shown: new Set(), open: new Set() }
  const walk = (node: TrackerNode): boolean => {
    let below = false
    for (const child of node.children) if (walk(child)) below = true
    const own = textsOf(node, chats).some((item) => item.toLowerCase().includes(text))
    if (own) result.matched.add(node.id)
    if (below) result.open.add(node.id)
    if (own || below) result.shown.add(node.id)
    return own || below
  }
  walk(root)
  return result
}

/** The parts of `text` for a highlight: each part with `hit` true is one match of the search text. */
export function highlightParts(text: string, search: string): Array<{ text: string, hit: boolean }> {
  if (search === '') return [{ text, hit: false }]
  const lower = text.toLowerCase()
  const parts: Array<{ text: string, hit: boolean }> = []
  let from = 0
  for (let at = lower.indexOf(search); at !== -1; at = lower.indexOf(search, at + search.length)) {
    if (at > from) parts.push({ text: text.slice(from, at), hit: false })
    parts.push({ text: text.slice(at, at + search.length), hit: true })
    from = at + search.length
  }
  if (from < text.length) parts.push({ text: text.slice(from), hit: false })
  return parts
}
