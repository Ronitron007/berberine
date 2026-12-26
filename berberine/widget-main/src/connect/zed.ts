import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import { ANY_SAVE_PLACE, type ChatAppWriter, type ConnectEnv } from './model.ts'

export function zedWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'zed',
    name: 'Zed',
    afterAdd: 'Zed loads berberine at once. Open the Agent panel to see the tools.',
    noRestart: true,
    bundles: ['Zed.app'],
    clis: ['zed'],
    file: ({ home }) => join(home, '.config', 'zed', 'settings.json'),
    serversKey: 'context_servers',
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('zed'), env: {} }),
    savePlace: ANY_SAVE_PLACE,
  }, env)
}
