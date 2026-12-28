import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { adapterArgs, found, homeText } from './common.ts'
import { entryIn, hermesEdit, parseYaml, SERVERS, serversPair } from './hermes-yaml.ts'
import { editText, readText } from './safe-edit.ts'
import { ANY_SAVE_PLACE, ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

export { parseYaml } from './hermes-yaml.ts'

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
  const programs = { bundles: ['Hermes Agent.app', 'Hermes.app'], clis: ['hermes'] }
  const entry = (adapterPath: string): Record<string, unknown> => ({ command: adapterPath, args: adapterArgs('hermes') })
  return {
    id: 'hermes',
    name: 'Hermes',
    afterAdd: 'Start a new chat in Hermes and send a message. Hermes then finds berberine.',
    noRestart: true,
    noCall: 'If it does not see berberine, wait one minute and start another chat.',
    configFile: homeText(env, file),
    programs,
    savePlace: () => ANY_SAVE_PLACE,
    detect: () => Promise.resolve(existsSync(folder) || found(env, programs.bundles, programs.clis)),
    state: async () => {
      const current = await entryOf(file, entryName)
      return current !== undefined && current.enabled !== false
    },
    command: async () => {
      const command = (await entryOf(file, entryName))?.command
      return typeof command === 'string' ? command : undefined
    },
    preview: (adapterPath) => `"${SERVERS}": { "${entryName}": ${JSON.stringify(entry(adapterPath))} }`,
    add: (adapterPath) => editText(file, hermesEdit(file, entryName, entry(adapterPath))),
    remove: () => editText(file, hermesEdit(file, entryName, undefined)),
  }
}
