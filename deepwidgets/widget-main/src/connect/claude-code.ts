/**
 * Claude Code (`connect.writers`): the CLI `claude`, user scope. Claude Code rewrites `~/.claude.json` often, so the
 * writer never edits that file. It reads it only for the state.
 */
import { join } from 'node:path'
import { commandText, runCli } from './cli.ts'
import { adapterArgs, found } from './common.ts'
import { readConfig } from './safe-edit.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './types.ts'

const addArgs = (adapterPath: string): string[] => ['mcp', 'add', '--scope', 'user', ENTRY_NAME, '--', adapterPath, ...adapterArgs('claude-code')]
const removeArgs = ['mcp', 'remove', '--scope', 'user', ENTRY_NAME]

export function claudeCodeWriter(env: ConnectEnv): ChatAppWriter {
  const state = async (): Promise<boolean> => {
    const servers = (await readConfig(join(env.home, '.claude.json')))?.mcpServers
    return servers !== null && typeof servers === 'object' && ENTRY_NAME in servers
  }
  return {
    id: 'claude-code',
    name: 'Claude Code',
    afterAdd: 'A new Claude Code session sees deepWidgets.',
    detect: () => Promise.resolve(found(env, [], ['claude'])),
    state,
    preview: (adapterPath) => commandText('claude', addArgs(adapterPath)),
    add: async (adapterPath) => {
      // `claude mcp add` refuses a name that exists, so an add over an old entry removes it first.
      if (await state()) {
        const removed = await runCli('claude', removeArgs, env.path, env.run)
        if (!removed.ok) return removed
      }
      return runCli('claude', addArgs(adapterPath), env.path, env.run)
    },
    remove: async () => (await state()) ? runCli('claude', removeArgs, env.path, env.run) : { ok: true },
  }
}
