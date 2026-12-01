/**
 * Claude Code (`connect.writers`): the CLI `claude`, user scope. Claude Code rewrites `~/.claude.json` often, so the
 * writer never edits that file. It reads it only for the entry that is there now.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cliWriter } from './cli-writer.ts'
import { adapterArgs } from './common.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function claudeCodeWriter(env: ConnectEnv): ChatAppWriter {
  return cliWriter({
    id: 'claude-code',
    name: 'Claude Code',
    afterAdd: 'A new Claude Code session sees deepWidgets.',
    bundles: [],
    cli: 'claude',
    addArgs: (adapterPath) => ['mcp', 'add', '--scope', 'user', ENTRY_NAME, '--', adapterPath, ...adapterArgs('claude-code')],
    removeArgs: ['mcp', 'remove', '--scope', 'user', ENTRY_NAME],
    entry: async () => {
      try {
        // The file is plain JSON, and it can be large: JSON.parse is several times faster than a parser with comments.
        const config = JSON.parse(await readFile(join(env.home, '.claude.json'), 'utf8')) as { mcpServers?: Record<string, unknown> }
        const entry = config.mcpServers?.[ENTRY_NAME]
        return entry !== null && typeof entry === 'object' ? entry as Record<string, unknown> : undefined
      } catch {
        return undefined
      }
    },
  }, env)
}
