/** Verify the identity inside a macOS disk image and optionally compare it with trusted publication history. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rmdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { gt } from 'semver'
import { parseDeepwidgetsRelease } from '../apps/desktop/scripts/deepwidgets-release.mjs'
import { validateDesktopBuildVersion } from '../apps/desktop/scripts/desktop-build-version.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const desktopRequire = createRequire(new URL('../apps/desktop/package.json', import.meta.url))
const sha = /^[a-f0-9]{40}$/u

function git(args, cwd = root) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

function releaseAt(commit, cwd) {
  if (!sha.test(commit)) throw new Error('expected a full source commit SHA')
  return parseDeepwidgetsRelease(git(['show', `${commit}:deepwidgets/release.json`], cwd), commit)
}

function requireTag(version, commit, cwd) {
  const tag = `refs/tags/deepwidgets-v${version}`
  if (git(['rev-parse', '--verify', `${tag}^{commit}`], cwd) !== commit) {
    throw new Error(`${tag} points to a different commit`)
  }
}

/** Check one stable candidate against the retained arm64 DMG receipts, including idempotent reruns. */
export function verifyPublication(candidate, history, cwd = root) {
  if (!Array.isArray(history)) throw new Error('publication history must be a JSON array of arm64 DMG receipts')
  if (candidate.dirty !== false) throw new Error('release requires an explicitly clean packaged commit')
  const release = releaseAt(candidate.commit, cwd)
  if (release.version !== candidate.version || release.build !== candidate.build) throw new Error('candidate disagrees with its release commit')
  requireTag(candidate.version, candidate.commit, cwd)
  let existing = false
  for (const entry of history) {
    if (!entry || !sha.test(entry.commit) || !/^[a-f0-9]{64}$/u.test(entry.sha256)) throw new Error('invalid publication receipt')
    const prior = releaseAt(entry.commit, cwd)
    if (prior.version !== entry.version || prior.build !== entry.build) throw new Error('publication receipt disagrees with its commit')
    requireTag(prior.version, entry.commit, cwd)
    if (entry.version === candidate.version) {
      if (existing || entry.commit !== candidate.commit || entry.sha256 !== candidate.sha256) throw new Error('conflicting published artifact')
      existing = true
    }
  }
  if (!existing && history.some(prior => !gt(candidate.version, prior.version) || candidate.build <= prior.build)) {
    throw new Error('both release version and build must advance')
  }
}

async function inspectApp(mount, release, commit) {
  const contents = join(mount, 'deepWidgets.app', 'Contents')
  const plist = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', join(contents, 'Info.plist')], { encoding: 'utf8' }))
  const { readAsar } = desktopRequire('app-builder-lib/out/asar/asar.js')
  const archive = await readAsar(join(contents, 'Resources', 'app.asar'))
  const readJson = async path => JSON.parse((await archive.readFile(path)).toString('utf8'))
  const app = await readJson('package.json')
  const runtime = await readJson('dsh/desktop-runtime.json')
  const runtimeVersion = JSON.parse(git(['show', `${commit}:apps/desktop/package.json`])).version
  if (plist.CFBundleIdentifier !== 'com.rohanmalik.deepwidgets' || plist.CFBundleShortVersionString !== release.version ||
      plist.CFBundleVersion !== String(release.build) || app.deepwidgetsBuild !== release.build ||
      app.dshBuildCommit !== commit || typeof app.dshBuildDirty !== 'boolean') throw new Error('packaged app identity mismatch')
  if (typeof app.version !== 'string' || validateDesktopBuildVersion(app.version, release.version) !== app.version) throw new Error('unexpected packaged version')
  if (runtime.platform !== 'darwin' || runtime.arch !== 'arm64' || app.deepwidgetsRuntimeVersion !== runtimeVersion ||
      runtime.release.version !== runtimeVersion) throw new Error('packaged runtime identity mismatch')
  for (const name of ['@deepseek-ai/dsh', '@deepseek-ai/dsh-desktop-host']) {
    const pkg = await readJson(`dsh/node_modules/${name}/package.json`)
    if (pkg.name !== name || pkg.version !== runtimeVersion) throw new Error(`runtime package mismatch: ${name}`)
  }
  return { version: app.version, build: release.build, runtimeVersion, commit, dirty: app.dshBuildDirty }
}

async function main() {
  const { values } = parseArgs({ options: { dmg: { type: 'string' }, commit: { type: 'string' }, release: { type: 'boolean' }, history: { type: 'string' } } })
  if (!values.dmg || !values.commit || Boolean(values.history) !== Boolean(values.release)) {
    throw new Error('usage: --dmg FILE --commit FULL_SHA [--release --history PUBLISHED_ARM64_DMG_RECEIPTS.json]')
  }
  const release = releaseAt(values.commit, root)
  const dmg = resolve(values.dmg)
  const mount = await mkdtemp(join(tmpdir(), 'deepwidgets-version-'))
  let attached = false
  let identity
  try {
    execFileSync('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg])
    attached = true
    identity = await inspectApp(mount, release, values.commit)
    if (values.release) {
      execFileSync('/usr/sbin/spctl', ['--assess', '--type', 'execute', join(mount, 'deepWidgets.app')])
    }
  } finally {
    if (attached) execFileSync('/usr/bin/hdiutil', ['detach', mount])
    await rmdir(mount).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
  }
  const base = `deepwidgets-${identity.version}-mac-arm64`
  const allowed = values.release ? ['.dmg'] : ['.dmg', '-unsigned.dmg', '-unnotarized.dmg']
  if (!allowed.some(suffix => basename(dmg) === base + suffix)) throw new Error('DMG filename does not match installed version and target')
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(dmg)) hash.update(chunk)
  const receipt = { ...identity, sha256: hash.digest('hex') }
  if (values.release) {
    if (git(['status', '--porcelain']) || git(['rev-parse', 'HEAD']) !== values.commit) throw new Error('release requires a clean checkout at the expected commit')
    verifyPublication(receipt, JSON.parse(await readFile(values.history, 'utf8')))
  }
  console.log(JSON.stringify(receipt))
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
