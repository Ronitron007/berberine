import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import { ANY_SAVE_PLACE, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function windsurfWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'windsurf',
    name: 'Windsurf',
    afterAdd: 'Quit Windsurf with ⌘Q, then open it again.',
    bundles: ['Windsurf.app', 'Devin.app'],
    clis: [],
    file: ({ home }) => join(home, '.codeium', 'windsurf', 'mcp_config.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('windsurf') }),
    savePlace: ANY_SAVE_PLACE,
  }, env)
}
