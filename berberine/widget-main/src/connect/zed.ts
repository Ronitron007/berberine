/**
 * Zed (`first_run.agents.named`): the file `~/.config/zed/settings.json`, key `context_servers`. The file can have
 * comments, and the safe edit keeps them. The spike `first_run.spikes.zed` has not checked the entry on a live app yet.
 */
import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function zedWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'zed',
    name: 'Zed',
    afterAdd: 'Zed loads it at once. Open the Agent panel to see the tools.',
    bundles: ['Zed.app'],
    clis: ['zed'],
    file: ({ home }) => join(home, '.config', 'zed', 'settings.json'),
    serversKey: 'context_servers',
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('zed'), env: {} }),
  }, env)
}
