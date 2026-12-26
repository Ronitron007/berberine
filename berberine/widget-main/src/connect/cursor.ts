import { join } from 'node:path'
import { adapterArgs, jsonWriter } from './common.ts'
import type { ChatAppWriter, ConnectEnv } from './model.ts'

export function cursorWriter(env: ConnectEnv): ChatAppWriter {
  return jsonWriter({
    id: 'cursor',
    name: 'Cursor',
    afterAdd: 'Quit Cursor with ⌘Q, then open it again.',
    noCall: 'In Cursor, open Customize in the sidebar and check that berberine is on.',
    bundles: ['Cursor.app', 'Grok Build.app'],
    clis: ['cursor'],
    file: ({ home }) => join(home, '.cursor', 'mcp.json'),
    entry: (adapterPath) => ({ command: adapterPath, args: adapterArgs('cursor') }),
    savePlace: 'Give me the lines, and I paste them into Customize, Rules.',
  }, env)
}
