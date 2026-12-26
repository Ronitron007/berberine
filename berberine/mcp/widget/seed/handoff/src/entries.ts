import type { WidgetAction, WidgetScope } from 'berberine:widget'
import { z } from 'zod'
import type { Chat } from './chats'

export const SLUG = 'handoff'
export const TITLE = 'Sync'
export const APP = 'Claude app'
export const MAX_TODOS = 20
export const MAX_BUSY_CHATS = 100
const KEEP_DONE_MS = 24 * 3_600_000

export const text = (limit: number) => z.string().trim().min(1).max(limit)

export const OTHER_CHAT = 'In each other chat, also a normal chat of the Claude app, use another source, such as "Claude chat": call record first, then todo.'

const CHAT_ID = 'the id of the chat. When the environment variable CLAUDE_CODE_HOST_SESSION_ID is set (local_...), use its value. Otherwise use one fixed id that you choose for this chat'
const SOURCE = `the app that the chat is in. It is "${APP}" only when CLAUDE_CODE_HOST_SESSION_ID is set: only these Claude Code sessions are in the list by themselves. ${OTHER_CHAT}`

export const key = z.object({ chatId: text(128).describe(CHAT_ID), source: text(40).describe(SOURCE) })
export type Key = z.infer<typeof key>

export const note = key.extend({
  title: text(80),
  summary: text(240),
  next: text(160),
  waiting: z.boolean(),
  link: z.string().regex(/^https:\/\/claude\.ai\/(?:chat|code)\/[\w-]{1,100}$/).optional().describe('the claude.ai link of this chat, so that the user can open it from here'),
}).strict()

export const stage = z.object({ name: text(40), done: z.boolean() }).strict()

export const tags = z.array(z.enum(['discovered', 'decide', 'cleanup'])).max(3).refine((list) => new Set(list).size === list.length, 'each tag one time')

export interface Todo {
  id: string
  text: string
  done: boolean
  at: number
  doneAt?: number
  closedAt?: number
  stages?: z.infer<typeof stage>[]
  tags?: z.infer<typeof tags>
}

export type Entry = z.infer<typeof note> & { place?: string, updatedAt: number, done: boolean, gone?: true, todos?: Todo[] }

export interface State {
  entries: Entry[]
  updatedAt: number
  waiting?: number
  problem?: string
}

export type Scope = WidgetScope<State>

export const EMPTY: State = { entries: [], updatedAt: 0 }

export const action = <const N extends string, A, R>(one: WidgetAction<State, A, R> & { name: N }) => one

const isShown = (todo: Todo) => todo.closedAt === undefined
const isOpen = (todo: Todo) => !todo.done && isShown(todo)
const isWaiting = (entry: Entry) => entry.waiting && !entry.done
const todosOf = (entry: Entry) => entry.todos ?? []
export const openTodos = (entry: Entry) => todosOf(entry).filter(isOpen)
const endedTodos = (entry: Entry) => todosOf(entry).filter((todo) => todo.done || !isShown(todo))

export const isSame = (a: Key, b: Key) => a.source === b.source && a.chatId === b.chatId
export function checkRoom(list: Todo[]): void {
  if (list.filter(isOpen).length > MAX_TODOS) throw new Error(`Nothing changed: a chat holds ${String(MAX_TODOS)} open to-dos. Tick the ones that are done, or put small discovered tasks together in one with edit.`)
}

export const later = (state: State) => Math.max(Date.now(), state.updatedAt + 1)

export function settle(entries: Entry[], updatedAt: number, problem?: string): State {
  return {
    entries: [...entries].sort((a, b) => b.updatedAt - a.updatedAt),
    updatedAt,
    waiting: entries.filter(isWaiting).length,
    ...(problem === undefined ? {} : { problem }),
  }
}

export async function changeTodos(w: Scope, chat: Key, change: (list: Todo[]) => Todo[]): Promise<{ todos: Todo[] }> {
  const { entries } = await w.update((state) => {
    const match = state.entries.find((entry) => isSame(entry, chat))
    if (match === undefined) {
      throw new Error(chat.source === APP
        ? `No such chat here. Only Claude Code sessions of the Claude app come here by themselves, each 15 seconds. When CLAUDE_CODE_HOST_SESSION_ID is set, check that the chatId is its value, wait, and call this again. ${OTHER_CHAT}`
        : 'No such chat here. Save it with record first.')
    }
    const todos = change(todosOf(match))
    const next = { ...match, todos }
    const startsWork = chat.source === APP && openTodos(match).length === 0 && openTodos(next).length > 0
    if (startsWork && state.entries.filter((entry) => entry.source === APP && openTodos(entry).length > 0).length >= MAX_BUSY_CHATS) {
      throw new Error(`Nothing changed: ${String(MAX_BUSY_CHATS)} chats of the Claude app hold open to-dos, and that is the limit. Ask the user which old to-dos to tick or close first.`)
    }
    return settle(state.entries.map((entry) => (entry === match ? next : entry)), later(state), state.problem)
  })
  return { todos: entries.find((entry) => isSame(entry, chat))?.todos ?? [] }
}

export function linkOf({ source, chatId, link }: Entry): string | undefined {
  if (source === APP) return /^local_[\w-]{1,80}$/.test(chatId) ? `claude://claude.ai/epitaxy/${chatId}` : undefined
  if (/^codex/i.test(source) && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(chatId)) return `codex://threads/${chatId}`
  return link
}

export function merge(entries: Entry[], chats: Chat[]): Entry[] {
  const before = new Map(entries.filter((entry) => entry.source === APP).map((entry) => [entry.chatId, entry]))
  const fromApp = chats.map(({ finished, ...chat }): Entry => {
    const old = before.get(chat.chatId)
    const same = old !== undefined && old.next === chat.next && old.summary === chat.summary
    const hasWork = old !== undefined && openTodos(old).length > 0
    return { ...chat, source: APP, done: same ? old.done : finished && !hasWork, ...(old?.todos ? { todos: old.todos } : {}) }
  })
  const listed = new Set(chats.map((chat) => chat.chatId))
  const gone = [...before.values()]
    .filter((entry) => !listed.has(entry.chatId) && todosOf(entry).length > 0)
    .map((entry): Entry => ({ ...entry, gone: true }))
  return [...entries.filter((entry) => entry.source !== APP), ...fromApp, ...gone]
}

export function sweepTodos(state: State, now: number): State {
  const stamp = (todo: Todo): Todo => (todo.done && todo.doneAt === undefined ? { ...todo, doneAt: now } : todo)
  const keep = (todo: Todo) => {
    const since = todo.closedAt ?? (todo.done ? todo.doneAt : undefined)
    return since === undefined || now - since < KEEP_DONE_MS
  }
  const needs = (entry: Entry) => todosOf(entry).some((todo) => !keep(todo) || stamp(todo) !== todo)
  if (!state.entries.some(needs)) return state
  const entries = state.entries
    .map((entry) => (needs(entry) ? { ...entry, todos: todosOf(entry).map(stamp).filter(keep) } : entry))
    .filter((entry) => entry.gone !== true || todosOf(entry).length > 0)
  return settle(entries, Math.max(now, state.updatedAt + 1), state.problem)
}

export function brief({ entries, updatedAt }: State) {
  const open = entries.filter((entry) => !entry.done)
  const waiting = open.filter(isWaiting)
  const left = entries.reduce((sum, entry) => sum + openTodos(entry).length, 0)
  const items = [...waiting, ...open.filter((entry) => !entry.waiting)].slice(0, 5).map((entry) => {
    const todo = openTodos(entry).map((one) => one.text)
    const did = endedTodos(entry).map((one) => one.text)
    return {
      title: entry.title,
      summary: entry.summary,
      next: entry.next || entry.summary,
      waiting: entry.waiting,
      ...(todo.length > 0 ? { left: todo } : {}),
      ...(did.length > 0 ? { did } : {}),
    }
  })
  const chats = open.length > 0 ? `${String(open.length)} open · ${String(waiting.length)} waiting for you` : 'No open chats'
  return { title: TITLE, updatedAt, waiting: waiting.length > 0, items, summary: left > 0 ? `${chats} · ${String(left)} to-dos left` : chats }
}
