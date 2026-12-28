import { describe, expect, it } from 'vitest'
import type { Chat } from '../widget/seed/handoff/src/chats.ts'
import { chatActions } from '../widget/seed/handoff/src/chat-actions.ts'
import { APP, changeTodos, EMPTY, MAX_BUSY_CHATS, MAX_TODOS, merge, settle, sweepTodos, type Entry, type State, type Todo } from '../widget/seed/handoff/src/entries.ts'
import { todoActions } from '../widget/seed/handoff/src/todo-actions.ts'
import { named, scopeOf } from './widget-scope.ts'

const DAY = 24 * 3_600_000
const chatOf = (chatId: string): Chat => ({ chatId, title: chatId, place: 'shop', summary: 'Done so far.', next: '', waiting: false, finished: false, updatedAt: 5 })
const todoOf = (id: string): Todo => ({ id, text: id, done: false, at: 1 })
const listed = (chatId: string, todos: Todo[]): Entry[] => merge([], [chatOf(chatId)]).map((entry) => ({ ...entry, todos }))
const stateOf = (entries: Entry[]): State => settle(entries, 10)
const said = (call: unknown) => Promise.resolve(call).then(() => '', (error: unknown) => String(error))
const ids = (entries: Entry[]) => entries.map((entry) => entry.chatId)

describe('Sync: a chat of the Claude app that leaves the read', () => {
  it('stays while it has a to-do', () => {
    const [kept] = merge(listed('local_a', [todoOf('one')]), [chatOf('local_b')]).filter((entry) => entry.chatId === 'local_a')
    expect(kept?.todos).toEqual([todoOf('one')])
    expect(ids(merge(listed('local_a', []), []))).toEqual([])
  })

  it('shows one time when it comes back, with its to-dos', () => {
    const away = merge(listed('local_a', [todoOf('one')]), [])
    const back = merge(away, [chatOf('local_a')])
    expect(ids(back)).toEqual(['local_a'])
    expect(back[0]?.todos).toEqual([todoOf('one')])
    expect(back[0]).not.toHaveProperty('gone')
  })

  it('can be put away, and stays put away', async () => {
    const w = scopeOf(stateOf(merge(listed('local_a', [todoOf('one')]), [])))
    await named(chatActions, 'setDone').handler({ source: APP, chatId: 'local_a', done: true, updatedAt: 5 }, w)
    expect(merge(w.state.entries, [])).toMatchObject([{ chatId: 'local_a', done: true, todos: [{ id: 'one' }] }])
  })

  it('leaves a day after its last to-do is closed, and not before', async () => {
    const w = scopeOf(stateOf(merge(listed('local_a', [todoOf('one')]), [])))
    await named(todoActions, 'remove').handler({ source: APP, chatId: 'local_a', id: 'one' }, w)
    expect(ids(merge(w.state.entries, []))).toEqual(['local_a'])
    expect(ids(sweepTodos(w.state, Date.now()).entries)).toEqual(['local_a'])
    expect(ids(sweepTodos(w.state, Date.now() + DAY).entries)).toEqual([])
  })

  it('refuses work in one more chat at the limit, and drops none', async () => {
    const busy = Array.from({ length: MAX_BUSY_CHATS }, (_none, index) => listed(`local_${String(index)}`, [todoOf('one')])).flat()
    const w = scopeOf(stateOf(merge(busy, [chatOf('local_new')])))
    const add = (chatId: string) => changeTodos(w, { source: APP, chatId }, (list) => [...list, todoOf('two')])
    await expect(add('local_new')).rejects.toThrow('hold open to-dos')
    await expect(add('local_0')).resolves.toMatchObject({ todos: [{ id: 'one' }, { id: 'two' }] })
    expect(merge(w.state.entries, []).filter((entry) => entry.todos?.length)).toHaveLength(MAX_BUSY_CHATS)
  })
})

describe('Sync: a chat from another place', () => {
  const record = named(chatActions, 'record')
  const noteOf = (chatId: string) => ({ source: 'Claude chat', chatId, title: chatId, summary: 'Asked.', next: 'Answer.', waiting: true })

  it('is not dropped for a new one while it has an open to-do', async () => {
    const put = (chatId: string, todos: Todo[]): Entry => ({ ...noteOf(chatId), updatedAt: 1, done: true, todos })
    const full = Array.from({ length: 80 }, (_none, index) => put(String(index), [todoOf('one')]))
    await expect(record.handler(noteOf('new'), scopeOf(stateOf(full)))).rejects.toThrow('no open to-dos')
    const w = scopeOf(stateOf([put('empty', []), ...full.slice(1)]))
    await record.handler(noteOf('new'), w)
    expect(ids(w.state.entries)).toEqual(['new', ...ids(full.slice(1))])
  })

  it('that names the Claude app is told the way out, and the way works', async () => {
    const w = scopeOf(EMPTY)
    const todo = named(todoActions, 'todo')
    const ways = [record.description, await said(todo.handler({ source: APP, chatId: 'mine', add: ['one'] }, w)), await said(record.handler({ ...noteOf('mine'), source: APP }, w))]
    for (const way of ways) expect(way).toMatch(/Only Claude Code sessions|only for Claude Code sessions/)
    for (const way of ways) expect(way).toContain('"Claude chat"')
    await record.handler(noteOf('mine'), w)
    expect(await todo.handler({ source: 'Claude chat', chatId: 'mine', add: ['one'] }, w)).toMatchObject({ todos: [{ text: 'one' }] })
  })
})

describe('Sync: work that an agent discovered', () => {
  const todo = named(todoActions, 'todo')
  const chat = { source: APP, chatId: 'local_a' }
  const start = (todos: Todo[] = []) => scopeOf(stateOf(listed('local_a', todos)))

  it('carries its tags apart from its text, and an ask has none', async () => {
    const { todos } = await todo.handler({ ...chat, add: ['ship it', { text: 'fix the labels', tags: ['discovered', 'decide'] }] }, start())
    expect(todos).toMatchObject([{ text: 'ship it' }, { text: 'fix the labels', tags: ['discovered', 'decide'] }])
    expect(todos[0]).not.toHaveProperty('tags')
  })

  it('gets tags, new words, or no tags with edit, one apart from the other', async () => {
    const w = start([todoOf('one')])
    expect(await todo.handler({ ...chat, edit: [{ id: 'one', tags: ['cleanup'] }] }, w)).toMatchObject({ todos: [{ text: 'one', tags: ['cleanup'] }] })
    expect(await todo.handler({ ...chat, edit: [{ id: 'one', text: 'two' }] }, w)).toMatchObject({ todos: [{ text: 'two', tags: ['cleanup'] }] })
    expect(await todo.handler({ ...chat, edit: [{ id: 'one', tags: [] }] }, w)).toMatchObject({ todos: [{ text: 'two', tags: [] }] })
  })

  it('refuses a tag that the page does not know', () => {
    expect(todo.args?.safeParse({ ...chat, add: [{ text: 'one', tags: ['discovered'] }] }).success).toBe(true)
    expect(todo.args?.safeParse({ ...chat, add: [{ text: 'one', tags: ['later'] }] }).success).toBe(false)
  })

  it('refuses the same tag two times', () => {
    expect(todo.args?.safeParse({ ...chat, add: [{ text: 'one', tags: ['discovered', 'discovered'] }] }).success).toBe(false)
  })

  it('counts only open to-dos toward the limit, and only an add can be refused', async () => {
    const many = (count: number, done: boolean) => Array.from({ length: count }, (_none, index) => ({ ...todoOf(`${String(done)}${String(index)}`), done }))
    const full = many(MAX_TODOS, false)
    await expect(todo.handler({ ...chat, add: ['one'] }, start(many(MAX_TODOS, true)))).resolves.toBeDefined()
    await expect(todo.handler({ ...chat, add: ['one'] }, start(full))).rejects.toThrow('open to-dos')
    await expect(todo.handler({ ...chat, tick: ['false0'] }, start(many(MAX_TODOS + 2, false)))).resolves.toBeDefined()
    await expect(named(todoActions, 'tick').handler({ ...chat, id: 'true0', done: false }, start([...full, ...many(1, true)]))).resolves.toBeDefined()
    await expect(named(todoActions, 'reopen').handler({ ...chat, id: 'shut' }, start([...full, { ...todoOf('shut'), closedAt: 1 }]))).resolves.toBeDefined()
  })
})
