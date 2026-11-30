/**
 * VS Code with Copilot (`connect.writers`): the file `~/.copilot/mcp-config.json` of the Copilot harness, key
 * `mcpServers`. The spike `connect.spikes.vscode` has not checked this file on a live app yet.
 */
import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './types.ts'

export function vscodeWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'vscode',
    name: 'VS Code with Copilot',
    afterAdd: 'Restart VS Code if deepWidgets does not show in its MCP servers.',
    bundles: ['Visual Studio Code.app'],
    clis: ['code'],
    file: ({ home }) => join(home, '.copilot', 'mcp-config.json'),
    entry: (adapterPath) => ({ type: 'stdio', command: adapterPath, args: adapterArgs('vscode') }),
  }, env)
}
