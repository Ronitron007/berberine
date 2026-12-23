import { stripVTControlCharacters } from 'node:util'
import { scrubbedParentEnv } from '@deepseek-ai/dsh-subprocess'
import { execa } from 'execa'
import { REFUSED_CODE } from './folder.ts'

export interface PnpmCommand {
  readonly command: string
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
}

export interface PnpmRun {
  argv: string[]
  exitCode: number | undefined
  output: string
  timedOut: boolean
  spawnError?: string
}

export async function runPnpm(command: PnpmCommand, cwd: string, args: readonly string[], timeoutMs: number, signal: AbortSignal): Promise<PnpmRun> {
  const argv = [...args]
  const result = await execa(command.command, [...command.args, ...argv], {
    cwd,
    env: { ...scrubbedParentEnv(), ...command.env },
    extendEnv: false,
    reject: false,
    stdin: 'ignore',
    all: true,
    timeout: timeoutMs,
    cancelSignal: signal,
    killDescendants: true,
    killSignal: 'SIGKILL',
  })
  const output = stripVTControlCharacters(typeof result.all === 'string' ? result.all : '')
  const run: PnpmRun = { argv, exitCode: result.exitCode, output, timedOut: result.timedOut }
  if (result.exitCode === undefined && !result.timedOut && !result.isCanceled) run.spawnError = result.shortMessage ?? 'pnpm did not start'
  return run
}

export const passed = (run: PnpmRun): boolean => run.exitCode === 0 && !run.timedOut && run.spawnError === undefined

export function pnpmCode(output: string): string | undefined {
  return /\[(ERR_[A-Z0-9_]+)\]/.exec(output)?.[1]
}

export function refusedPackage(output: string): string | undefined {
  return /berberine-kit: the package (\S+) is refused by kit\.refuseBuilds/.exec(output)?.[1]
}

export function immaturePackage(output: string): string | undefined {
  return /(\S+@\S+) was published at/.exec(output)?.[1]
}

export const NOT_FOUND_CODES: ReadonlySet<string> = new Set(['ERR_PNPM_FETCH_404', 'ERR_PNPM_NO_MATCHING_VERSION', 'ERR_PNPM_NO_VERSIONS'])

export const wasRefused = (output: string): boolean => pnpmCode(output) === REFUSED_CODE

export function outputTail(run: PnpmRun, chars = 1_500): string {
  const lines = run.output.split('\n').filter((line) => !/^\s+at /.test(line) && !line.startsWith('Progress:'))
  return lines.join('\n').trim().slice(-chars)
}

export function logBlock(run: PnpmRun): string {
  const end = run.spawnError ?? (run.timedOut ? 'the time limit stopped it' : `exit code ${String(run.exitCode)}`)
  return `$ pnpm ${run.argv.join(' ')}\n${run.output}\n# ${end}\n\n`
}
