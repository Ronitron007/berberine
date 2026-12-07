/** The owner of a Chromium user data folder, from its `SingletonLock`. Shared by the dev launcher and Electron main. */
import { readlinkSync } from 'node:fs'
import { join } from 'node:path'

/** True when the process `pid` exists. EPERM is a process of another user, which exists too. */
export function running(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM'
  }
}

/**
 * Chromium links `SingletonLock` to `<host>-<pid>` while a browser process owns the profile on macOS and Linux.
 * @returns the process id of the live owner, or undefined.
 */
export function profileOwner(userData: string): number | undefined {
  let target: string
  try {
    target = readlinkSync(join(userData, 'SingletonLock'))
  } catch (error) {
    // A missing lock or a non-link lock file means no live owner records itself this way.
    if (error instanceof Error && 'code' in error && (error.code === 'ENOENT' || error.code === 'EINVAL')) return undefined
    throw error
  }
  const pid = /-(\d+)$/.exec(target)?.[1]
  return pid !== undefined && running(Number(pid)) ? Number(pid) : undefined
}

/** True when a live browser process owns the profile `userData`. */
export const profileInUse = (userData: string): boolean => profileOwner(userData) !== undefined
