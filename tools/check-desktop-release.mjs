import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rmdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import yaml from 'js-yaml'
import { parseBerberineRelease } from '../apps/desktop/scripts/berberine-release.mjs'
import { validateDesktopBuildVersion } from '../apps/desktop/scripts/desktop-build-version.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const desktopRequire = createRequire(new URL('../apps/desktop/package.json', import.meta.url))
const sha = /^[a-f0-9]{40}$/u

function git(args, cwd = root) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

function releaseAt(commit, cwd) {
  if (!sha.test(commit)) throw new Error('expected a full source commit SHA')
  return parseBerberineRelease(git(['show', `${commit}:berberine/release.json`], cwd), commit)
}

function requireTag(version, commit, cwd) {
  const tag = `refs/tags/berberine-v${version}`
  if (git(['rev-parse', '--verify', `${tag}^{commit}`], cwd) !== commit) {
    throw new Error(`${tag} points to a different commit`)
  }
}

export function verifyStableCandidate(candidate, cwd = root) {
  if (candidate.dirty !== false) throw new Error('release requires an explicitly clean packaged commit')
  const release = releaseAt(candidate.commit, cwd)
  if (release.version !== candidate.version || release.build !== candidate.build) throw new Error('candidate disagrees with its release commit')
  requireTag(candidate.version, candidate.commit, cwd)
}

async function fingerprintFile(filePath) {
  const sha256 = createHash('sha256')
  const sha512 = createHash('sha512')
  let size = 0
  for await (const chunk of createReadStream(filePath)) {
    sha256.update(chunk)
    sha512.update(chunk)
    size += chunk.length
  }
  return { size, sha256: sha256.digest('hex'), sha512: sha512.digest('base64') }
}

export function parseChangelogEntries(raw, label = 'berberine/changelog.json') {
  const parsed = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error(`${label} must be a JSON array`)
  const seen = new Set()
  return parsed.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`${label}[${index}] must be an object`)
    }
    const { version, date, notes } = entry
    if (typeof version !== 'string' || version.trim() === '') throw new Error(`${label}[${index}].version must be a non-empty string`)
    if (seen.has(version)) throw new Error(`${label} has duplicate version ${version}`)
    seen.add(version)
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(date)) throw new Error(`${label}[${index}].date must be YYYY-MM-DD`)
    if (typeof notes !== 'string' || notes.trim() === '') throw new Error(`${label}[${index}].notes must be a non-empty string`)
    return { version: version.trim(), date, notes: notes.trim() }
  })
}

async function inspectApp(mount, release, commit, expectedUpdateUrl) {
  const contents = join(mount, 'berberine.app', 'Contents')
  const plist = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', join(contents, 'Info.plist')], { encoding: 'utf8' }))
  const { readAsar } = desktopRequire('app-builder-lib/out/asar/asar.js')
  const archive = await readAsar(join(contents, 'Resources', 'app.asar'))
  const readJson = async path => JSON.parse((await archive.readFile(path)).toString('utf8'))
  const app = await readJson('package.json')
  const runtime = await readJson('dsh/desktop-runtime.json')
  const runtimeVersion = JSON.parse(git(['show', `${commit}:apps/desktop/package.json`])).version
  if (plist.CFBundleIdentifier !== 'com.rohanmalik.berberine' || plist.CFBundleShortVersionString !== release.version ||
      plist.CFBundleVersion !== String(release.build) || app.berberineBuild !== release.build ||
      app.dshBuildCommit !== commit || typeof app.dshBuildDirty !== 'boolean') throw new Error('packaged app identity mismatch')
  if (typeof app.version !== 'string' || validateDesktopBuildVersion(app.version, release.version) !== app.version) throw new Error('unexpected packaged version')
  if (runtime.platform !== 'darwin' || runtime.arch !== 'arm64' || app.berberineRuntimeVersion !== runtimeVersion ||
      runtime.release.version !== runtimeVersion) throw new Error('packaged runtime identity mismatch')
  for (const name of ['@deepseek-ai/dsh', '@deepseek-ai/dsh-desktop-host']) {
    const pkg = await readJson(`dsh/node_modules/${name}/package.json`)
    if (pkg.name !== name || pkg.version !== runtimeVersion) throw new Error(`runtime package mismatch: ${name}`)
  }
  const updateYmlPath = join(contents, 'Resources', 'app-update.yml')
  let updateFeed
  if (existsSync(updateYmlPath)) {
    const parsed = yaml.load(readFileSync(updateYmlPath, 'utf8'))
    if (!parsed || typeof parsed !== 'object' || parsed.provider !== 'generic' || typeof parsed.url !== 'string' || typeof parsed.channel !== 'string') {
      throw new Error('packaged app-update.yml is invalid')
    }
    updateFeed = { provider: parsed.provider, url: parsed.url, channel: parsed.channel }
  }
  if (expectedUpdateUrl !== undefined) {
    if (!updateFeed) throw new Error(`packaged app is missing Contents/Resources/app-update.yml (expected ${expectedUpdateUrl})`)
    if (updateFeed.url !== expectedUpdateUrl || updateFeed.channel !== 'stable') {
      throw new Error(`packaged app-update.yml points to ${updateFeed.url} (${updateFeed.channel}); expected ${expectedUpdateUrl} (stable)`)
    }
  }
  return {
    version: app.version,
    build: release.build,
    runtimeVersion,
    commit,
    dirty: app.dshBuildDirty,
    ...(updateFeed ? { updateFeed } : {}),
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      dmg: { type: 'string' },
      zip: { type: 'string' },
      blockmap: { type: 'string' },
      commit: { type: 'string' },
      'expect-update-url': { type: 'string' },
      release: { type: 'boolean' },
    },
  })
  if (!values.dmg || !values.commit) {
    throw new Error('usage: --dmg FILE [--zip FILE] [--blockmap FILE] --commit FULL_SHA [--expect-update-url URL] [--release]')
  }
  const release = releaseAt(values.commit, root)
  const dmg = resolve(values.dmg)
  const expectedUpdateUrl = values['expect-update-url'] ?? (values.release ? 'https://dl.berberine.app/updates/' : undefined)
  const mount = await mkdtemp(join(tmpdir(), 'berberine-version-'))
  let attached = false
  let identity
  try {
    execFileSync('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg])
    attached = true
    identity = await inspectApp(mount, release, values.commit, expectedUpdateUrl)
    if (values.release) {
      execFileSync('/usr/sbin/spctl', ['--assess', '--type', 'execute', join(mount, 'berberine.app')])
    }
  } finally {
    if (attached) execFileSync('/usr/bin/hdiutil', ['detach', mount])
    await rmdir(mount).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
  }
  const base = `berberine-${identity.version}-mac-arm64`
  const allowed = values.release ? ['.dmg'] : ['.dmg', '-unsigned.dmg', '-unnotarized.dmg']
  if (!allowed.some(suffix => basename(dmg) === base + suffix)) throw new Error('DMG filename does not match installed version and target')
  const dmgDigest = await fingerprintFile(dmg)
  let zipReceipt
  if (values.zip) {
    const zipPath = resolve(values.zip)
    if (basename(zipPath) !== `${base}.zip`) throw new Error('ZIP filename does not match installed version and target')
    const zipDigest = await fingerprintFile(zipPath)
    zipReceipt = { filename: basename(zipPath), ...zipDigest }
  } else if (values.release) {
    throw new Error('release requires --zip FILE for macOS auto-updates')
  }
  let blockmapReceipt
  if (values.blockmap) {
    const blockmapPath = resolve(values.blockmap)
    if (basename(blockmapPath) !== `${base}.zip.blockmap`) throw new Error('blockmap filename does not match installed version and target')
    blockmapReceipt = { filename: basename(blockmapPath), ...await fingerprintFile(blockmapPath) }
  } else if (values.release) {
    throw new Error('release requires --blockmap FILE for macOS auto-updates')
  }
  const receipt = {
    ...identity,
    dmg: basename(dmg),
    size: dmgDigest.size,
    sha256: dmgDigest.sha256,
    sha512: dmgDigest.sha512,
    ...(zipReceipt ? { zip: zipReceipt } : {}),
    ...(blockmapReceipt ? { blockmap: blockmapReceipt } : {}),
  }
  if (values.release) {
    if (git(['status', '--porcelain']) || git(['rev-parse', 'HEAD']) !== values.commit) throw new Error('release requires a clean checkout at the expected commit')
    verifyStableCandidate(receipt)
  }
  console.log(JSON.stringify(receipt))
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
