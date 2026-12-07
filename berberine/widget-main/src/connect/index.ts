/**
 * The writers of the Connect step (`connect.writers` of `docs/specs/connect.md`). Each writer adds or removes the entry
 * `berberine` in the config of one chat app. The entry names the fixed path of the adapter (`connect.path`).
 * @module
 */
import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { claudeCodeWriter } from './claude-code.ts'
import { claudeDesktopWriter } from './claude-desktop.ts'
import { runCommand } from './cli.ts'
import { codexWriter } from './codex.ts'
import { cursorWriter } from './cursor.ts'
import { CHAT_APP_IDS, ENTRY_NAME, OLD_ENTRY_NAME, type ChatAppId, type ChatAppWriter, type ConnectEnv } from './model.ts'
import { vscodeWriter } from './vscode.ts'

export { CHAT_APP_IDS, ENTRY_NAME, OLD_ENTRY_NAME, type ChatAppId, type ChatAppWriter, type ConnectEnv, type ConnectErrorCode, type ConnectOutcome, type RunResult } from './model.ts'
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

/** The fixed path of the adapter (`connect.path`): `$DSH_HOME/bin/berberine-mcp`. */
export const adapterPath = (dshHome: string): string => join(dshHome, 'bin', 'berberine-mcp')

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

/** The record of `rename.migration` in `<home>/berberine/`: Electron main writes it when it moved a default home. */
export const RENAME_AGENTS_RECORD = 'rename-agents.json'

/**
 * rename.migration: for each chat app whose config has the old entry and starts it, add the entry {@link ENTRY_NAME}
 * with the fixed path of `dshHome`, then remove the old entry. It runs only while the record `record` exists, and removes
 * the record when each chat app is done. A failure keeps the record, so the next host start tries again.
 * @returns one line for each change and each failure.
 */
export async function migrateConnectEntries(env: ConnectEnv, dshHome: string, record: string): Promise<string[]> {
  if (!existsSync(record)) return []
  const writers = connectWriters({ ...env, entryName: undefined })
  const oldWriters = connectWriters({ ...env, entryName: OLD_ENTRY_NAME })
  const lines: string[] = []
  let failed = false
  for (const id of CHAT_APP_IDS) {
    if (!await oldWriters[id].state()) continue
    const added = await writers[id].add(adapterPath(dshHome))
    const removed = added.ok ? await oldWriters[id].remove() : added
    if (removed.ok) lines.push(`${writers[id].name}: the old entry is now the entry ${ENTRY_NAME}`)
    else {
      failed = true
      lines.push(`${writers[id].name}: the old entry was not moved: ${removed.message}`)
    }
  }
  if (!failed) await rm(record, { force: true })
  return lines
}
