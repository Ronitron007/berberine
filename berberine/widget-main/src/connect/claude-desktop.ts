import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function claudeDesktopWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'claude-desktop',
    name: 'Claude Desktop',
    afterAdd: 'Quit Claude with ⌘Q, then open it again. Closing the window is not enough.',
    noCall: 'Quit it with ⌘Q, wait until its icon in the Dock has no dot, and open it again.',
    bundles: ['Claude.app'],
    clis: [],
    file: ({ home }) => join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('claude-desktop') }),
    savePlace: 'Save them in your memory, as if I said: remember this.',
  }, env)
}
