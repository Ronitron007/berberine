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
export { isOpen, runningPrograms } from './programs.ts'
export { backupPath } from './safe-edit.ts'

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

export const adapterPath = (dshHome: string): string => join(dshHome, 'bin', 'berberine-mcp')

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

export const RENAME_AGENTS_RECORD = 'rename-agents.json'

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
