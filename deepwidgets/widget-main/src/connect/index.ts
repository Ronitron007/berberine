/**
 * The writers of the Connect step (`connect.writers` of `docs/specs/connect.md`). Each writer adds or removes the entry
 * `deepwidgets` in the config of one chat app. The entry names the fixed path of the adapter (`connect.path`).
 * @module
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import { claudeCodeWriter } from './claude-code.ts'
import { claudeDesktopWriter } from './claude-desktop.ts'
import { runCommand } from './cli.ts'
import { codexWriter } from './codex.ts'
import { cursorWriter } from './cursor.ts'
import type { ChatAppId, ChatAppWriter, ConnectEnv } from './model.ts'
import { vscodeWriter } from './vscode.ts'

export { CHAT_APP_IDS, ENTRY_NAME, type ChatAppId, type ChatAppWriter, type ConnectEnv, type ConnectErrorCode, type ConnectOutcome, type RunResult } from './model.ts'
export { backupPath } from './safe-edit.ts'

/** The environment of the host: the home folder, `/Applications` and `~/Applications`, and the `PATH` of the host. */
export function hostConnectEnv(): ConnectEnv {
  const home = homedir()
  return {
    home,
    appRoots: ['/Applications', join(home, 'Applications')],
    path: process.env.PATH ?? '',
    codexHome: process.env.CODEX_HOME || undefined,
    claudeConfigDir: process.env.CLAUDE_CONFIG_DIR || undefined,
    run: runCommand,
  }
}

/** The fixed path of the adapter (`connect.path`): `$DSH_HOME/bin/deepwidgets-mcp`. */
export const adapterPath = (dshHome: string): string => join(dshHome, 'bin', 'deepwidgets-mcp')

/** One writer for each chat app of the first set, in the order of the spec table. */
export function connectWriters(env: ConnectEnv): Record<ChatAppId, ChatAppWriter> {
  return {
    'claude-desktop': claudeDesktopWriter(env),
    'claude-code': claudeCodeWriter(env),
    'cursor': cursorWriter(env),
    'vscode': vscodeWriter(env),
    'codex': codexWriter(env),
  }
}
