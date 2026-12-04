/**
 * Remove what a release run leaves on the Mac of the operator (spec `packaged_app.release_build.clean`).
 *
 * Usage: node tools/release-run-cleanup.mjs --after | --preflight --work-folder <path> --temp-folder <path>
 *
 * `--after` runs in the `always()` step of the job. `--preflight` runs before the tag checks and repairs what an
 * earlier run left when it ended abruptly. The job passes `$GITHUB_WORKSPACE` and `$RUNNER_TEMP`. After a runner
 * death, run `--preflight` by hand with the two folders of the runner. The tool never guesses a folder: with a folder
 * missing or empty, it changes nothing and exits with 2.
 * Each part runs also when another part fails. The exit code is 1 when a part fails.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const SECURITY = '/usr/bin/security'
const LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Versions/Current/Frameworks/LaunchServices.framework/Versions/Current/Support/lsregister'
const BUNDLE_ID = 'com.rohanmalik.deepwidgets'
const PS = '/bin/ps'
// The machine lock of CLAUDE.md. The build step writes the owner file next to it and keeps the lock folder empty.
const LOCK_DIR = '/tmp/deepwidgets-smoke.lock'
// `withMacOSSigningKeychain` of apps/desktop/scripts/macos-signing-keychain.mjs makes this keychain.
const SIGNING_DIR_PREFIX = 'dsh-macos-signing-'
const SIGNING_KEYCHAIN_NAME = 'signing.keychain-db'
const SIGNING_KEYCHAIN = /\/dsh-macos-signing-[^/]+\/signing\.keychain-db$/u

/** Run one system command. The tests replace this function. */
export function runCommand(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 120_000 })
  if (result.error) throw new Error(`${command} ${args[0]} did not run: ${result.error.code ?? result.error.message}`)
  return { status: result.status, stdout: result.stdout }
}

function mustRun(ctx, command, args) {
  const result = ctx.run(command, args)
  if (result.status !== 0) throw new Error(`${command} ${args[0]} exited with ${result.status}`)
  return result.stdout
}

/** The login and System keychains live under a Library/Keychains folder and never match. */
export function isSigningKeychain(path) {
  return SIGNING_KEYCHAIN.test(path) && !path.includes('/Library/Keychains/')
}

function parseKeychainList(output) {
  return output.split('\n').map(line => line.trim().replace(/^"|"$/gu, '')).filter(path => path !== '')
}

const OWNER_FIELDS = ['run_id', 'run_attempt', 'pid', 'lock_inode', 'lock_birth']

/** Read the owner file of the build step, or undefined when no owner file exists. */
function readOwner(ctx) {
  let text
  try {
    text = readFileSync(ctx.ownerFile, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return undefined
    throw error
  }
  const fields = Object.fromEntries(text.split('\n').filter(line => line.includes('=')).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
  if (OWNER_FIELDS.some(name => !/^\d+$/u.test(fields[name] ?? '')) || fields.pid === '0') {
    throw new Error(`${ctx.ownerFile} does not have the lines ${OWNER_FIELDS.map(name => `${name}=<number>`).join(', ')}. Check the lock by hand.`)
  }
  return { runId: fields.run_id, runAttempt: fields.run_attempt, pid: fields.pid, inode: fields.lock_inode, birth: fields.lock_birth }
}

/** The identity of the lock folder on the disk, as `stat -f '%i %B'` gives it, or undefined when no lock exists. */
function lockIdentity(ctx) {
  const stat = statSync(ctx.lockDir, { bigint: true, throwIfNoEntry: false })
  return stat && { inode: String(stat.ino), birth: String(stat.birthtimeNs / 1_000_000_000n) }
}

/** An owner file binds to one lock folder. A lock that someone removed and an agent took again is another folder. */
function ownsLock(owner, identity) {
  return owner !== undefined && identity !== undefined && owner.inode === identity.inode && owner.birth === identity.birth
}

function ownedByThisRun(ctx, owner, identity) {
  return ownsLock(owner, identity) && Boolean(ctx.runId) && Boolean(ctx.runAttempt) && owner.runId === ctx.runId && owner.runAttempt === ctx.runAttempt
}

function removeLock(ctx, owner) {
  rmdirSync(ctx.lockDir)
  rmSync(ctx.ownerFile, { force: true })
  ctx.log(`release cleanup: removed the machine lock of run ${owner.runId} attempt ${owner.runAttempt}, process ${owner.pid}`)
}

/** An owner file of another lock folder, or of no lock, is stale. Remove only the owner file. */
function removeStaleOwner(ctx, owner, identity) {
  if (ownsLock(owner, identity)) return false
  rmSync(ctx.ownerFile, { force: true })
  ctx.log(`release cleanup: removed the stale owner file of run ${owner.runId} attempt ${owner.runAttempt}`)
  return true
}

/** Preflight: remove the lock only when its owner file names this lock folder and a process that is not alive. */
function removeDeadLock(ctx) {
  const owner = readOwner(ctx)
  if (owner === undefined) return
  const identity = lockIdentity(ctx)
  if (removeStaleOwner(ctx, owner, identity)) return
  const { status } = ctx.run(PS, ['-p', owner.pid, '-o', 'pid='])
  if (status === 0) return
  if (status !== 1) throw new Error(`${PS} -p exited with ${status}`)
  removeLock(ctx, owner)
}

/** After: remove the lock only when its owner file names this lock folder, this run, and this attempt. */
function releaseOwnLock(ctx) {
  const owner = readOwner(ctx)
  if (owner === undefined) return
  const identity = lockIdentity(ctx)
  if (removeStaleOwner(ctx, owner, identity)) return
  if (ownedByThisRun(ctx, owner, identity)) removeLock(ctx, owner)
}

function removeSigningKeychains(ctx) {
  // A holder of the lock can be in the middle of a signed packaging run, with its keychain in use.
  const identity = lockIdentity(ctx)
  if (identity !== undefined && !ownedByThisRun(ctx, readOwner(ctx), identity)) {
    ctx.log('release cleanup: another process holds the machine lock, so the signing keychains stay until the next cleanup')
    return
  }
  const listed = parseKeychainList(mustRun(ctx, SECURITY, ['list-keychains', '-d', 'user']))
  const kept = listed.filter(path => !isSigningKeychain(path))
  // `delete-keychain` also takes a keychain off the search list, so an empty kept list needs no `-s`.
  if (kept.length < listed.length && kept.length > 0) mustRun(ctx, SECURITY, ['list-keychains', '-d', 'user', '-s', ...kept])
  const onDisk = readdirSync(ctx.tmpDir)
    .filter(name => name.startsWith(SIGNING_DIR_PREFIX))
    .map(name => join(ctx.tmpDir, name, SIGNING_KEYCHAIN_NAME))
  for (const keychain of new Set([...listed.filter(isSigningKeychain), ...onDisk])) {
    if (existsSync(keychain)) mustRun(ctx, SECURITY, ['delete-keychain', keychain])
    rmSync(dirname(keychain), { recursive: true, force: true })
    ctx.log(`release cleanup: removed the signing keychain ${keychain}`)
  }
}

function removeSigningFiles(ctx) {
  rmSync(join(ctx.workspace, 'apps/desktop/.env.macos'), { force: true })
  for (const name of readdirSync(ctx.tempFolder)) {
    if (name === 'developer-id.p12' || /^AuthKey_.*\.p8$/u.test(name)) rmSync(join(ctx.tempFolder, name), { force: true })
  }
}

function findAppBundles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .flatMap(entry => entry.name.endsWith('.app') ? [join(dir, entry.name)] : findAppBundles(join(dir, entry.name)))
}

function removeAppBundles(ctx) {
  for (const app of findAppBundles(join(ctx.workspace, 'apps/desktop/.desktop-build'))) {
    // A failed unregister must not fail the run. The record count below decides.
    try { ctx.run(LSREGISTER, ['-u', app]) } catch {}
    rmSync(app, { recursive: true, force: true })
  }
}

/**
 * Count the LaunchServices records of the bundle ID whose bundle is inside `workspace` and exists on the disk.
 * A record of a bundle that is not on the disk cannot start an app, so it does not count.
 * @param {string} dump Output of `lsregister -dump Bundle`.
 */
export function countLiveRecords(dump, workspace, exists = existsSync) {
  const root = `${resolve(workspace)}/`
  let count = 0
  for (const record of dump.split(/^-{80}$/mu)) {
    const id = /^identifier:\s+(\S+)\s*$/mu.exec(record)?.[1]
    const path = /^path:\s+(.+?)(?: \(0x[0-9a-f]+\))?\s*$/mu.exec(record)?.[1]
    if (id === BUNDLE_ID && path?.startsWith(root) && exists(path)) count++
  }
  return count
}

function checkRecords(ctx) {
  const count = countLiveRecords(mustRun(ctx, LSREGISTER, ['-dump', 'Bundle']), ctx.workspace)
  if (count > 0) throw new Error(`LaunchServices has ${count} record(s) of ${BUNDLE_ID} for a bundle in ${ctx.workspace}. The login item of the operator can start that build.`)
}

const PARTS = {
  after: [
    ['signing keychains', removeSigningKeychains],
    ['signing files', removeSigningFiles],
    ['app bundles', removeAppBundles],
    ['LaunchServices records', checkRecords],
    ['machine lock', releaseOwnLock],
  ],
  preflight: [
    ['machine lock', removeDeadLock],
    ['signing keychains', removeSigningKeychains],
    ['signing files', removeSigningFiles],
    ['app bundles', removeAppBundles],
    ['LaunchServices records', checkRecords],
  ],
}

const USAGE = 'release cleanup: usage: node tools/release-run-cleanup.mjs --after | --preflight --work-folder <path> --temp-folder <path>'

/**
 * Run each part of one mode and return the exit code. A missing mode or folder changes nothing and gives 2.
 * @param {{ mode: 'after' | 'preflight', workFolder: string, tempFolder: string, run?: typeof runCommand, env?: NodeJS.ProcessEnv, tmpDir?: string, lockDir?: string, log?: (line: string) => void }} options
 */
export function cleanup({ mode, workFolder, tempFolder, run = runCommand, env = process.env, tmpDir = tmpdir(), lockDir = LOCK_DIR, log = line => console.log(line) }) {
  if (!Object.hasOwn(PARTS, mode ?? '') || !workFolder?.trim() || !tempFolder?.trim()) {
    log(USAGE)
    return 2
  }
  const ctx = {
    run,
    log,
    tmpDir,
    lockDir,
    ownerFile: `${lockDir}.owner`,
    runId: env.GITHUB_RUN_ID,
    runAttempt: env.GITHUB_RUN_ATTEMPT,
    workspace: resolve(workFolder),
    tempFolder: resolve(tempFolder),
  }
  let failed = false
  for (const [name, part] of PARTS[mode]) {
    try {
      part(ctx)
    } catch (error) {
      failed = true
      log(`release cleanup: ${name} failed: ${error.message}`)
    }
  }
  return failed ? 1 : 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    'after': { type: 'boolean' },
    'preflight': { type: 'boolean' },
    'work-folder': { type: 'string' },
    'temp-folder': { type: 'string' },
  } })
  const mode = Boolean(values.after) === Boolean(values.preflight) ? undefined : values.after ? 'after' : 'preflight'
  process.exitCode = cleanup({ mode, workFolder: values['work-folder'], tempFolder: values['temp-folder'], log: line => (line === USAGE ? console.error : console.log)(line) })
}
