/** The command runner of tools/smoke-desktop.mjs. tools/smoke-agent-fixes-display.test.mjs checks its time limit. */
import { execFile } from 'node:child_process'

/** The PATH of each command: the folders of macOS first. */
export const commandPath = ['/usr/sbin', '/usr/bin', process.env.PATH ?? ''].filter((entry) => entry !== '').join(':')

/**
 * Run `command`, and give its status and its output. It never rejects.
 * @param limitMs - the time limit. A command that runs longer gets SIGKILL and status 1. 0 is no limit.
 */
export function capture(command, args, limitMs = 0) {
  return new Promise((resolve) => {
    execFile(command, args, { encoding: 'utf8', env: { ...process.env, PATH: commandPath }, timeout: limitMs, killSignal: 'SIGKILL' }, (error, stdout, stderr) => {
      const status = error === null ? 0 : (typeof error.code === 'number' ? error.code : 1)
      resolve({ status, stdout: stdout ?? '', stderr: stderr ?? '' })
    })
  })
}
