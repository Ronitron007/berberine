import { readFile } from 'node:fs/promises'
import { commandText, findOnPath, runCli } from './cli.ts'
import { adapterArgs, afterAddOf, found, homeText } from './common.ts'
import { ENTRY_NAME, type AfterAdd, type ChatAppId, type ChatAppWriter, type ConnectEnv, type ConnectOutcome } from './model.ts'

type EntryRead =
  | { kind: 'absent' }
  | { kind: 'present', entry: Record<string, unknown> }
  | { kind: 'unreadable' }

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

function entryOf(config: unknown, servers: string, name: string): EntryRead {
  if (!isObject(config)) return { kind: 'unreadable' }
  const table = config[servers]
  if (table === undefined) return { kind: 'absent' }
  if (!isObject(table)) return { kind: 'unreadable' }
  const entry = table[name]
  if (entry === undefined) return { kind: 'absent' }
  return isObject(entry) ? { kind: 'present', entry } : { kind: 'unreadable' }
}

export interface CliWriterSpec extends AfterAdd {
  id: ChatAppId
  name: string
  bundles: readonly string[]
  cli: string
  addArgs: (adapterPath: string) => string[]
  removeArgs: readonly string[]
  file: string
  parse: (text: string) => unknown
  servers: string
  savePlace: () => string
}

async function readEntry(spec: CliWriterSpec, name: string): Promise<EntryRead> {
  let text: string
  try {
    text = await readFile(spec.file, 'utf8')
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'absent' } : { kind: 'unreadable' }
  }
  let config: unknown
  try {
    config = spec.parse(text)
  } catch {
    return { kind: 'unreadable' }
  }
  return entryOf(config, spec.servers, name)
}

export function cliWriter(spec: CliWriterSpec, env: ConnectEnv): ChatAppWriter {
  const loadEntry = (): Promise<EntryRead> => readEntry(spec, env.entryName ?? ENTRY_NAME)
  const removeText = commandText(spec.cli, spec.removeArgs)
  const on = (entry: Record<string, unknown>): boolean => entry.enabled !== false && entry.disabled !== true
  const matches = (entry: Record<string, unknown>, adapterPath: string): boolean =>
    entry.command === adapterPath && JSON.stringify(entry.args) === JSON.stringify(adapterArgs(spec.id)) && on(entry)
  return {
    id: spec.id,
    name: spec.name,
    ...afterAddOf(spec),
    configFile: homeText(env, spec.file),
    programs: { bundles: spec.bundles, clis: [spec.cli] },
    savePlace: spec.savePlace,
    detect: () => Promise.resolve(found(env, spec.bundles, [spec.cli])),
    missing: () => findOnPath(spec.cli, env.path) === undefined ? spec.cli : undefined,
    state: async () => {
      const read = await loadEntry()
      return read.kind === 'present' && on(read.entry)
    },
    command: async () => {
      const read = await loadEntry()
      return read.kind === 'present' && typeof read.entry.command === 'string' ? read.entry.command : undefined
    },
    preview: (adapterPath) => commandText(spec.cli, spec.addArgs(adapterPath)),
    add: async (adapterPath): Promise<ConnectOutcome> => {
      const read = await loadEntry()
      const current = read.kind === 'present' ? read.entry : undefined
      if (current !== undefined && matches(current, adapterPath)) return { ok: true }
      const addText = commandText(spec.cli, spec.addArgs(adapterPath))
      if (findOnPath(spec.cli, env.path) === undefined) {
        const command = current === undefined ? addText : `${removeText} && ${addText}`
        return { ok: false, code: 'cli-not-found', message: `${spec.cli} is not on the PATH, so nothing was changed. Run this command: ${command}`, command }
      }
      if (current !== undefined) {
        const removed = await runCli(spec.cli, spec.removeArgs, env.path, env.run)
        if (!removed.ok) return removed
      }
      const added = await runCli(spec.cli, spec.addArgs(adapterPath), env.path, env.run)
      if (!added.ok && current !== undefined) return { ...added, message: `${added.message}. The old entry was removed before this add.` }
      return added
    },
    remove: async (): Promise<ConnectOutcome> => {
      if (findOnPath(spec.cli, env.path) === undefined && (await loadEntry()).kind === 'absent') return { ok: true }
      const removed = await runCli(spec.cli, spec.removeArgs, env.path, env.run)
      if (removed.ok) return removed
      if (removed.code === 'cli-failed' && (await loadEntry()).kind === 'absent') return { ok: true }
      return removed
    },
  }
}
