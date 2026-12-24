import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function geminiCliWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'gemini-cli',
    name: 'Gemini CLI',
    afterAdd: 'Close your Gemini CLI session, then start a new one.',
    bundles: [],
    clis: ['gemini'],
    file: ({ home }) => join(home, '.gemini', 'settings.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('gemini-cli') }),
  }, env)
}
