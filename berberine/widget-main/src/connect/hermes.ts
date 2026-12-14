/**
 * Hermes (`first_run.agents.named`): the file `$HERMES_HOME/config.yaml`, else `~/.hermes/config.yaml`, key
 * `mcp_servers`. The writer edits the file with the document API of `yaml`, so each comment, the order, and each other
 * key stay. It does not need the CLI `hermes`: `hermes mcp add` connects to the server before it saves.
 * @module
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { isAlias, isMap, isScalar, parseDocument, type Document } from 'yaml'
import { adapterArgs, found, homeText } from './common.ts'
import { editText, readText, type TextEdit } from './safe-edit.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

/** The key of the table of servers in `config.yaml`. */
const SERVERS = 'mcp_servers'

/** Hermes reads `config.yaml` with PyYAML, which reads YAML 1.1: `enabled: no` is false there. */
export const parseYaml = (text: string): Document => parseDocument(text, { version: '1.1' })

/** The indent of the first indented line, so that the edit keeps the indent of the file. */
const indentOf = (text: string): number => Math.min(8, Math.max(2, /\n( +)\S/u.exec(text)?.[1]?.length ?? 2))

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

/** A merge key `<<`: YAML 1.1 reads it as a symbol, and a plain read as the text `<<`. */
function isMergeKey(key: unknown): boolean {
  if (!isScalar(key)) return false
  const value: unknown = key.value
  return value === '<<' || (typeof value === 'symbol' && value.description === '<<')
}

/** The table of servers of a document, or why the writer must not edit it. Undefined is no table, or an empty key. */
function serversOf(doc: Document, file: string): { ok: true, servers: unknown } | { ok: false, message: string } {
  if (doc.errors.length > 0) return { ok: false, message: `${file} is not valid YAML, so it was not changed` }
  if (doc.contents !== null && !isMap(doc.contents)) return { ok: false, message: `${file} is not a YAML map, so it was not changed` }
  const servers: unknown = doc.get(SERVERS, true)
  if (servers === undefined || (isScalar(servers) && servers.value === null)) return { ok: true, servers: undefined }
  // An alias or a merge key shares its nodes with another key: an edit there would change that key too.
  if (isAlias(servers) || !isMap(servers) || servers.items.some((pair) => isMergeKey(pair.key))) {
    return { ok: false, message: `${SERVERS} in ${file} is not a plain YAML map, so it was not changed` }
  }
  return { ok: true, servers }
}

/** The edit that sets the entry `name` to `value`, or removes it when `value` is undefined. */
function yamlEdit(file: string, name: string, value: Record<string, unknown> | undefined): TextEdit {
  return (text) => {
    if (text === undefined && value === undefined) return { ok: true, next: undefined }
    const doc = parseYaml(text ?? '')
    const read = serversOf(doc, file)
    if (!read.ok) return { ok: false, code: 'config-unreadable', message: read.message }
    const servers = read.servers
    if (value === undefined) {
      if (!isMap(servers) || !servers.has(name)) return { ok: true, next: undefined }
      servers.delete(name)
    } else {
      const now: unknown = isMap(servers) ? (servers.toJSON() as Record<string, unknown>)[name] : undefined
      if (JSON.stringify(now) === JSON.stringify(value)) return { ok: true, next: undefined }
      if (isMap(servers)) servers.set(name, doc.createNode(value))
      // No key: the table goes at the end of the file. A key with no value keeps its place and its comment.
      else if (doc.contents === null) doc.contents = doc.createNode({ [SERVERS]: { [name]: value } })
      else {
        const empty: unknown = doc.get(SERVERS, true)
        const table = doc.createNode({ [name]: value })
        if (isScalar(empty)) Object.assign(table, { comment: empty.comment, commentBefore: empty.commentBefore })
        doc.set(SERVERS, table)
      }
    }
    // PyYAML writes a flow list as `[a, b]`: no padding keeps the lines that the edit does not touch.
    return { ok: true, next: doc.toString({ indent: indentOf(text ?? ''), flowCollectionPadding: false }) }
  }
}

/** The entry `name` in `config.yaml` now, or undefined when there is none or the file can not be read. */
async function entryOf(file: string, name: string): Promise<Record<string, unknown> | undefined> {
  const text = await readText(file).catch(() => undefined) // ignore-error: a file that can not be read shows as no entry, as in readConfig
  if (text === undefined) return undefined
  const doc = parseYaml(text)
  const read = serversOf(doc, file)
  if (!read.ok || !isMap(read.servers)) return undefined
  const entry: unknown = (read.servers.toJSON() as Record<string, unknown>)[name]
  return isObject(entry) ? entry : undefined
}

export function hermesWriter(env: ConnectEnv): ChatAppWriter {
  const folder = env.hermesHome ?? join(env.home, '.hermes')
  const file = join(folder, 'config.yaml')
  const entryName = env.entryName ?? ENTRY_NAME
  const entry = (adapterPath: string): Record<string, unknown> => ({ command: adapterPath, args: adapterArgs('hermes') })
  return {
    id: 'hermes',
    name: 'Hermes',
    afterAdd: 'Hermes loads it in about one minute. Run /reload mcp to load it at once.',
    detect: () => Promise.resolve(existsSync(folder) || found(env, ['Hermes.app'], ['hermes'])),
    // An entry with `enabled: false` counts as no entry, as a Codex entry with `enabled = false` does.
    state: async () => {
      const current = await entryOf(file, entryName)
      return current !== undefined && current.enabled !== false
    },
    command: async () => {
      const command = (await entryOf(file, entryName))?.command
      return typeof command === 'string' ? command : undefined
    },
    preview: (adapterPath) => `${homeText(env, file)}: "${SERVERS}": { "${entryName}": ${JSON.stringify(entry(adapterPath))} }`,
    add: (adapterPath) => editText(file, yamlEdit(file, entryName, entry(adapterPath))),
    remove: () => editText(file, yamlEdit(file, entryName, undefined)),
  }
}
