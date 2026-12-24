import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { jsonText, lastMessage, tailOf } from './transcript'

export interface Chat {
  chatId: string
  title: string
  place: string
  summary: string
  next: string
  waiting: boolean
  finished: boolean
  updatedAt: number
}

const KEEP_MS = 7 * 24 * 3_600_000
const MOST = 60
const MAX_DEPTH = 3
const RECORDS = join(homedir(), 'Library', 'Application Support', 'Claude', 'claude-code-sessions')
const TRANSCRIPTS = join(homedir(), '.claude', 'projects')

const summarySchema = z.object({
  status_category: z.string().nullish(),
  status_detail: z.string().nullish(),
  needs_action: z.string().nullish(),
  asks_user: z.boolean().nullish(),
})

const recordSchema = z.object({
  sessionId: z.string().regex(/^local_[\w-]{1,80}$/),
  cliSessionId: z.string().max(200).optional(),
  lastAssistantCliSessionId: z.string().max(200).optional(),
  cwd: z.string().optional(),
  title: z.string().optional(),
  lastActivityAt: z.number().optional(),
  lastTurnEdgeAt: z.number().optional(),
  latestUserFrameAt: z.number().optional(),
  isArchived: z.boolean().optional(),
  btwLoweredFrom: z.unknown().optional(),
  postTurnSummary: z.unknown().optional(),
})
type ChatRecord = z.infer<typeof recordSchema>
const recordText = jsonText.pipe(recordSchema)
const summaryText = summarySchema.or(jsonText.pipe(summarySchema))

const ASKS = [
  /\?(?:\s*\([^()]{1,40}\/[^()]{1,40}\)\.?)?["')*_\s]*$/,
  /\byour (?:call|decision|choice|answer|approval|go-ahead|go|yes|ok|okay|pick|input)\b/i,
  /\b(?:wait|waits|waiting) (?:for|on) (?:you|your)\b/i,
  /\bawait(?:s|ing)? (?:you|your)\b/i,
  /\bplease (?:confirm|choose|decide|approve|answer|pick|reply)\b/i,
]

function short(text: string | null | undefined, limit = 240): string {
  const flat = (text ?? '').replace(/`([^`]*)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\s+/g, ' ').trim()
  return flat.length > limit ? `${flat.slice(0, limit - 1).trimEnd()}…` : flat
}

function askOf(text: string | null | undefined): string {
  const lines = (text ?? '').split(/\r?\n/).map((line) => short(line.replace(/^\s*[-*]\s+/, '')))
  const last = lines.findLast((line) => line !== '') ?? ''
  return ASKS.some((ask) => ask.test(last)) ? last : ''
}

const placeOf = (cwd: string | undefined): string => (cwd === undefined ? '' : short(basename(cwd.replace(/\/\.(?:claude\/)?worktrees\/.*$/, '')), 60))

function isListed(record: ChatRecord, now: number): boolean {
  const aside = (record.btwLoweredFrom ?? null) !== null || /^(btw:|side chat$)/i.test(record.title ?? '')
  return record.isArchived !== true && !aside && now - (record.lastActivityAt ?? 0) <= KEEP_MS
}

function progressOf(record: ChatRecord): { summary: string, next: string, finished: boolean, known: boolean } {
  if ((record.latestUserFrameAt ?? 0) > (record.lastTurnEdgeAt ?? 0)) return { summary: 'Working now.', next: '', finished: false, known: true }
  const turn = summaryText.safeParse(record.postTurnSummary).data
  const summary = short(turn?.status_detail)
  const needs = short(turn?.needs_action)
  const completed = turn?.status_category === 'completed'
  const blocked = turn?.status_category === 'blocked' || (turn?.asks_user === true && (!completed || needs !== ''))
  if (blocked) return { summary, next: needs || summary || 'It is waiting for your answer.', finished: false, known: true }
  if (completed) return { summary, next: '', finished: true, known: true }
  const next = askOf(turn?.status_detail)
  return { summary, next, finished: false, known: next !== '' }
}

function parseChat(text: string, now: number): { chat: Chat, transcript?: string } | undefined {
  const record = recordText.safeParse(text).data
  if (record === undefined || !isListed(record, now)) return undefined
  const { known, ...progress } = progressOf(record)
  const id = record.lastAssistantCliSessionId ?? record.cliSessionId
  const chat = {
    chatId: record.sessionId,
    title: short(record.title, 80) || 'Untitled chat',
    place: placeOf(record.cwd),
    ...progress,
    waiting: progress.next !== '',
    updatedAt: record.lastActivityAt ?? 0,
  }
  if (known || id === undefined || record.cwd === undefined) return { chat }
  return { chat, transcript: join(record.cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`) }
}

async function recordFiles(dir: string, depth = 0): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch((error: { code?: string }) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = await Promise.all(entries.map((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory() && depth < MAX_DEPTH) return recordFiles(path, depth + 1)
    return entry.isFile() && /^local_[\w-]+\.json$/.test(entry.name) ? [path] : []
  }))
  return files.flat()
}

async function mtimeOf(file: string): Promise<number | undefined> {
  try {
    return (await stat(file)).mtimeMs
  } catch {
    return undefined
  }
}

async function readChat(file: string, transcripts: string, now: number): Promise<Chat | undefined> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return undefined
  }
  const found = parseChat(text, now)
  if (found?.transcript === undefined) return found?.chat
  const next = askOf(lastMessage(await tailOf(join(transcripts, found.transcript))))
  return { ...found.chat, next, waiting: next !== '' }
}

export function chatReader(records = RECORDS, transcripts = TRANSCRIPTS): (now: number) => Promise<Chat[]> {
  let cache = new Map<string, { mtime: number, chat: Chat | undefined }>()
  return async (now) => {
    const next: typeof cache = new Map()
    for (const file of await recordFiles(records)) {
      const mtime = await mtimeOf(file)
      if (mtime === undefined || now - mtime > KEEP_MS) continue
      const before = cache.get(file)
      next.set(file, before?.mtime === mtime ? before : { mtime, chat: await readChat(file, transcripts, now) })
    }
    cache = next
    return [...next.values()]
      .flatMap(({ chat }) => (chat !== undefined && now - chat.updatedAt <= KEEP_MS ? [chat] : []))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MOST)
  }
}
