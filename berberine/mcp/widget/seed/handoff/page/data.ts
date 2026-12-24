import { z } from 'zod'

const stage = z.object({ name: z.string(), done: z.boolean() })
const todo = z.object({ id: z.string(), text: z.string(), done: z.boolean(), closedAt: z.number().optional(), stages: z.array(stage).optional() })
const chat = z.object({
  chatId: z.string(),
  source: z.string(),
  title: z.string(),
  summary: z.string(),
  next: z.string(),
  waiting: z.boolean(),
  updatedAt: z.number(),
  done: z.boolean(),
  place: z.string().optional(),
  opens: z.boolean().optional(),
  todos: z.array(todo).optional(),
})

export const chatList = z.object({ entries: z.array(chat), problem: z.string().optional() })
export type Chat = z.infer<typeof chat>
export type Todo = z.infer<typeof todo>
export type Stage = z.infer<typeof stage>

const CLOTH = ['#9C5B47', '#8C5E36', '#4F6B55', '#4F6A85', '#76628C', '#7D683A', '#566A78', '#8A5A6A']

const hash = (text: string) => [...text].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7)

export const keyOf = (chat: Chat) => JSON.stringify([chat.source, chat.chatId])
export const openCount = (chat: Chat) => (chat.todos ?? []).filter((todo) => !todo.done && todo.closedAt === undefined).length
export const bindingOf = (chat: Chat) => CLOTH[hash(keyOf(chat)) % CLOTH.length] ?? '#4F6A85'
export const spineWidth = (chat: Chat) => `${String(86 + hash(keyOf(chat)) % 15)}%`

export function ageOf(now: number, time: number): string {
  const minutes = Math.max(0, Math.floor((now - time) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${String(minutes)} min ago`
  if (minutes < 1440) return `${String(Math.floor(minutes / 60))} h ago`
  return `${String(Math.floor(minutes / 1440))} d ago`
}
