import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cliWriter, entryOf, type EntryRead } from './cli-writer.ts'
import { adapterArgs } from './common.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function claudeCodeWriter(env: ConnectEnv): ChatAppWriter {
  const entryName = env.entryName ?? ENTRY_NAME
  return cliWriter({
    id: 'claude-code',
    name: 'Claude Code',
    afterAdd: 'A new Claude Code session sees berberine.',
    bundles: [],
    cli: 'claude',
    addArgs: (adapterPath) => ['mcp', 'add', '--scope', 'user', entryName, '--', adapterPath, ...adapterArgs('claude-code')],
    removeArgs: ['mcp', 'remove', '--scope', 'user', entryName],
    entry: async (): Promise<EntryRead> => {
      let text: string
      try {
        text = await readFile(join(env.claudeConfigDir ?? env.home, '.claude.json'), 'utf8')
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'absent' } : { kind: 'unreadable' }
      }
      let config: unknown
      try {
        config = JSON.parse(text)
      } catch {
        return { kind: 'unreadable' }
      }
      return entryOf(config, 'mcpServers', entryName)
    },
  }, env)
}
