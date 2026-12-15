/**
 * The source `sessions` of the collector: the session records of the Claude desktop app (Code tab). The app keeps one
 * JSON file for each session, `<folder>/<account>/<org>/local_<id>.json`. The reader is read-only, and it keeps only
 * these fields of a record: the id, the title, the folder, the time of the last activity, the PRs with their branch and
 * state, the branches that the session worked on, and the two lines of the summary after its last turn. The rest of a
 * record, such as the settings and the prompts, stays in the file.
 *
 * A session counts when it is not archived, is not a side chat, works in the folder of the repository or a folder below
 * it, and had activity in the last 7 days.
 * @module
 */
import { open, readdir, readFile, stat, type FileHandle } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { z } from 'zod'
import { plain } from './docs'
import type { AppSession } from './model'

/** The reader keeps the sessions with activity in this time: the 7 days of the rail. */
export const KEEP_SESSIONS_MS = 7 * 24 * 3_600_000

/** The folder of the session records: `$TRACKER_CLAUDE_SESSIONS`, else the folder of the desktop app. */
export function sessionsFolder(): string {
  const set = process.env.TRACKER_CLAUDE_SESSIONS
  return set !== undefined && set.trim() !== '' ? set : join(homedir(), 'Library', 'Application Support', 'Claude', 'claude-code-sessions')
}

/** The folder of the Claude Code transcripts: `$TRACKER_CLAUDE_PROJECTS`, else `~/.claude/projects`. */
export function projectsFolder(): string {
  const set = process.env.TRACKER_CLAUDE_PROJECTS
  return set !== undefined && set.trim() !== '' ? set : join(homedir(), '.claude', 'projects')
}

/** The reader reads this many bytes at the end of a transcript, as the hook does. */
const TAIL_BYTES = 512 * 1024

/** A call that waits for the operator: "your call on X", "waiting for your yes", "please confirm". */
const CALL = /\byour (?:call|decision|choice|answer|approval|go-ahead|go|yes|ok|okay|pick|input)\b|\b(?:wait|waits|waiting) (?:for|on) (?:you|your)\b|\bawait(?:s|ing)? (?:you|your)\b|\bplease (?:confirm|choose|decide|approve|answer|pick|reply)\b/i

/**
 * The last line of a text when it asks the operator something, as one plain short line, else undefined. It asks when
 * it ends with a question (also with its choices in brackets after it), or when it has a call that waits for the operator. A question that the same line answers
 * ("Root cause? A stale cache. Fixed.") does not end the line, so it is not an ask.
 */
export function askLine(text: string | undefined): string | undefined {
  const last = (text ?? '').split(/\r?\n/).map((item) => plain(item.replace(/^\s*[-*]\s+/, ''))).filter((item) => item !== '').at(-1)
  if (last === undefined) return undefined
  // A question can end with its choices in brackets: "Proceed? (y/n)", "Keep it? (yes/no)", "Which one? (A/B)".
  return /\?(?:\s*\([^()]{1,40}\/[^()]{1,40}\)\.?)?["')*_\s]*$/.test(last) || CALL.test(last) ? line(last) : undefined
}

/** The text of the last assistant message of the tail of a transcript (JSON lines), as the hook reads it. */
export function lastAssistantText(tail: string): string | undefined {
  const entries: unknown[] = []
  for (const item of tail.split('\n')) {
    try { entries.push(JSON.parse(item)) } catch { /* a cut line at the start of the tail */ }
  }
  const message = (entry: unknown): { id?: unknown, content?: unknown } | undefined => {
    const value = entry as { type?: unknown, message?: { id?: unknown, content?: unknown } } | null
    return value?.type === 'assistant' ? value.message : undefined
  }
  const texts = (entry: unknown): string[] => {
    const content = message(entry)?.content
    if (typeof content === 'string') return [content]
    return Array.isArray(content) ? content.flatMap((block: { type?: unknown, text?: unknown } | null) => (block?.type === 'text' && typeof block.text === 'string' ? [block.text] : [])) : []
  }
  let last: unknown
  for (let at = entries.length - 1; at >= 0 && last === undefined; at -= 1) if (texts(entries[at]).length > 0) last = entries[at]
  if (last === undefined) return undefined
  // One message can come in several lines with the same message id.
  const id = message(last)?.id
  return (id === undefined ? texts(last) : entries.filter((entry) => message(entry)?.id === id).flatMap(texts)).join('\n')
}

/** The tail of a file, or undefined when it can not be read. */
async function tailOf(path: string): Promise<string | undefined> {
  let handle: FileHandle
  try { handle = await open(path, 'r') } catch { return undefined }
  try {
    const { size } = await stat(path)
    const start = Math.max(0, size - TAIL_BYTES)
    const buffer = new Uint8Array(size - start)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, start)
    return new TextDecoder().decode(buffer.subarray(0, bytesRead))
  } catch {
    return undefined
  } finally {
    await handle.close()
  }
}

/** The folder name of Claude Code for the transcripts of a working folder: each other character than a letter or a digit is `-`. */
const projectName = (cwd: string): string => cwd.replace(/[^A-Za-z0-9]/g, '-')

const prSchema = z.object({ prNumber: z.number().int(), branch: z.string().optional(), state: z.string().optional() })
const summarySchema = z.object({
  status_category: z.string().nullable().optional(),
  status_detail: z.string().nullable().optional(),
  needs_action: z.string().nullable().optional(),
  asks_user: z.boolean().nullable().optional(),
})
const recordSchema = z.object({
  sessionId: z.string().min(1).max(200),
  cliSessionId: z.string().max(200).optional(),
  lastAssistantCliSessionId: z.string().max(200).optional(),
  cwd: z.string().optional(),
  title: z.string().optional(),
  lastActivityAt: z.number().optional(),
  lastTurnEdgeAt: z.number().optional(),
  latestUserFrameAt: z.number().optional(),
  isArchived: z.boolean().optional(),
  btwLoweredFrom: z.unknown().optional(),
  branch: z.string().optional(),
  workedBranches: z.unknown().optional(),
  prs: z.array(z.unknown()).optional(),
  postTurnSummary: z.unknown().optional(),
})

/** A folder in the repository folder, or in a folder below it (a worktree). */
function inRepo(repo: string, cwd: string | undefined): boolean {
  if (cwd === undefined) return false
  const path = relative(repo, cwd)
  return path === '' || (!path.startsWith('..') && !isAbsolute(path))
}

/** A value that the app keeps as a JSON text in some records and as a value in others. */
function loose(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return undefined }
}

/** A line of the summary, cut to one short line. */
function line(text: string | null | undefined): string | undefined {
  if (text == null) return undefined
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat === '' ? undefined : flat.slice(0, 240)
}

/** Parse one session record, or undefined for a record that does not count. */
export function parseSession(text: string, repo: string, now: number): AppSession | undefined {
  let json: unknown
  try { json = JSON.parse(text) } catch { return undefined }
  const checked = recordSchema.safeParse(json)
  if (!checked.success) return undefined
  const record = checked.data
  const title = record.title ?? ''
  if (record.isArchived === true || record.btwLoweredFrom !== undefined || /^btw:/i.test(title) || title === 'Side chat') return undefined
  if (!inRepo(repo, record.cwd)) return undefined
  const lastAt = record.lastActivityAt ?? 0
  if (now - lastAt > KEEP_SESSIONS_MS) return undefined
  const prs = (record.prs ?? []).flatMap((item) => {
    const pr = prSchema.safeParse(item)
    return pr.success ? [{ number: pr.data.prNumber, ...(pr.data.branch === undefined ? {} : { branch: pr.data.branch }), open: pr.data.state === 'OPEN' }] : []
  })
  const worked = z.array(z.string()).safeParse(loose(record.workedBranches))
  const branches = [...new Set([...(worked.success ? worked.data : []), ...(record.branch === undefined ? [] : [record.branch])])]
  const branch = record.branch
  const summary = summarySchema.safeParse(loose(record.postTurnSummary))
  const category = summary.success ? summary.data.status_category ?? undefined : undefined
  const statusLine = summary.success ? line(summary.data.status_detail) : undefined
  // A real ask: the summary asks the operator, or its line asks a question or waits for the operator. The reader also
  // reads the last message of the transcript (`transcript`) for a session that is not done.
  const detail = summary.success ? summary.data.status_detail ?? undefined : undefined
  // A blocked session waits on the operator: its action line says what to decide, also with no question in it.
  const needsYou = summary.success && (summary.data.asks_user === true || category === 'blocked')
    ? line(summary.data.needs_action) ?? askLine(detail) ?? (category === 'blocked' ? undefined : line(detail) ?? 'The chat asks you a question.')
    : category === 'completed' ? undefined : askLine(detail)
  const working = (record.latestUserFrameAt ?? 0) > (record.lastTurnEdgeAt ?? 0)
  const transcriptId = record.lastAssistantCliSessionId ?? record.cliSessionId
  return {
    id: record.sessionId,
    ...(record.cliSessionId === undefined ? {} : { cliSessionId: record.cliSessionId }),
    title: title === '' ? record.sessionId : title,
    ...(record.cwd === undefined ? {} : { folder: record.cwd }),
    lastAt,
    working,
    ...(category === undefined ? {} : { category }),
    ...(statusLine === undefined ? {} : { statusLine }),
    ...(needsYou === undefined ? {} : { needsYou }),
    prs,
    branches,
    ...(branch === undefined ? {} : { branch }),
    ...(transcriptId === undefined || record.cwd === undefined || category === 'completed' ? {} : { transcript: join(projectName(record.cwd), `${transcriptId}.jsonl`) }),
  }
}

/**
 * Read the sessions of the folder `folder` for the repository `repo`. A record whose file changed before the 7 days is
 * not read, and a file that the reader read before and that did not change is not read again.
 */
export class SessionsReader {
  private cache = new Map<string, { mtime: number, repo: string, session: AppSession | undefined }>()

  constructor(private readonly folder: string, private readonly projects: string = projectsFolder()) {}

  async read(repo: string, now: number): Promise<AppSession[]> {
    const files: string[] = []
    const walk = async (dir: string, depth: number): Promise<void> => {
      let entries
      try { entries = await readdir(dir, { withFileTypes: true }) } catch (error) {
        // With no folder, the desktop app has no session yet.
        if ((error as { code?: unknown } | null)?.code === 'ENOENT') return
        throw error
      }
      for (const entry of entries) {
        const path = join(dir, entry.name)
        if (entry.isDirectory() && depth < 3) await walk(path, depth + 1)
        else if (entry.isFile() && /^local_[\w-]+\.json$/.test(entry.name)) files.push(path)
      }
    }
    await walk(this.folder, 0)
    const sessions: AppSession[] = []
    const seen = new Set<string>()
    for (const file of files) {
      const info = await stat(file).catch(() => undefined)
      if (info === undefined || now - info.mtimeMs > KEEP_SESSIONS_MS) continue
      seen.add(file)
      let cached = this.cache.get(file)
      if (cached?.mtime !== info.mtimeMs || cached.repo !== repo) {
        const text = await readFile(file, 'utf8').catch(() => undefined)
        if (text === undefined) continue
        const session = parseSession(text, repo, now)
        // The last message of the session ends with a question to the operator: a real ask, also with no summary ask.
        if (session?.transcript !== undefined && session.needsYou === undefined) {
          const ask = askLine(lastAssistantText(await tailOf(join(this.projects, session.transcript)) ?? ''))
          if (ask !== undefined) session.needsYou = ask
        }
        if (session !== undefined) delete session.transcript
        cached = { mtime: info.mtimeMs, repo, session }
        this.cache.set(file, cached)
      }
      const session = cached.session
      if (session !== undefined && now - session.lastAt <= KEEP_SESSIONS_MS) sessions.push(session)
    }
    for (const file of this.cache.keys()) if (!seen.has(file)) this.cache.delete(file)
    return sessions.sort((a, b) => b.lastAt - a.lastAt)
  }
}
