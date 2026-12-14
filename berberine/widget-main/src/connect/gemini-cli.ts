/** Gemini CLI (`first_run.agents.named`): the file `~/.gemini/settings.json`, key `mcpServers`. */
import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function geminiCliWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'gemini-cli',
    name: 'Gemini CLI',
    afterAdd: 'A new Gemini CLI session sees berberine.',
    bundles: [],
    clis: ['gemini'],
    file: ({ home }) => join(home, '.gemini', 'settings.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('gemini-cli') }),
  }, env)
}
