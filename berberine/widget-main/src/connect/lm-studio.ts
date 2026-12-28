import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import { ANY_SAVE_PLACE, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function lmStudioWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'lm-studio',
    name: 'LM Studio',
    afterAdd: 'Quit LM Studio with ⌘Q, then open it again.',
    bundles: ['LM Studio.app'],
    clis: [],
    file: ({ home }) => join(home, '.lmstudio', 'mcp.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('lm-studio') }),
    savePlace: ANY_SAVE_PLACE,
  }, env)
}
