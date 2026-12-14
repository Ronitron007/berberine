/**
 * LM Studio (`first_run.agents.named`): the file `~/.lmstudio/mcp.json`, key `mcpServers`. The spike
 * `first_run.spikes.lm_studio` has not checked this path on macOS yet.
 */
import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function lmStudioWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'lm-studio',
    name: 'LM Studio',
    afterAdd: 'LM Studio can need a restart.',
    bundles: ['LM Studio.app'],
    clis: [],
    file: ({ home }) => join(home, '.lmstudio', 'mcp.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('lm-studio') }),
  }, env)
}
