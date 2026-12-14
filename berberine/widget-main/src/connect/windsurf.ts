/**
 * Windsurf (`first_run.agents.named`): the file `~/.codeium/windsurf/mcp_config.json`, key `mcpServers`. Windsurf is now
 * Devin Desktop, which also imports this file.
 */
import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function windsurfWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'windsurf',
    name: 'Windsurf',
    afterAdd: 'Windsurf can need a restart.',
    bundles: ['Windsurf.app', 'Devin.app'],
    clis: [],
    file: ({ home }) => join(home, '.codeium', 'windsurf', 'mcp_config.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('windsurf') }),
  }, env)
}
