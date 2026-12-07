/**
 * berberine: a running app of the old name (`rename.migration` in `docs/specs/rename.md`).
 *
 * The app before the rename owns the shared user data folder `<appData>/@deepseek-ai/dsh-desktop`, its data home, and
 * the MCP port 47615. While it runs, a migration moves the home from under it, and berberine can not bind the port. Thus
 * Electron main checks at each start, before the migration: when the old app runs, the operator chooses to quit it or
 * to quit berberine. berberine goes on only when the old app has ended.
 * @module berberine-old-app
 */
import { execFileSync } from 'node:child_process'
import { profileOwner, running } from './profile-lock.ts'

/** The executable of the app before the rename, in its bundle or alone. */
const OLD_APP = /(?:^|\/)deepWidgets(?:\.app\/|$)/i // name-check: old-name

/** The name of the app before the rename, for the dialog. */
export const OLD_APP_NAME = 'deepWidgets' // name-check: old-name

/** The text of the dialogs. */
export const OLD_APP_TEXT = {
  message: `${OLD_APP_NAME} is running`, // name-check: old-name
  detail: `berberine is the new name of ${OLD_APP_NAME}. The two apps use the same MCP port, and berberine moves the data of ${OLD_APP_NAME} when it starts. Quit ${OLD_APP_NAME} to go on. Then remove ${OLD_APP_NAME} from Login Items.`, // name-check: old-name
  quitOld: `Quit ${OLD_APP_NAME}`, // name-check: old-name
  quitNew: 'Quit berberine',
  stuck: `${OLD_APP_NAME} did not quit. Quit it, then start berberine again.`, // name-check: old-name
} as const

/** The command of the process `pid`, or an empty text when `ps` can not tell. */
function commandOf(pid: number): string {
  try {
    return execFileSync('ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 }).trim()
  } catch {
    return ''
  }
}

/**
 * The process id of the app before the rename when it owns the shared user data folder `userData`. The owner of that
 * folder can also be DeepSeek Harness, which is not the old app.
 */
export function oldAppPid(userData: string, command: (pid: number) => string = commandOf): number | undefined {
  const pid = profileOwner(userData)
  return pid !== undefined && pid !== process.pid && OLD_APP.test(command(pid)) ? pid : undefined
}

/** What Electron main does after the check: go on, or exit with no change. `stuck`: the old app did not quit. */
export type OldAppOutcome = 'clear' | 'exit' | 'stuck'

/** The parts of the check that a test replaces. */
export interface OldAppDeps {
  /** Ask the operator. True: quit the old app. */
  ask: () => Promise<boolean>
  command?: (pid: number) => string
  /** The time that the old app gets to quit. */
  waitMs?: number
}

/**
 * Check for the app before the rename. With no old app, it gives `clear`. Else it asks the operator, and on yes sends
 * SIGTERM to the old app and waits for its end.
 */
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
