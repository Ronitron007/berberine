import { isDeepStrictEqual } from 'node:util'
import { Document, isAlias, isMap, isScalar, parseDocument, type Node, type Pair } from 'yaml'
import type { TextEdit } from './safe-edit.ts'

export const SERVERS = 'mcp_servers'

export const parseYaml = (text: string): Document => parseDocument(text, { version: '1.1' })

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

function isMergeKey(key: unknown): boolean {
  if (!isScalar(key)) return false
  const value: unknown = key.value
  return value === '<<' || (typeof value === 'symbol' && value.description === '<<')
}

export function serversPair(doc: Document, file: string): { ok: true, pair: Pair<Node, Node | null> | undefined } | { ok: false, message: string } {
  if (doc.errors.length > 0) return { ok: false, message: `${file} is not valid YAML, so it was not changed` }
  if (doc.contents === null) return { ok: true, pair: undefined }
  if (!isMap(doc.contents)) return { ok: false, message: `${file} is not a YAML map, so it was not changed` }
  const pair = doc.contents.items.find((item) => isScalar(item.key) && item.key.value === SERVERS) as Pair<Node, Node | null> | undefined
  const value = pair?.value ?? null
  if (value === null || (isScalar(value) && value.value === null)) return { ok: true, pair }
  if (isAlias(value) || !isMap(value) || value.items.some((item) => isMergeKey(item.key))) {
    return { ok: false, message: `${SERVERS} in ${file} is not a plain YAML map, so it was not changed` }
  }
  return { ok: true, pair }
}

export function entryIn(doc: Document, name: string): Record<string, unknown> | undefined {
  const config: unknown = doc.toJS()
  const servers: unknown = isObject(config) ? config[SERVERS] : undefined
  const entry: unknown = isObject(servers) ? servers[name] : undefined
  return isObject(entry) ? entry : undefined
}

const lineStart = (text: string, offset: number): number => text.lastIndexOf('\n', offset - 1) + 1

function lineEnd(text: string, offset: number): number {
  if (offset > 0 && text[offset - 1] === '\n') return offset
  const index = text.indexOf('\n', offset)
  return index === -1 ? text.length : index + 1
}

function lines(value: Record<string, unknown>, column: number, step: number, eol: string): string {
  const body = new Document(value, { version: '1.1' }).toString({ indent: step, lineWidth: 0, flowCollectionPadding: false })
  return body.replace(/\n$/u, '').split('\n').map((line) => `${' '.repeat(column)}${line}${eol}`).join('')
}

const refuse = (message: string): ReturnType<TextEdit> => ({ ok: false, code: 'config-unreadable', message })

function insertAfterLine(text: string, offset: number, block: string, eol: string): string {
  const end = lineEnd(text, offset)
  const gap = end > 0 && text[end - 1] !== '\n' ? eol : ''
  return `${text.slice(0, end)}${gap}${block}${text.slice(end)}`
}

function splice(text: string, pair: Pair<Node, Node | null> | undefined, file: string, name: string, value: Record<string, unknown> | undefined): string | undefined | ReturnType<TextEdit> {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  if (pair === undefined) {
    if (value === undefined) return undefined
    const gap = text === '' || text.endsWith('\n') ? '' : eol
    return `${text}${gap}${lines({ [SERVERS]: { [name]: value } }, 0, 2, eol)}`
  }
  const keyRange = pair.key.range ?? [0, 0, 0]
  const keyColumn = keyRange[0] - lineStart(text, keyRange[0])
  const servers = pair.value
  if (!isMap(servers) || servers.items.length === 0) {
    if (value === undefined) return undefined
    const [from, to] = servers?.range ?? [keyRange[1], keyRange[1]]
    const edited = `${text.slice(0, from)}${text.slice(to)}`
    return insertAfterLine(edited, from, lines({ [name]: value }, keyColumn + 2, 2, eol), eol)
  }
  if (servers.flow === true) return refuse(`${SERVERS} in ${file} is a flow map, so it was not changed. Change it by hand.`)
  const first = servers.items[0]?.key as Node | undefined
  const column = (first?.range?.[0] ?? 0) - lineStart(text, first?.range?.[0] ?? 0)
  const step = column > keyColumn ? column - keyColumn : 2
  const own = servers.items.find((item) => isScalar(item.key) && item.key.value === name) as Pair<Node, Node | null> | undefined
  if (own === undefined) {
    if (value === undefined) return undefined
    const last = servers.items[servers.items.length - 1] as Pair<Node, Node | null>
    const end = last.value?.range?.[1] ?? last.key.range?.[1] ?? 0
    return insertAfterLine(text, end, lines({ [name]: value }, column, step, eol), eol)
  }
  const start = lineStart(text, own.key.range?.[0] ?? 0)
  if (text.slice(start, own.key.range?.[0]).trim() !== '') return refuse(`the entry ${name} in ${file} does not start its own line, so it was not changed. Change it by hand.`)
  const end = lineEnd(text, own.value?.range?.[1] ?? own.key.range?.[1] ?? 0)
  if (value !== undefined) return `${text.slice(0, start)}${lines({ [name]: value }, column, step, eol)}${text.slice(end)}`
  const keyLine = lineStart(text, keyRange[0])
  const alone = servers.items.length === 1 && text.slice(keyLine, start).trim() === `${SERVERS}:`
  return `${text.slice(0, alone ? keyLine : start)}${text.slice(end)}`
}

function expected(doc: Document, name: string, value: Record<string, unknown> | undefined): unknown {
  const config: unknown = doc.toJS() ?? {}
  const next: Record<string, unknown> = isObject(config) ? { ...config } : {}
  const servers = Object.entries(isObject(next[SERVERS]) ? next[SERVERS] : {}).filter(([key]) => key !== name)
  next[SERVERS] = Object.fromEntries(value === undefined ? servers : [...servers, [name, value]])
  return next
}

function withoutEmptyTable(config: unknown): unknown {
  if (!isObject(config)) return config ?? {}
  const servers = config[SERVERS]
  if (servers !== null && servers !== undefined && !(isObject(servers) && Object.keys(servers).length === 0)) return config
  const { [SERVERS]: _servers, ...rest } = config
  return rest
}

export function hermesEdit(file: string, name: string, value: Record<string, unknown> | undefined): TextEdit {
  return (text) => {
    if (text === undefined && value === undefined) return { ok: true, next: undefined }
    const base = text ?? ''
    const doc = parseYaml(base)
    const read = serversPair(doc, file)
    if (!read.ok) return refuse(read.message)
    const now = entryIn(doc, name)
    if (value !== undefined && isDeepStrictEqual(now, value)) return { ok: true, next: undefined }
    const next = splice(base, read.pair, file, name, value)
    if (typeof next !== 'string') return next ?? { ok: true, next: undefined }
    const after = parseYaml(next)
    if (after.errors.length > 0 || !isDeepStrictEqual(withoutEmptyTable(after.toJS()), withoutEmptyTable(expected(doc, name, value)))) {
      return refuse(`the edit of ${file} would change more than the entry ${name}, so it was not changed. Change it by hand.`)
    }
    return { ok: true, next }
  }
}
