import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'smol-toml'
import { cliWriter } from './cli-writer.ts'
import { adapterArgs, saveInFile } from './common.ts'
import { ENTRY_NAME, type ChatAppWriter, type ConnectEnv } from './model.ts'

function hasText(file: string): boolean {
  try {
    return readFileSync(file, 'utf8').trim() !== ''
  } catch {
    return false
  }
}

export function codexWriter(env: ConnectEnv): ChatAppWriter {
  const entryName = env.entryName ?? ENTRY_NAME
  const folder = env.codexHome ?? join(env.home, '.codex')
  const override = join(folder, 'AGENTS.override.md')
  return cliWriter({
    id: 'codex',
    name: 'Codex and ChatGPT desktop',
    afterAdd: 'Start a new chat in ChatGPT, or a new Codex session, and send a message. It then finds berberine.',
    noRestart: true,
    noCall: 'If it does not see berberine, quit ChatGPT with ⌘Q and open it again.',
    bundles: ['ChatGPT.app', 'Codex.app'],
    cli: 'codex',
    addArgs: (adapterPath) => ['mcp', 'add', entryName, '--', adapterPath, ...adapterArgs('codex')],
    removeArgs: ['mcp', 'remove', entryName],
    file: join(folder, 'config.toml'),
    parse,
    servers: 'mcp_servers',
    savePlace: () => saveInFile(env, hasText(override) ? override : join(folder, 'AGENTS.md')),
  }, env)
}
