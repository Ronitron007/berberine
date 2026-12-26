import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function vscodeWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'vscode',
    name: 'VS Code with Copilot',
    afterAdd: 'Start a new chat in VS Code and send a message. VS Code then finds berberine.',
    noRestart: true,
    noCall: 'If VS Code asks you to trust berberine, say yes.',
    bundles: ['Visual Studio Code.app'],
    clis: ['code'],
    file: ({ home }) => join(home, '.copilot', 'mcp-config.json'),
    entry: (adapterPath) => ({ type: 'stdio', command: adapterPath, args: adapterArgs('vscode') }),
    savePlace: 'Save them in your memory, for all my projects.',
  }, env)
}
