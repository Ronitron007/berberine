/**
 * Run `git` and `gh` for the collector (`tracker.collector`): find the program on the `PATH`, as the main widget does,
 * and run it with `execFile`, no shell, and a time limit of 30 s.
 * The search uses async calls, so it never blocks the event loop of the host.
 * @module
 */
import { execFile } from 'node:child_process'
import { access, stat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'

/** The time limit of one command. */
export const COMMAND_TIMEOUT_MS = 30_000

/** The largest output of one command: the PR query gives the body of each PR. */
const MAX_OUTPUT = 16 << 20

/**
 * The first executable file `name` in the folders of `path`, or undefined. A folder that is not absolute is skipped:
 * it depends on the working folder of the host.
 */
export async function findOnPath(name: string, path: string): Promise<string | undefined> {
  for (const folder of path.split(delimiter)) {
    if (!isAbsolute(folder)) continue
    const file = join(folder, name)
    try {
      if (!(await stat(file)).isFile()) continue
      await access(file, constants.X_OK)
      return file
    } catch {
      // Not here, or not executable.
    }
  }
  return undefined
}

/** A command that failed: the reason, for the error of its source. */
export class CommandError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CommandError'
  }
}

/**
 * Run the program `name` with `args` in the folder `cwd`, and give its stdout.
 * @throws {CommandError} when the program is not on the path, exits with a code that is not 0, or passes the time limit.
 */
export async function run(name: string, args: readonly string[], cwd: string, env: Record<string, string | undefined> = process.env): Promise<string> {
  const file = await findOnPath(name, env.PATH ?? '')
  if (file === undefined) throw new CommandError(`${name} is not on the PATH of the host`)
  return await new Promise((resolve, reject) => {
    execFile(file, [...args], { cwd, env, timeout: COMMAND_TIMEOUT_MS, maxBuffer: MAX_OUTPUT, windowsHide: true, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error === null) { resolve(stdout); return }
      const why = error.killed ? `the time limit of ${String(COMMAND_TIMEOUT_MS / 1000)} s stopped it` : `it exited with code ${String(error.code)}`
      const tail = stderr.trim().slice(-300)
      reject(new CommandError(`${name} ${args[0] ?? ''} failed: ${why}${tail === '' ? '' : `: ${tail}`}`))
    })
  })
}

/** An error text of `git` or `gh` that says the network or GitHub can not be reached, such as a DNS failure. */
export function isNetworkError(text: string): boolean {
  return /could not resolve host|error connecting to|check your internet connection|network is unreachable|failed to connect to|connection timed out|operation timed out|temporary failure in name resolution|connection refused|no route to host/i.test(text)
}
