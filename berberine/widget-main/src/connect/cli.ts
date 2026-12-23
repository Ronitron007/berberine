import { execFile } from 'node:child_process'
import { accessSync, constants, statSync } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import type { ConnectOutcome, RunResult } from './model.ts'

export const CLI_TIMEOUT_MS = 30_000

export function findOnPath(name: string, path: string): string | undefined {
  for (const folder of path.split(delimiter)) {
    if (!isAbsolute(folder)) continue
    const file = join(folder, name)
    try {
      if (!statSync(file).isFile()) continue
      accessSync(file, constants.X_OK)
      return file
    } catch {
      // Not here, or not executable.
    }
  }
  return undefined
}

export function runCommand(file: string, args: readonly string[]): Promise<RunResult> {
  return new Promise((done) => {
    execFile(file, [...args], { timeout: CLI_TIMEOUT_MS, maxBuffer: 1 << 20, windowsHide: true }, (error, stdout, stderr) => {
      const output = `${stdout}${stderr}`
      if (error === null) { done({ code: 0, output }); return }
      const code = typeof error.code === 'number' ? error.code : null
      done({ code, output, ...(code === null ? { error: error.killed ? 'the time limit stopped it' : error.message } : {}) })
    })
  })
}

export function commandText(name: string, args: readonly string[]): string {
  const quote = (part: string): string => /^[\w@%+=:,./-]+$/u.test(part) ? part : `'${part.replaceAll("'", "'\\''")}'`
  return [name, ...args].map(quote).join(' ')
}

export async function runCli(name: string, args: readonly string[], path: string, run: (file: string, args: readonly string[]) => Promise<RunResult>): Promise<ConnectOutcome> {
  const command = commandText(name, args)
  const file = findOnPath(name, path)
  if (file === undefined) return { ok: false, code: 'cli-not-found', message: `${name} is not on the PATH, so nothing was changed. Run this command: ${command}`, command }
  const result = await run(file, args)
  if (result.code === 0) return { ok: true }
  const tail = result.output.slice(-300).trim()
  const why = result.error ?? `it exited with code ${String(result.code)}`
  return { ok: false, code: 'cli-failed', message: `${command} failed: ${why}${tail === '' ? '' : `: ${tail}`}`, command }
}
