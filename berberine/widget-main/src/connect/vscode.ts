import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function vscodeWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'vscode',
    name: 'VS Code with Copilot',
    afterAdd: 'Restart VS Code if berberine does not show in its MCP servers.',
    bundles: ['Visual Studio Code.app'],
    clis: ['code'],
    file: ({ home }) => join(home, '.copilot', 'mcp-config.json'),
    entry: (adapterPath) => ({ type: 'stdio', command: adapterPath, args: adapterArgs('vscode') }),
  }, env)
}
