import { execFileSync } from 'node:child_process'
import { profileOwner, running } from './profile-lock.ts'

const OLD_APP = /(?:^|\/)deepWidgets(?:\.app\/|$)/i // name-check: old-name

export const OLD_APP_NAME = 'deepWidgets' // name-check: old-name

export const OLD_APP_TEXT = {
  message: `${OLD_APP_NAME} is running`, // name-check: old-name
  detail: `berberine is the new name of ${OLD_APP_NAME}. The two apps use the same MCP port, and berberine moves the data of ${OLD_APP_NAME} when it starts. Quit ${OLD_APP_NAME} to go on. Then remove ${OLD_APP_NAME} from Login Items.`, // name-check: old-name
  quitOld: `Quit ${OLD_APP_NAME}`, // name-check: old-name
  quitNew: 'Quit berberine',
  stuck: `${OLD_APP_NAME} did not quit. Quit it, then start berberine again.`, // name-check: old-name
} as const

function commandOf(pid: number): string {
  try {
    return execFileSync('ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 }).trim()
  } catch {
    return ''
  }
}

export function oldAppPid(userData: string, command: (pid: number) => string = commandOf): number | undefined {
  const pid = profileOwner(userData)
  return pid !== undefined && pid !== process.pid && OLD_APP.test(command(pid)) ? pid : undefined
}

export type OldAppOutcome = 'clear' | 'exit' | 'stuck'

export interface OldAppDeps {
  ask: () => Promise<boolean>
  command?: (pid: number) => string
  waitMs?: number
}

export async function settleOldApp(userData: string, deps: OldAppDeps): Promise<OldAppOutcome> {
  const pid = oldAppPid(userData, deps.command)
  if (pid === undefined) return 'clear'
  if (!await deps.ask()) return 'exit'
  try {
    process.kill(pid, 'SIGTERM')
  } catch {
    // The old app ended before the signal.
  }
  const end = Date.now() + (deps.waitMs ?? 10_000)
  while (Date.now() < end) {
    if (!running(pid)) return 'clear'
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return running(pid) ? 'stuck' : 'clear'
}
