/**
 * The parts that the writers share (`connect.writers.writers`): find an app bundle, and the writer of a JSON config
 * with a table of servers, such as `mcpServers`.
 * @module
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { findOnPath } from './cli.ts'
import { editConfig, readConfig } from './safe-edit.ts'
import { ENTRY_NAME, type ChatAppId, type ChatAppWriter, type ConnectEnv } from './model.ts'

/** True when an app bundle with one of `bundles` is in a root, or a CLI of `clis` is on the `PATH`. */
export function found(env: ConnectEnv, bundles: readonly string[], clis: readonly string[]): boolean {
  return bundles.some((bundle) => env.appRoots.some((root) => existsSync(join(root, bundle))))
    || clis.some((cli) => findOnPath(cli, env.path) !== undefined)
}

/** `file` with the home folder written as `~`, for a preview. */
export function homeText(env: ConnectEnv, file: string): string {
  return file.startsWith(`${env.home}/`) ? `~${file.slice(env.home.length)}` : file
}

/** The arguments of the adapter for one chat app (`connect.entry`). */
export const adapterArgs = (id: ChatAppId): string[] => ['--app', id]

/** What one JSON writer needs: where its config is, and the shape of its entry. */
export interface JsonWriterSpec {
  id: ChatAppId
  name: string
  afterAdd: string
  bundles: readonly string[]
  clis: readonly string[]
  file: (env: ConnectEnv) => string
  entry: (adapterPath: string) => Record<string, unknown>
  /** The key of the table of servers. Unset means `mcpServers`. Zed uses `context_servers` (`first_run.agents.named`). */
  serversKey?: string
}

/** A writer that edits the key `<serversKey>.berberine` of a JSON config with the safe edit. */
export function jsonWriter(spec: JsonWriterSpec, env: ConnectEnv): ChatAppWriter {
  const file = spec.file(env)
  const entryName = env.entryName ?? ENTRY_NAME
  const serversKey = spec.serversKey ?? 'mcpServers'
  const keys = [serversKey, entryName]
  return {
    id: spec.id,
    name: spec.name,
    afterAdd: spec.afterAdd,
    detect: () => Promise.resolve(found(env, spec.bundles, spec.clis)),
    state: async () => {
      const servers = (await readConfig(file))?.[serversKey]
      return servers !== null && typeof servers === 'object' && entryName in servers
    },
    command: async () => {
      const servers = (await readConfig(file))?.[serversKey]
      const entry: unknown = servers !== null && typeof servers === 'object' ? (servers as Record<string, unknown>)[entryName] : undefined
      const command: unknown = entry !== null && typeof entry === 'object' ? (entry as Record<string, unknown>).command : undefined
      return typeof command === 'string' ? command : undefined
    },
    preview: (adapterPath) => `${homeText(env, file)}: "${serversKey}": { "${entryName}": ${JSON.stringify(spec.entry(adapterPath))} }`,
    add: (adapterPath) => editConfig(file, keys, spec.entry(adapterPath)),
    remove: () => editConfig(file, keys, undefined),
  }
}
