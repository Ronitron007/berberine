import { execFileSync } from 'node:child_process'
import { readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'

const START_TOLERANCE_MS = 3_000

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function startMs(pid: number): number | undefined {
  try {
    const out = execFileSync('ps', ['-o', 'etime=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] })
    const match = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/u.exec(out)
    if (match === null) return undefined
    const [, days = '0', hours = '0', minutes = '0', seconds = '0'] = match
    return Date.now() - (((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000
  } catch {
    return undefined
  }
}

export function mcpPortFilePath(environment: NodeJS.ProcessEnv): string {
  return join(resolveDshHome(undefined, environment), 'berberine', 'mcp.json')
}

export function mcpPortFileOwnerAlive(pid: number, started: unknown): boolean {
  if (!alive(pid)) return false
  if (typeof started !== 'number') return true
  const actual = startMs(pid)
  return actual === undefined || Math.abs(actual - started) <= START_TOLERANCE_MS
}

export function removeDeadMcpPortFile(exitedPid: number | undefined, environment: NodeJS.ProcessEnv): void {
  const file = mcpPortFilePath(environment)
  try {
    let current: { pid?: unknown; started?: unknown } | null
    try {
      current = JSON.parse(readFileSync(file, 'utf8')) as { pid?: unknown; started?: unknown } | null
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      current = null
    }
    const pid = current?.pid
    const owner = typeof pid === 'number' && Number.isSafeInteger(pid) && pid > 0 ? pid : undefined
    if (owner !== undefined && owner !== exitedPid && mcpPortFileOwnerAlive(owner, current?.started)) return
    unlinkSync(file)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    console.warn(`berberine: the MCP port file ${file} was not removed`, error)
  }
}
