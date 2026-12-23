import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'smol-toml'
import { cliWriter, entryOf, type EntryRead } from './cli-writer.ts'
import { adapterArgs } from './common.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function codexWriter(env: ConnectEnv): ChatAppWriter {
  const entryName = env.entryName ?? ENTRY_NAME
  return cliWriter({
    id: 'codex',
    name: 'Codex and ChatGPT desktop',
    afterAdd: 'Start a new chat in ChatGPT, or a new Codex session, to finish connecting.',
    bundles: ['ChatGPT.app', 'Codex.app'],
    cli: 'codex',
    addArgs: (adapterPath) => ['mcp', 'add', entryName, '--', adapterPath, ...adapterArgs('codex')],
    removeArgs: ['mcp', 'remove', entryName],
    entry: async (): Promise<EntryRead> => {
      let text: string
      try {
        text = await readFile(join(env.codexHome ?? join(env.home, '.codex'), 'config.toml'), 'utf8')
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'absent' } : { kind: 'unreadable' }
      }
      let config: unknown
      try {
        config = parse(text)
      } catch {
        return { kind: 'unreadable' }
      }
      return entryOf(config, 'mcp_servers', entryName)
    },
  }, env)
}
