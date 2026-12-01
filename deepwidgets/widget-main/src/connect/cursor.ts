/**
 * Cursor (`connect.writers`): the file `~/.cursor/mcp.json`, key `mcpServers`. `Grok Build.app` is Cursor with a new
 * bundle name and the same data folder `.cursor` (`connect.spikes.results`).
 */
import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function cursorWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'cursor',
    name: 'Cursor',
    afterAdd: 'Cursor can need a restart.',
    bundles: ['Cursor.app', 'Grok Build.app'],
    clis: ['cursor'],
    file: ({ home }) => join(home, '.cursor', 'mcp.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('cursor') }),
  }, env)
}
