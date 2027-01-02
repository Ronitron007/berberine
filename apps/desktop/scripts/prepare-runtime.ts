/** Prepare Desktop resources and publish their versions after every preparation stage succeeds. */

import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { downloadArtifact } from '@electron/get'
import extractZip from 'extract-zip'
// berberine-trim: packaged_app.omit. The payload has only pnpm and no runtime.json.
// import { readPrimaryRuntime } from '../../../packages/skill/tool-workspace-dependencies/src/index.ts'
import { desktopTargetPlatform, resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'
import { packagingStep } from './packaging-step.mjs'
import { prepareMcpConnector } from './prepare-mcp-connector.ts'
import { preparePrimaryRuntime } from './prepare-primary-runtime.ts'
// berberine-trim: packaged_app.unused.
// import { prepareDesktopCli } from './prepare-cli.ts'
// import { prepareCommandLink } from './prepare-command-link.ts'

const BUILD_PATHS = resolveDesktopTargetBuildPaths()
const RUNTIME_ROOT = BUILD_PATHS.runtime

// berberine-trim: linux-x64 development target; old line:
// type DesktopTarget = ReturnType<typeof desktopTargetPlatform>
type DesktopTarget = { readonly platform: 'darwin' | 'win32'; readonly arch: 'arm64' | 'x64' }

/** Extract the target Electron distribution and return its embedded Node version. */
async function prepareElectron({ platform, arch }: DesktopTarget): Promise<string> {
  const require = createRequire(import.meta.url)
  const { version } = require('electron/package.json') as { version: string }
  const archive = await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'download:electron',
    () => downloadArtifact({ version, platform, arch, artifactName: 'electron', cacheRoot: BUILD_PATHS.downloads }))
  rmSync(BUILD_PATHS.electron, { recursive: true, force: true })
  await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'extract:electron', () => extractZip(archive, { dir: BUILD_PATHS.electron }))
  const executable = join(BUILD_PATHS.electron, platform === 'win32' ? 'electron.exe' : 'Electron.app/Contents/MacOS/Electron')
  return execFileSync(executable, ['-p', 'process.versions.node'], {
    encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  }).trim()
}

// berberine-trim: packaged_app.unused.
// function prepareCli({ platform, arch }: DesktopTarget): void {
function prepareCli(): void {
  cpSync(join(import.meta.dirname, 'node-bin'), join(RUNTIME_ROOT, 'bin'), { recursive: true })
  chmodSync(join(RUNTIME_ROOT, 'bin', 'node'), 0o755)
  // berberine-trim: packaged_app.unused. The app does not install the command `dsh`.
  // const cli = join(RUNTIME_ROOT, 'cli')
  // prepareDesktopCli(cli, platform)
  // if (platform === 'darwin') {
  //   const minimumVersion = execFileSync('/usr/libexec/PlistBuddy', [
  //     '-c', 'Print LSMinimumSystemVersion', join(BUILD_PATHS.electron, 'Electron.app', 'Contents', 'Info.plist'),
  //   ], { encoding: 'utf8' }).trim()
  //   prepareCommandLink(cli, arch, minimumVersion)
  // }
  // cpSync(join(import.meta.dirname, '..', 'lib', 'command-manager-entry.js'), join(cli, 'command-manager.js'))
  // cpSync(join(import.meta.dirname, 'command-path.ps1'), join(cli, 'command-path.ps1'))
}

// berberine-trim: connect.native; added function.
function prepareConnector({ platform, arch }: DesktopTarget): void {
  if (platform !== 'darwin') return
  const minimumVersion = execFileSync('/usr/libexec/PlistBuddy', [
    '-c', 'Print LSMinimumSystemVersion', join(BUILD_PATHS.electron, 'Electron.app', 'Contents', 'Info.plist'),
  ], { encoding: 'utf8' }).trim()
  prepareMcpConnector(join(RUNTIME_ROOT, 'mcp'), arch, minimumVersion)
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { 'defer-primary-runtime-smoke': { type: 'boolean', default: false } } })
  // berberine-trim: linux-x64 development target; old line:
  // const target = desktopTargetPlatform(resolveDesktopBuildTarget())
  const targetName = resolveDesktopBuildTarget()
  if (targetName === 'linux-x64') throw new Error('desktop runtime: linux-x64 is a development target only; it has no packaged runtime')
  const target = desktopTargetPlatform(targetName)
  rmSync(RUNTIME_ROOT, { recursive: true, force: true })
  mkdirSync(RUNTIME_ROOT, { recursive: true })
  const preparePrimary = () => packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'prepare:primary-runtime',
    () => preparePrimaryRuntime({ deferSmoke: values['defer-primary-runtime-smoke'] }))
  let nodeVersion: string
  if (target.platform === 'win32') {
    const [electron, primary] = await Promise.allSettled([prepareElectron(target), preparePrimary()])
    if (electron.status === 'rejected') throw electron.reason
    if (primary.status === 'rejected') throw primary.reason
    nodeVersion = electron.value
  } else {
    nodeVersion = await prepareElectron(target)
    await preparePrimary()
  }
  // berberine-trim: packaged_app.omit. Old lines:
  // const { pnpm } = await readPrimaryRuntime(join(RUNTIME_ROOT, 'primary-runtime'))
  // if (pnpm === undefined) throw new Error('desktop runtime: primary-runtime manifest has no pnpm version')
  const manifest = JSON.parse(readFileSync(join(RUNTIME_ROOT, 'primary-runtime', 'dependencies', 'pnpm', 'package.json'), 'utf8')) as { version?: unknown }
  const pnpm = manifest.version
  if (typeof pnpm !== 'string' || !/^\d+\.\d+\.\d+/u.test(pnpm)) throw new Error('desktop runtime: the prepared pnpm package has no valid version')
  await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'prepare:cli', async () => { prepareCli(); prepareConnector(target) })
  writeFileSync(join(RUNTIME_ROOT, 'versions.json'), `${JSON.stringify({
    schemaVersion: 1,
    node: nodeVersion,
    pnpm,
  }, undefined, 2)}\n`)
}

await main()
