import { z } from 'zod'
import { action, changeTodos, checkRoom, key, MAX_TODOS, stage, tags, text, type Todo } from './entries'

const MAX_STAGES = 12
const oneTodo = key.extend({ id: text(40) }).strict()

const TAGS = 'small labels beside the text, so do not write them in the text. discovered: you found this work, and the user did not ask for it. decide: it needs a choice of the user. cleanup: tidying that can wait'

const todoArgs = key.extend({
  add: z.array(z.union([text(140), z.object({ text: text(140), tags: tags.describe(TAGS) }).strict()])).max(MAX_TODOS).optional()
    .describe('one thing each. Plain text is what the user asked this chat to do, in the words of the user, as a goal. Work that you discovered and that is still open is { text, tags: ["discovered"] }. Never your own steps, or a task that you finish in this reply'),
  edit: z.array(z.object({ id: text(40), text: text(140).optional(), tags: tags.optional().describe(`${TAGS}. This replaces its whole list`) })).optional().describe('rewrite a to-do, when the user changes the ask, or when it is built but not fully checked. When the user asks for a discovered task, take its tags away'),
  stages: z.array(z.object({ id: text(40), stages: z.array(stage).max(MAX_STAGES) }).strict()).optional()
    .describe('the named stages of a to-do, in order, for work that goes through stages. They show as small sub-headers under it. This replaces its whole list, and an empty list takes them away'),
  tick: z.array(text(40)).optional().describe('to-dos whose goal is clearly met. The widget deletes a ticked one after 24 hours'),
}).strict().describe('the things that the user asked one chat for, and the open work that the chat discovered, so that nobody has to scroll back. Add each one when it comes up. The user cannot edit them in the widget, only tick or close them.')

type Change = z.infer<typeof todoArgs>

function changed(list: Todo[], { add = [], edit = [], stages = [], tick = [] }: Change, now: number): Todo[] {
  const old = list.map((todo) => {
    const words = edit.find((one) => one.id === todo.id)
    const steps = stages.find((one) => one.id === todo.id)
    return {
      ...todo,
      ...(words?.text === undefined ? {} : { text: words.text }),
      ...(words?.tags === undefined ? {} : { tags: words.tags }),
      ...(steps === undefined ? {} : { stages: steps.stages }),
      ...(tick.includes(todo.id) && !todo.done ? { done: true, doneAt: now } : {}),
    }
  })
  const all = [...old, ...add.map((one, index) => ({ ...(typeof one === 'string' ? { text: one } : one), id: (now + index).toString(36), done: false, at: now }))]
  if (add.length > 0) checkRoom(all)
  return all
}

export const todoActions = [
  action({
    name: 'todo', kind: 'mutation', args: todoArgs,
    description: 'Add, reword, tick or set the stages of the to-dos of one chat, which hold what the user asked it to do and the open work it discovered; agents use this, not tick.',
    handler: (args, w) => changeTodos(w, args, (list) => changed(list, args, Date.now())),
  }),
  action({
    name: 'tick', kind: 'mutation', description: 'Only for the page: check or uncheck one to-do; setDone is for a whole chat, and agents tick with todo.',
    args: oneTodo.extend({ done: z.boolean() }).strict(),
    handler: ({ id, done, ...chat }, w) => changeTodos(w, chat, (list) => list.map((todo) => (todo.id === id ? { ...todo, done, doneAt: done ? todo.doneAt ?? Date.now() : undefined } : todo))),
  }),
  action({
    name: 'order', kind: 'mutation', description: 'Only for the page: put the to-dos of one chat in a new order.',
    args: key.extend({ ids: z.array(text(40)) }).strict().describe('the to-dos of one chat, in the order that the user dragged them to'),
    handler: ({ ids, ...chat }, w) => changeTodos(w, chat, (list) => [
      ...ids.map((id) => list.find((todo) => todo.id === id)).filter((todo) => todo !== undefined),
      ...list.filter((todo) => !ids.includes(todo.id)),
    ]),
  }),
  action({
    name: 'remove', kind: 'mutation', description: 'Close one to-do so that it leaves the list and is deleted after a day; agents call it only when the user asks, and reopen undoes it.',
    args: oneTodo.describe('the to-do to close. It hides under "closed" for 24 hours, and then the widget deletes it'),
    handler: ({ id, ...chat }, w) => changeTodos(w, chat, (list) => list.map((todo) => (todo.id === id ? { ...todo, closedAt: Date.now() } : todo))),
  }),
  action({
    name: 'reopen', kind: 'mutation', description: 'Only for the page: put a closed to-do back on the list; open is the one that opens the chat.',
    args: oneTodo.describe('the closed to-do to put back on the list'),
    handler: ({ id, ...chat }, w) => changeTodos(w, chat, (list) => list.map((todo) => (todo.id === id ? { ...todo, closedAt: undefined } : todo))),
  }),
] as const
