/**
 * Codex and ChatGPT desktop (`connect.writers`): the CLI `codex`. Both read `~/.codex/config.toml`, and Codex edits it
 * with the comments kept, so the writer never edits that file. It reads it only for the entry that is there now.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'smol-toml'
import { cliWriter } from './cli-writer.ts'
import { adapterArgs } from './common.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function codexWriter(env: ConnectEnv): ChatAppWriter {
  return cliWriter({
    id: 'codex',
    name: 'Codex and ChatGPT desktop',
    afterAdd: 'A new Codex or ChatGPT session sees deepWidgets.',
    bundles: ['ChatGPT.app', 'Codex.app'],
    cli: 'codex',
    addArgs: (adapterPath) => ['mcp', 'add', ENTRY_NAME, '--', adapterPath, ...adapterArgs('codex')],
    removeArgs: ['mcp', 'remove', ENTRY_NAME],
    entry: async () => {
      try {
        const servers = parse(await readFile(join(env.home, '.codex', 'config.toml'), 'utf8')).mcp_servers
        const entry = typeof servers === 'object' && !Array.isArray(servers) ? (servers as Record<string, unknown>)[ENTRY_NAME] : undefined
        return entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? entry as Record<string, unknown> : undefined
      } catch {
        return undefined
      }
    },
  }, env)
}
