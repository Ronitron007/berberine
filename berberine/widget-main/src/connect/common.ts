import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { findOnPath } from './cli.ts'
import { editConfig, readConfig } from './safe-edit.ts'
import { ENTRY_NAME, type AfterAdd, type ChatAppId, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function found(env: ConnectEnv, bundles: readonly string[], clis: readonly string[]): boolean {
  return bundles.some((bundle) => env.appRoots.some((root) => existsSync(join(root, bundle))))
    || clis.some((cli) => findOnPath(cli, env.path) !== undefined)
}

export function homeText(env: ConnectEnv, file: string): string {
  return file.startsWith(`${env.home}/`) ? `~${file.slice(env.home.length)}` : file
}

export const saveInFile = (env: ConnectEnv, file: string): string =>
  `Save them in ${homeText(env, file)}, in one part with the heading berberine. If that part is there already, replace it.`

export const adapterArgs = (id: ChatAppId): string[] => ['--app', id]

export const afterAddOf = ({ afterAdd, noRestart, noCall }: AfterAdd): AfterAdd => ({ afterAdd, ...(noRestart === undefined ? {} : { noRestart }), ...(noCall === undefined ? {} : { noCall }) })

export interface JsonWriterSpec extends AfterAdd {
  id: ChatAppId
  name: string
  bundles: readonly string[]
  clis: readonly string[]
  file: (env: ConnectEnv) => string
  entry: (adapterPath: string) => Record<string, unknown>
  savePlace: string
  serversKey?: string
}

export function jsonWriter(spec: JsonWriterSpec, env: ConnectEnv): ChatAppWriter {
  const file = spec.file(env)
  const entryName = env.entryName ?? ENTRY_NAME
  const serversKey = spec.serversKey ?? 'mcpServers'
  const keys = [serversKey, entryName]
  return {
    id: spec.id,
    name: spec.name,
    ...afterAddOf(spec),
    configFile: homeText(env, file),
    programs: { bundles: spec.bundles, clis: spec.clis },
    savePlace: () => spec.savePlace,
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
    preview: (adapterPath) => `"${serversKey}": { "${entryName}": ${JSON.stringify(spec.entry(adapterPath))} }`,
    add: (adapterPath) => editConfig(file, keys, spec.entry(adapterPath)),
    remove: () => editConfig(file, keys, undefined),
  }
}
