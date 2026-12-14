/**
 * Hermes (`first_run.agents.named`): the file `$HERMES_HOME/config.yaml`, else `~/.hermes/config.yaml`, key
 * `mcp_servers`. The writer changes only the lines of its entry (`hermes-yaml.ts`), so each other line stays byte for
 * byte. It does not need the CLI `hermes`: `hermes mcp add` connects to the server before it saves.
 * @module
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { adapterArgs, found, homeText } from './common.ts'
import { entryIn, hermesEdit, parseYaml, SERVERS, serversPair } from './hermes-yaml.ts'
import { editText, readText } from './safe-edit.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

export { parseYaml } from './hermes-yaml.ts'

/** The entry `name` in `config.yaml` now, or undefined when there is none or the file can not be read. */
async function entryOf(file: string, name: string): Promise<Record<string, unknown> | undefined> {
  const text = await readText(file).catch(() => undefined) // ignore-error: a file that can not be read shows as no entry, as in readConfig
  if (text === undefined) return undefined
  const doc = parseYaml(text)
  return serversPair(doc, file).ok ? entryIn(doc, name) : undefined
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
    add: (adapterPath) => editText(file, hermesEdit(file, entryName, entry(adapterPath))),
    remove: () => editText(file, hermesEdit(file, entryName, undefined)),
  }
}
