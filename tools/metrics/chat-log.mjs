import { readFileSync } from 'node:fs'

const TOOL_PREFIX = 'mcp__berberine__'
const NEWLINE = 0x0a
const SLUG_IN_ANSWER = /"slug":\s*"([a-z0-9][a-z0-9-]{0,62})"/u

const kindOf = (origin) => typeof origin === 'object' && origin !== null ? origin.kind : origin
const partsOf = (content) => Array.isArray(content) ? content.filter((part) => typeof part === 'object' && part !== null) : []

function answerText(content) {
  return typeof content === 'string' ? content : partsOf(content).map(({ text }) => text ?? '').join(' ')
}

function humanAsk(row) {
  if (row.isMeta === true) return undefined
  if (row.type === 'attachment') {
    const { type, commandMode, origin } = row.attachment ?? {}
    return type === 'queued_command' && commandMode === 'prompt' && kindOf(origin) === 'human' ? { startsTurn: false } : undefined
  }
  const isAnswer = partsOf(row.message?.content).some(({ type }) => type === 'tool_result')
  return row.type === 'user' && !isAnswer && kindOf(row.origin) === 'human' ? { startsTurn: true } : undefined
}

function toolUses(row, at) {
  return partsOf(row.message?.content)
    .filter(({ type, name }) => type === 'tool_use' && typeof name === 'string' && name.startsWith(TOOL_PREFIX))
    .map(({ id, name, input }) => ({ id, tool: name.slice(TOOL_PREFIX.length), widget: input?.slug, opens: input?.minimised === false, from: at }))
}

function* linesOf(bytes) {
  for (let start = 0; start < bytes.length;) {
    const newline = bytes.indexOf(NEWLINE, start)
    const end = newline === -1 ? bytes.length : newline
    if (end > start) yield { line: bytes.subarray(start, end), isWhole: newline !== -1 }
    start = end + 1
  }
}

const isWanted = (line) => line.includes(TOOL_PREFIX) || line.includes('"type":"user"') || line.includes('queued_command')

export function readChatLog(bytes) {
  if (!bytes.includes(TOOL_PREFIX)) return null
  const asks = []
  const calls = []
  const open = new Map()
  let unreadable = 0
  for (const { line, isWhole } of linesOf(bytes)) {
    if (!isWanted(line)) continue
    let row
    try {
      row = JSON.parse(line.toString())
    } catch {
      if (isWhole) unreadable += 1
      continue
    }
    const at = Date.parse(row?.timestamp)
    if (Number.isNaN(at)) continue
    const ask = humanAsk(row)
    if (ask !== undefined) asks.push({ at, ...ask })
    if (row.type === 'assistant') for (const use of toolUses(row, at)) open.set(use.id, use)
    if (row.type !== 'user') continue
    for (const { type, tool_use_id: id, is_error: isError, content } of partsOf(row.message?.content)) {
      const use = type === 'tool_result' ? open.get(id) : undefined
      if (use === undefined) continue
      open.delete(id)
      calls.push({ ...use, widget: use.widget ?? SLUG_IN_ANSWER.exec(answerText(content))?.[1], to: at, ok: isError !== true })
    }
  }
  return calls.length === 0 && unreadable === 0 ? null : { asks, calls, unreadable }
}

export const readChatFile = (path) => readChatLog(readFileSync(path))
