import { join } from 'node:path'
import { cliWriter } from './cli-writer.ts'
import { adapterArgs, saveInFile } from './common.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function claudeCodeWriter(env: ConnectEnv): ChatAppWriter {
  const entryName = env.entryName ?? ENTRY_NAME
  return cliWriter({
    id: 'claude-code',
    name: 'Claude Code',
    afterAdd: 'Close your Claude Code session, then start a new one.',
    noCall: 'In the new session, type /mcp and check that berberine is on.',
    bundles: [],
    cli: 'claude',
    addArgs: (adapterPath) => ['mcp', 'add', '--scope', 'user', entryName, '--', adapterPath, ...adapterArgs('claude-code')],
    removeArgs: ['mcp', 'remove', '--scope', 'user', entryName],
    file: join(env.claudeConfigDir ?? env.home, '.claude.json'),
    parse: (text): unknown => JSON.parse(text),
    servers: 'mcpServers',
    savePlace: () => saveInFile(env, join(env.claudeConfigDir ?? join(env.home, '.claude'), 'CLAUDE.md')),
  }, env)
}
