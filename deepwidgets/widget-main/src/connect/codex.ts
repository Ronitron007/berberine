/**
 * Codex and ChatGPT desktop (`connect.writers`): the CLI `codex`. Both read `~/.codex/config.toml`, and Codex edits it
 * with the comments kept, so the writer never edits that file. It reads it only for the state.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'smol-toml'
import { commandText, runCli } from './cli.ts'
import { adapterArgs, found } from './common.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './types.ts'

const addArgs = (adapterPath: string): string[] => ['mcp', 'add', ENTRY_NAME, '--', adapterPath, ...adapterArgs('codex')]
const removeArgs = ['mcp', 'remove', ENTRY_NAME]

export function codexWriter(env: ConnectEnv): ChatAppWriter {
  const state = async (): Promise<boolean> => {
    try {
      const servers = parse(await readFile(join(env.home, '.codex', 'config.toml'), 'utf8')).mcp_servers
      return typeof servers === 'object' && !Array.isArray(servers) && ENTRY_NAME in servers
    } catch {
      return false
    }
  }
  return {
    id: 'codex',
    name: 'Codex and ChatGPT desktop',
    afterAdd: 'A new Codex or ChatGPT session sees deepWidgets.',
    detect: () => Promise.resolve(found(env, ['ChatGPT.app', 'Codex.app'], ['codex'])),
    state,
    preview: (adapterPath) => commandText('codex', addArgs(adapterPath)),
    add: async (adapterPath) => {
      if (await state()) {
        const removed = await runCli('codex', removeArgs, env.path, env.run)
        if (!removed.ok) return removed
      }
      return runCli('codex', addArgs(adapterPath), env.path, env.run)
    },
    remove: async () => (await state()) ? runCli('codex', removeArgs, env.path, env.run) : { ok: true },
  }
}
