import { execFile } from 'node:child_process'
import { z } from 'zod'
import { action, APP, brief, isSame, key, later, linkOf, note, openTodos, OTHER_CHAT, settle } from './entries'

const MAX_OTHER_CHATS = 80

function openLink(link: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('/usr/bin/open', [link], { timeout: 10_000 }, (error) => {
      if (error === null) resolve()
      else reject(new Error('Could not open the chat.'))
    })
  })
}

export const chatActions = [
  action({
    name: 'get', kind: 'query', description: 'Read every chat with its summary, next step and to-dos.',
    handler: (_args, w) => ({ ...w.state, entries: w.state.entries.map((entry) => ({ ...entry, opens: linkOf(entry) !== undefined })) }),
  }),
  action({
    name: 'brief', kind: 'query', shared: true, description: 'Give a short summary of the open chats for other widgets like Morning; get gives everything.',
    handler: (_args, w) => brief(w.state),
  }),
  action({
    name: 'record', kind: 'mutation', args: note,
    description: 'Save or update a chat with its title, summary and next step, and mark it not done. Call it before todo in each chat that is not a Claude Code session, with a source such as "Claude chat". Only Claude Code sessions of the Claude app come here by themselves.',
    handler: async (args, w): Promise<{ updatedAt: number }> => {
      if (args.source === APP) throw new Error(`Nothing changed. The source "${APP}" is only for Claude Code sessions, and they come here by themselves. ${OTHER_CHAT}`)
      const { updatedAt } = await w.update((state) => {
        const now = later(state)
        const old = state.entries.find((entry) => isSame(entry, args))
        const rest = state.entries.filter((entry) => entry !== old)
        if (rest.filter((entry) => entry.source !== APP).length >= MAX_OTHER_CHATS) {
          const oldestDone = rest.findLastIndex((entry) => entry.done && entry.source !== APP && openTodos(entry).length === 0)
          if (oldestDone < 0) throw new Error(`Sync holds ${String(MAX_OTHER_CHATS)} chats from other places, and that is the limit. Ask the user to put one away that has no open to-dos.`)
          rest.splice(oldestDone, 1)
        }
        return settle([{ ...args, updatedAt: now, done: false, ...(old?.todos ? { todos: old.todos } : {}) }, ...rest], now, state.problem)
      })
      return { updatedAt }
    },
  }),
  action({
    name: 'setDone', kind: 'mutation', description: 'Only for the page: mark a whole chat done or not done; tick is for one to-do.',
    args: key.extend({ done: z.boolean(), updatedAt: z.number().int() }).strict(),
    handler: async (args, w): Promise<{ updatedAt: number }> => {
      const { updatedAt } = await w.update((state) => {
        const match = state.entries.find((entry) => isSame(entry, args))
        if (match === undefined || match.updatedAt !== args.updatedAt) throw new Error('This chat has changed. Check its latest update.')
        return settle(state.entries.map((entry) => (entry === match ? { ...entry, done: args.done } : entry)), later(state), state.problem)
      })
      return { updatedAt }
    },
  }),
  action({
    name: 'open', kind: 'mutation', description: 'Only for the page: open the chat in its app or link on this Mac; reopen is the one that restores a closed to-do.',
    args: key.strict(),
    handler: async (args, w): Promise<{ opened: boolean }> => {
      const entry = w.state.entries.find((one) => isSame(one, args))
      const link = entry === undefined ? undefined : linkOf(entry)
      if (link === undefined) throw new Error('This chat has no link to open.')
      await openLink(link)
      return { opened: true }
    },
  }),
] as const
