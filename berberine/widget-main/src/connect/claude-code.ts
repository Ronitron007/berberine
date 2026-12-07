/**
 * Claude Code (`connect.writers`): the CLI `claude`, user scope. Claude Code rewrites `~/.claude.json` often, so the
 * writer never edits that file. It reads it only for the entry that is there now. `CLAUDE_CONFIG_DIR` moves the file, as
 * it does for Claude Code.
 */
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
      // The file is plain JSON, and it can be large: JSON.parse is several times faster than a parser with comments.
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
