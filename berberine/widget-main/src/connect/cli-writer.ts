/**
 * A writer that changes the config of a chat app through its own CLI (`connect.writers.cli`), for a chat app that
 * rewrites its own config. The writer reads the config only to learn the entry that is there now.
 * @module
 */
import { commandText, findOnPath, runCli } from './cli.ts'
import { adapterArgs, found } from './common.ts'
import { ENTRY_NAME, type ChatAppId, type ChatAppWriter, type ConnectEnv, type ConnectOutcome } from './model.ts'

/**
 * The entry `berberine` in a config now. `unreadable` is a config that exists but can not be read or parsed, such
 * as a file that the chat app writes at this moment: it is never taken as a config with no entry.
 */
export type EntryRead =
  | { kind: 'absent' }
  | { kind: 'present', entry: Record<string, unknown> }
  | { kind: 'unreadable' }

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

/** The entry `berberine` under the table `servers` of a parsed config. A shape that is not a table is unreadable. */
export function entryOf(config: unknown, servers: string, name: string = ENTRY_NAME): EntryRead {
  if (!isObject(config)) return { kind: 'unreadable' }
  const table = config[servers]
  if (table === undefined) return { kind: 'absent' }
  if (!isObject(table)) return { kind: 'unreadable' }
  const entry = table[name]
  if (entry === undefined) return { kind: 'absent' }
  return isObject(entry) ? { kind: 'present', entry } : { kind: 'unreadable' }
}

/** What one CLI writer needs. */
export interface CliWriterSpec {
  id: ChatAppId
  name: string
  afterAdd: string
  bundles: readonly string[]
  /** The CLI that changes the config. */
  cli: string
  addArgs: (adapterPath: string) => string[]
  removeArgs: readonly string[]
  /** The entry `berberine` in the config now. */
  entry: () => Promise<EntryRead>
}

export function cliWriter(spec: CliWriterSpec, env: ConnectEnv): ChatAppWriter {
  const removeText = commandText(spec.cli, spec.removeArgs)
  /** True when the chat app starts the entry: Codex turns one off with `enabled = false`. */
  const on = (entry: Record<string, unknown>): boolean => entry.enabled !== false && entry.disabled !== true
  /** True when the entry already starts this adapter for this chat app and is on: an add then changes nothing. */
  const matches = (entry: Record<string, unknown>, adapterPath: string): boolean =>
    entry.command === adapterPath && JSON.stringify(entry.args) === JSON.stringify(adapterArgs(spec.id)) && on(entry)
  return {
    id: spec.id,
    name: spec.name,
    afterAdd: spec.afterAdd,
    detect: () => Promise.resolve(found(env, spec.bundles, [spec.cli])),
    // first_run.connect.prereq: the add runs the CLI, so a missing CLI shows before Connect, not only as `cli-not-found`.
    missing: () => findOnPath(spec.cli, env.path) === undefined ? spec.cli : undefined,
    // An entry that is off shows as not connected, so the page offers Connect, which turns it on.
    state: async () => {
      const read = await spec.entry()
      return read.kind === 'present' && on(read.entry)
    },
    command: async () => {
      const read = await spec.entry()
      return read.kind === 'present' && typeof read.entry.command === 'string' ? read.entry.command : undefined
    },
    preview: (adapterPath) => commandText(spec.cli, spec.addArgs(adapterPath)),
    add: async (adapterPath): Promise<ConnectOutcome> => {
      const read = await spec.entry()
      const current = read.kind === 'present' ? read.entry : undefined
      if (current !== undefined && matches(current, adapterPath)) return { ok: true }
      const addText = commandText(spec.cli, spec.addArgs(adapterPath))
      if (findOnPath(spec.cli, env.path) === undefined) {
        const command = current === undefined ? addText : `${removeText} && ${addText}`
        return { ok: false, code: 'cli-not-found', message: `${spec.cli} is not on the PATH, so nothing was changed. Run this command: ${command}`, command }
      }
      // The CLI refuses a name that exists, so an entry for another path goes first.
      if (current !== undefined) {
        const removed = await runCli(spec.cli, spec.removeArgs, env.path, env.run)
        if (!removed.ok) return removed
      }
      const added = await runCli(spec.cli, spec.addArgs(adapterPath), env.path, env.run)
      if (!added.ok && current !== undefined) return { ...added, message: `${added.message}. The old entry was removed before this add.` }
      return added
    },
    remove: async (): Promise<ConnectOutcome> => {
      // The CLI is the authority: only a config that is read and has no entry skips a CLI that is missing.
      if (findOnPath(spec.cli, env.path) === undefined && (await spec.entry()).kind === 'absent') return { ok: true }
      const removed = await runCli(spec.cli, spec.removeArgs, env.path, env.run)
      if (removed.ok) return removed
      // A CLI that refuses because the entry is not there: the result is what Disconnect asks for. A config that can
      // not be read gives no such proof, so the refusal stays.
      if (removed.code === 'cli-failed' && (await spec.entry()).kind === 'absent') return { ok: true }
      return removed
    },
  }
}
