import { join } from 'node:path'
import { cliWriter } from './cli-writer.ts'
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
    file: join(env.claudeConfigDir ?? env.home, '.claude.json'),
    parse: (text): unknown => JSON.parse(text),
    servers: 'mcpServers',
  }, env)
}
