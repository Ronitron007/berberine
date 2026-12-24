import { basename } from 'node:path'
import type { AppPrograms, ConnectEnv } from './model.ts'

export async function runningPrograms(run: ConnectEnv['run']): Promise<readonly string[] | undefined> {
  const { code, output } = await run('/bin/ps', ['-axo', 'comm='])
  return code === 0 ? output.split('\n').map((line) => line.trim()).filter((line) => line !== '') : undefined
}

export function isOpen(running: readonly string[], { bundles, clis }: AppPrograms): boolean | undefined {
  const open = running.some((path) => bundles.some((bundle) => path.includes(`/${bundle}/Contents/MacOS/`)) || clis.includes(basename(path)))
  return open || bundles.length > 0 ? open : undefined
}
