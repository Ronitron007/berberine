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

const CLOTH = ['#7A2B2B', '#1F4D3D', '#24406B', '#94481F', '#56305F', '#86611A', '#1F5A66', '#8A3E56', '#3F4A57', '#4D5E2A']

const hash = (text: string) => [...text].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7)

export const keyOf = (chat: Chat) => JSON.stringify([chat.source, chat.chatId])
export const openCount = (chat: Chat) => (chat.todos ?? []).filter((todo) => !todo.done && todo.closedAt === undefined).length
export function bookSize(chat: Chat) {
  const own = hash(keyOf(chat))
  return { '--thick': `${String(24 + Math.min(openCount(chat), 8))}px`, '--left': `${String(own % 4 * 3)}px`, '--right': `${String(16 + (own >> 3) % 4 * 4)}px` }
}

export function clothsOf(chats: Chat[]): Map<string, string> {
  const cloths = new Map<string, string>()
  let last = -1
  for (const chat of chats) {
    const own = hash(keyOf(chat)) % CLOTH.length
    last = own === last ? (own + 1) % CLOTH.length : own
    cloths.set(keyOf(chat), CLOTH[last] ?? '')
  }
  return cloths
}

export function ageOf(now: number, time: number): string {
  const minutes = Math.max(0, Math.floor((now - time) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${String(minutes)} min ago`
  if (minutes < 1440) return `${String(Math.floor(minutes / 60))} h ago`
  return `${String(Math.floor(minutes / 1440))} d ago`
}
