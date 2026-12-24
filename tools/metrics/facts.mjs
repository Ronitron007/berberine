import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const CALL_SLACK_MS = 1_000
const CHANGE_TOOLS = { widget_install: 'install', widget_reload: 'reload' }

export const inCall = (call, { at, widget }) => call.widget === widget && at >= call.from - CALL_SLACK_MS && at <= call.to + CALL_SLACK_MS

async function linesOf(file) {
  const text = await readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  let unreadable = 0
  const rows = text.split('\n').filter((line) => line !== '').flatMap((line) => {
    try {
      return [JSON.parse(line)]
    } catch {
      unreadable += 1
      return []
    }
  })
  return { rows, unreadable }
}

async function readEvents(folder) {
  const names = await readdir(folder).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = await Promise.all(names.filter((name) => name.endsWith('.jsonl')).sort().map((name) => linesOf(join(folder, name))))
  const facts = files.flatMap(({ rows }) => rows).map(({ time, ...event }) => ({ ...event, at: Date.parse(time) }))
  return { facts, unreadable: files.reduce((sum, file) => sum + file.unreadable, 0) }
}

async function readKitChanges(file) {
  const { rows, unreadable } = await linesOf(file)
  return { facts: rows.map(({ ts, slug, action }) => ({ at: Date.parse(ts), event: 'changed', widget: slug, by: 'agent', how: action, result: 'ok' })), unreadable }
}

function chatChanges(chats) {
  return chats.flatMap(({ calls }) => calls)
    .filter(({ tool, ok, widget }) => tool in CHANGE_TOOLS && ok && widget !== undefined)
    .map(({ tool, to, widget }) => ({ at: to, event: 'changed', widget, by: 'agent', how: CHANGE_TOOLS[tool], result: 'ok' }))
}

const startOf = (facts) => facts.reduce((first, { at }) => Math.min(first, at), Infinity)

function markNew(changes) {
  const known = new Set()
  return [...changes].sort((a, b) => a.at - b.at).map((change) => {
    const isNew = change.how === 'install' && !known.has(change.widget)
    known.add(change.widget)
    return { ...change, isNew }
  })
}

export async function loadFacts({ eventsFolder, kitFile, chats }) {
  const events = await readEvents(eventsFolder)
  const kit = await readKitChanges(kitFile)
  const eventsFrom = startOf(events.facts)
  const kitFrom = Math.min(startOf(kit.facts), eventsFrom)
  const fromChats = chatChanges(chats).filter(({ at }) => at < kitFrom)
  const old = markNew([...fromChats, ...kit.facts.filter(({ at }) => at < eventsFrom)])
  const facts = [...old, ...events.facts].sort((a, b) => a.at - b.at)
  const chatsFrom = startOf(chats.flatMap(({ calls }) => calls.map(({ from }) => ({ at: from }))))
  return { facts, eventsFrom, from: Math.min(startOf(facts), chatsFrom), unreadable: events.unreadable + kit.unreadable }
}
