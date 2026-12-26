/** Desktop resource locations and checks for the package manager that ships outside the application archive. */

import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { prunePnpmForeignNativePackages } from '../../../scripts/primary-runtime/prepare.ts'
import { desktopTargetPlatform, resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'
import { scrubWindowsSigningEnvironment } from './windows-sign.mjs'

// berberine-trim: packaged_app.omit. The payload has only pnpm: no Python and no second Node. Old lines:
// import { preparePrimaryRuntime as preparePayload, smokePrimaryRuntime as smokePayload } from '../../../scripts/primary-runtime/prepare.ts'
// import { parsePrimaryRuntime, workspaceDependencyPaths } from '../../../packages/skill/tool-workspace-dependencies/src/index.ts'
//   const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
//   await preparePayload({ target: resolveDesktopBuildTarget(), output: paths.runtime, cache: paths.downloads, version })
//   const manifest = parsePrimaryRuntime(JSON.parse(readFileSync(join(root, 'runtime.json'), 'utf8')))
//   if (manifest.platform !== process.platform || manifest.arch !== process.arch) return
//   if (Object.keys(manifest.pythonPackages).length === 0) throw new Error('primary runtime: missing Python distribution versions; prepare the payload before running its smoke checks.')
//   const entries = workspaceDependencyPaths(root, manifest)
//   if (entries.node === undefined || entries.pnpm === undefined) throw new Error('primary runtime: the Desktop payload must declare node and pnpm components.')
//   smokePayload(root, scrubWindowsSigningEnvironment(process.env))

/**
 * Prepare the package manager for the selected packaging target.
 * @param options - Signed Windows packaging defers execution until its supervised signing stage.
 * @returns Resolves after preparation and, unless deferred, the execution check.
 */
export async function preparePrimaryRuntime(options: { deferSmoke?: boolean } = {}): Promise<void> {
  const root = join(resolveDesktopTargetBuildPaths().runtime, 'primary-runtime')
  const { platform, arch } = desktopTargetPlatform(resolveDesktopBuildTarget())
  const pnpm = join(root, 'dependencies', 'pnpm')
  rmSync(root, { recursive: true, force: true })
  await cp(dirname(createRequire(import.meta.url).resolve('pnpm')), pnpm, { recursive: true, dereference: true })
  prunePnpmForeignNativePackages(pnpm, platform, arch)
  if (!options.deferSmoke) smokePrimaryRuntime(root)
}

/**
 * Verify the package manager after preparation or platform signing.
 * @param root - Final payload directory, including any platform signatures.
 */
export function smokePrimaryRuntime(root: string): void {
  const pnpm = join(root, 'dependencies', 'pnpm')
  const { version } = JSON.parse(readFileSync(join(pnpm, 'package.json'), 'utf8')) as { version: string }
  const reported = execFileSync(process.execPath, [join(pnpm, 'bin', 'pnpm.mjs'), '--version'], {
    cwd: root, encoding: 'utf8', timeout: 120_000, env: scrubWindowsSigningEnvironment(process.env),
  }).trim()
  if (reported !== version) throw new Error(`primary runtime: pnpm reports ${reported}, but its package is ${version}`)
}

if (import.meta.main) await preparePrimaryRuntime()
