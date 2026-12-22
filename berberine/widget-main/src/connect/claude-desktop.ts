/** Claude Desktop (`connect.writers`): the file `claude_desktop_config.json`, key `mcpServers`. */
import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function claudeDesktopWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'claude-desktop',
    name: 'Claude Desktop',
    afterAdd: 'Quit Claude and reopen it to finish connecting.',
    bundles: ['Claude.app'],
    clis: [],
    file: ({ home }) => join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('claude-desktop') }),
  }, env)
}
