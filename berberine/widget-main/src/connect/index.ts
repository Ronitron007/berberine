/**
 * The writers of the Connect step (`connect.writers` of `docs/specs/connect.md`). Each writer adds or removes the entry
 * `berberine` in the config of one chat app. The entry names the fixed path of the adapter (`connect.path`).
 * @module
 */
import { existsSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { claudeCodeWriter } from './claude-code.ts'
import { claudeDesktopWriter } from './claude-desktop.ts'
import { runCommand } from './cli.ts'
import { codexWriter } from './codex.ts'
import { cursorWriter } from './cursor.ts'
import { geminiCliWriter } from './gemini-cli.ts'
import { hermesWriter } from './hermes.ts'
import { lmStudioWriter } from './lm-studio.ts'
import { CHAT_APP_IDS, ENTRY_NAME, OLD_ENTRY_NAME, type ChatAppId, type ChatAppWriter, type ConnectEnv } from './model.ts'
import { vscodeWriter } from './vscode.ts'
import { windsurfWriter } from './windsurf.ts'
import { zedWriter } from './zed.ts'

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
    hermesHome: process.env.HERMES_HOME || undefined,
    claudeConfigDir: process.env.CLAUDE_CONFIG_DIR || undefined,
    run: runCommand,
  }
}

/** The fixed path of the adapter (`connect.path`): `$DSH_HOME/bin/berberine-mcp`. */
export const adapterPath = (dshHome: string): string => join(dshHome, 'bin', 'berberine-mcp')

/** One writer for each named agent, in the order of the spec tables (`connect.writers`, `first_run.agents.named`). */
export function connectWriters(env: ConnectEnv): Record<ChatAppId, ChatAppWriter> {
  return {
    'claude-desktop': claudeDesktopWriter(env),
    'claude-code': claudeCodeWriter(env),
    'cursor': cursorWriter(env),
    'vscode': vscodeWriter(env),
    'codex': codexWriter(env),
    'hermes': hermesWriter(env),
    'gemini-cli': geminiCliWriter(env),
    'zed': zedWriter(env),
    'windsurf': windsurfWriter(env),
    'lm-studio': lmStudioWriter(env),
  }
}

/**
 * The record of `rename.migration` in `<home>/berberine/`: Electron main writes it when it moved the old data folder.
 * `adapters` holds each old path of the adapter in that home.
 */
export const RENAME_AGENTS_RECORD = 'rename-agents.json'

/**
 * rename.migration: for each chat app whose config has the old entry, which starts it and names an adapter of the record
 * `record`, add the entry {@link ENTRY_NAME} with the fixed path of `dshHome`, then remove the old entry. An old entry of
 * another home stays. It runs only while the record exists, and removes the record when each chat app is done. A failure
 * keeps the record, so the next host start tries again.
 * @returns one line for each change and each failure.
 */
export async function migrateConnectEntries(env: ConnectEnv, dshHome: string, record: string): Promise<string[]> {
  if (!existsSync(record)) return []
  let adapters: unknown
  try {
    adapters = (JSON.parse(await readFile(record, 'utf8')) as { adapters?: unknown }).adapters
  } catch (error) {
    return [`the record ${record} can not be read: ${error instanceof Error ? error.message : String(error)}`]
  }
  const ours = new Set(Array.isArray(adapters) ? adapters.filter((path): path is string => typeof path === 'string') : [])
  const writers = connectWriters({ ...env, entryName: undefined })
  const oldWriters = connectWriters({ ...env, entryName: OLD_ENTRY_NAME })
  const lines: string[] = []
  let failed = false
  for (const id of CHAT_APP_IDS) {
    if (!await oldWriters[id].state()) continue
    const command = await oldWriters[id].command()
    if (command === undefined || !ours.has(command)) continue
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
