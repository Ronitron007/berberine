import { z } from 'zod'
import { action, changeTodos, key, MAX_TODOS, stage, text, type Todo } from './entries'

const MAX_STAGES = 12
const oneTodo = key.extend({ id: text(40) }).strict()

const todoArgs = key.extend({
  add: z.array(text(140)).max(MAX_TODOS).optional().describe('what the user asked this chat to do, in the words of the user, as a goal: one thing each. Never your own plan, findings, or follow-ups'),
  edit: z.array(z.object({ id: text(40), text: text(140) })).optional().describe('rewrite a to-do, when the user changes the ask, or when it is built but not fully checked'),
  stages: z.array(z.object({ id: text(40), stages: z.array(stage).max(MAX_STAGES) }).strict()).optional()
    .describe('the named stages of a to-do, in order, for work that goes through stages. They show as small sub-headers under it. This replaces its whole list, and an empty list takes them away'),
  tick: z.array(text(40)).optional().describe('to-dos whose goal is clearly met. The widget deletes a ticked one after 24 hours'),
}).strict().describe('the things that the user asked one chat for, so that nobody has to scroll back. Add each one when the user asks. The user cannot edit them in the widget, only tick or close them.')

type Change = z.infer<typeof todoArgs>

function changed(list: Todo[], { add = [], edit = [], stages = [], tick = [] }: Change, now: number): Todo[] {
  const old = list.map((todo) => {
    const words = edit.find((one) => one.id === todo.id)
    const steps = stages.find((one) => one.id === todo.id)
    return {
      ...todo,
      ...(words === undefined ? {} : { text: words.text }),
      ...(steps === undefined ? {} : { stages: steps.stages }),
      ...(tick.includes(todo.id) && !todo.done ? { done: true, doneAt: now } : {}),
    }
  })
  return [...old, ...add.map((words, index) => ({ id: (now + index).toString(36), text: words, done: false, at: now }))]
}

export const todoActions = [
  action({
    name: 'todo', kind: 'mutation', args: todoArgs,
    description: 'Add, reword, tick or set the stages of the to-dos of one chat, which hold what the user asked it to do; agents use this, not tick.',
    handler: (args, w) => changeTodos(w, args, (list) => changed(list, args, Date.now())),
  }),
  action({
    name: 'tick', kind: 'mutation', description: 'Only for the page: check or uncheck one to-do; setDone is for a whole chat, and agents tick with todo.',
    args: oneTodo.extend({ done: z.boolean() }).strict(),
    handler: ({ id, done, ...chat }, w) => changeTodos(w, chat, (list) => list.map((todo) => (todo.id === id ? { ...todo, done, doneAt: done ? todo.doneAt ?? Date.now() : undefined } : todo))),
  }),
  action({
    name: 'order', kind: 'mutation', description: 'Only for the page: put the to-dos of one chat in a new order.',
    args: key.extend({ ids: z.array(text(40)).max(MAX_TODOS) }).strict().describe('the to-dos of one chat, in the order that the user dragged them to'),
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
