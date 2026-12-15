/**
 * The source `board` of the collector: read-only view of Berberine's Message Board (`board`) widget state.
 * Reads `<data home>/storages/widgets.json` (or `$TRACKER_BOARD_FILE` when set, for tests) and extracts handoffs,
 * reviews, claims, and notes with their referenced issues/PRs/docs and most recent actor. Gracefully returns `[]`
 * when the file or `board` widget does not exist.
 * @module
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { BoardPost } from './model'

/** Resolve the path to read Message Board state from. Returns undefined if explicitly disabled (`none`). */
export function boardFile(dataHomePath: string): string | undefined {
  const env = process.env.TRACKER_BOARD_FILE
  if (env !== undefined) {
    const trimmed = env.trim()
    return trimmed === '' || trimmed === 'none' ? undefined : trimmed
  }
  return join(dataHomePath, 'storages', 'widgets.json')
}

const actorRefSchema = z.object({
  provider: z.string().min(1).max(64),
  model: z.string().optional(),
})

const replySchema = z.object({
  id: z.number().optional(),
  from: actorRefSchema.optional(),
  text: z.string().optional(),
  at: z.string().optional(),
})

const postSchema = z.object({
  id: z.number().int(),
  kind: z.string().default('note'),
  status: z.string().default('open'),
  from: actorRefSchema.optional(),
  to: z.string().optional(),
  claimedBy: actorRefSchema.optional(),
  claimedAt: z.string().optional(),
  completedBy: actorRefSchema.optional(),
  completedAt: z.string().optional(),
  title: z.string().default(''),
  refs: z.array(z.string()).optional(),
  replies: z.array(replySchema).optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})

function parseTime(iso: string | undefined): number {
  if (iso === undefined) return 0
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : 0
}

/** Extract PR numbers, issue numbers, and primary doc/unit names from a board post's refs and title. */
export function parseBoardRefs(title: string, refs: readonly string[]): { issueNumbers: number[], prNumbers: number[], docNames: string[] } {
  const prs = new Set<number>()
  const issues = new Set<number>()
  const docs = new Set<string>()

  const addMatches = (text: string, re: RegExp, target: Set<number>): void => {
    for (const match of text.matchAll(re)) {
      const n = Number(match[1])
      if (Number.isInteger(n) && n > 0) target.add(n)
    }
  }

  for (const ref of refs) {
    addMatches(ref, /\/pull\/(\d+)\b/gi, prs)
    addMatches(ref, /\bPR\s*#?(\d+)\b/gi, prs)
    addMatches(ref, /\/issues\/(\d+)\b/gi, issues)
    addMatches(ref, /\bissue\s*#?(\d+)\b/gi, issues)
  }
  addMatches(title, /\bPR\s*#?(\d+)\b/gi, prs)
  addMatches(title, /\bissue\s*#?(\d+)\b/gi, issues)
  // Standalone `#123` in title (e.g. `(#368)`) counts as an issue unless it was already matched as a PR.
  for (const match of title.matchAll(/(?<!\bPR\s)(?<!\bpull\s)#(\d+)\b/gi)) {
    const n = Number(match[1])
    if (Number.isInteger(n) && n > 0 && !prs.has(n)) issues.add(n)
  }

  // Unit-style dotted names mentioned in title (e.g. `perf_storage.migrate`, `dock.eye`).
  for (const match of title.matchAll(/\b([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)\b/gi)) {
    const name = match[1]
    if (name !== undefined && !/\.(?:md|ts|tsx|js|mjs|json|css|yml)$/i.test(name)) docs.add(name)
  }
  // Primary spec/plan/task doc ref: take doc refs that appear in the title, or the first doc ref of the post.
  const refDocs: string[] = []
  for (const ref of refs) {
    const match = /\bdocs\/(?:specs|plans|tasks)\/([A-Za-z0-9_.-]+)\.md\b/i.exec(ref)
    if (match?.[1] !== undefined) refDocs.push(match[1])
  }
  const titleLower = title.toLowerCase()
  let matchedByTitle = false
  for (const name of refDocs) {
    const plain = name.toLowerCase().replace(/[-_]/g, '')
    if (titleLower.replace(/[-_]/g, '').includes(plain)) {
      docs.add(name)
      matchedByTitle = true
    }
  }
  if (!matchedByTitle && refDocs[0] !== undefined) docs.add(refDocs[0])

  return { issueNumbers: [...issues], prNumbers: [...prs], docNames: [...docs] }
}

/** Parse raw JSON (either full `widgets.json` or standalone `{ posts }`) into normalized `BoardPost[]`. */
export function parseBoardJson(raw: unknown): BoardPost[] {
  if (typeof raw !== 'object' || raw === null) return []
  const obj = raw as {
    tables?: { state?: { board?: { data?: { posts?: unknown } } } }
    state?: { posts?: unknown }
    posts?: unknown
  }
  const list = obj.tables?.state?.board?.data?.posts ?? obj.state?.posts ?? obj.posts
  if (!Array.isArray(list)) return []

  const posts: BoardPost[] = []
  for (const item of list) {
    const parsed = postSchema.safeParse(item)
    if (!parsed.success) continue
    const data = parsed.data
    const from = data.from?.provider ?? 'unknown'
    const createdAt = parseTime(data.createdAt)
    const updatedAt = parseTime(data.updatedAt) || createdAt

    let lastActor = from
    let lastActedAt = createdAt
    const consider = (actor: string | undefined, at: number): void => {
      if (actor === undefined || actor === '') return
      if (at >= lastActedAt) {
        lastActor = actor
        lastActedAt = at
      }
    }
    if (data.claimedBy !== undefined) consider(data.claimedBy.provider, parseTime(data.claimedAt) || updatedAt)
    for (const reply of data.replies ?? []) {
      consider(reply.from?.provider, parseTime(reply.at))
    }
    if (data.completedBy !== undefined) consider(data.completedBy.provider, parseTime(data.completedAt) || updatedAt)
    if (updatedAt > lastActedAt) lastActedAt = updatedAt

    const refs = data.refs ?? []
    const { issueNumbers, prNumbers, docNames } = parseBoardRefs(data.title, refs)
    posts.push({
      id: data.id,
      kind: data.kind,
      status: data.status,
      from,
      ...(data.to === undefined ? {} : { to: data.to }),
      ...(data.claimedBy === undefined ? {} : { claimedBy: data.claimedBy.provider }),
      ...(data.completedBy === undefined ? {} : { completedBy: data.completedBy.provider }),
      title: data.title,
      refs,
      issueNumbers,
      prNumbers,
      docNames,
      createdAt,
      updatedAt,
      lastActor,
      lastActedAt,
    })
  }
  return posts.sort((a, b) => b.lastActedAt - a.lastActedAt)
}

/** Read the Message Board posts from `file`. Returns `[]` when the file is missing or has no board state. */
export async function readBoard(file: string | undefined): Promise<BoardPost[]> {
  if (file === undefined) return []
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return []
  }
  try {
    return parseBoardJson(JSON.parse(text))
  } catch {
    return []
  }
}
