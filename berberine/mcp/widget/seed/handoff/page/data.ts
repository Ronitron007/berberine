import { z } from 'zod'

const stage = z.object({ name: z.string(), done: z.boolean() })
export const TAG_LABELS = { discovered: 'Discovered', decide: 'You decide', cleanup: 'Cleanup' }
const tag = z.enum(['discovered', 'decide', 'cleanup'])
const todo = z.object({ id: z.string(), text: z.string(), done: z.boolean(), closedAt: z.number().optional(), stages: z.array(stage).optional(), tags: z.array(tag).optional() })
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

export const keyOf = (chat: Chat) => JSON.stringify([chat.source, chat.chatId])
export const openCount = (chat: Chat) => (chat.todos ?? []).filter((todo) => !todo.done && todo.closedAt === undefined).length

export function ageOf(now: number, time: number): string {
  const minutes = Math.max(0, Math.floor((now - time) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${String(minutes)} min ago`
  if (minutes < 1440) return `${String(Math.floor(minutes / 60))} h ago`
  return `${String(Math.floor(minutes / 1440))} d ago`
}
