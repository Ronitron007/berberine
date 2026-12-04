import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { cleanup } from './release-run-cleanup.mjs'

const LOGIN = '/Users/example/Library/Keychains/login.keychain-db'
const SYSTEM = '/Library/Keychains/System.keychain'

/** A temporary Mac: a tmp folder, a work folder, and a runner temp folder. */
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'release-run-cleanup-'))
  const machine = { root, tmpDir: join(root, 'tmp'), workspace: join(root, 'work'), runnerTemp: join(root, 'runner-temp'), lockDir: join(root, 'deepwidgets-smoke.lock') }
  for (const dir of [machine.tmpDir, join(machine.workspace, 'apps/desktop'), machine.runnerTemp]) mkdirSync(dir, { recursive: true })
  return machine
}

function signingKeychain(machine, suffix) {
  const dir = join(machine.tmpDir, `dsh-macos-signing-${suffix}`)
  mkdirSync(dir)
  writeFileSync(join(dir, 'signing.keychain-db'), 'fixture')
  return join(dir, 'signing.keychain-db')
}

/** A fake command runner. `answer(command, args)` gives `{ status, stdout }`, else status 0 with no output. */
function fakeRun(answer = () => undefined) {
  const calls = []
  const run = (command, args) => {
    calls.push([command, ...args])
    return answer(command, args) ?? { status: 0, stdout: '' }
  }
  return { calls, run }
}

const LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Versions/Current/Frameworks/LaunchServices.framework/Versions/Current/Support/lsregister'
const SEPARATOR = '-'.repeat(80)

/** One `lsregister -dump Bundle` record, in the layout of macOS. */
const record = (id, path) => `${SEPARATOR}\nbundle id:                  deepWidgets (0x6c5c)\npath:                       ${path} (0x89d8)\nidentifier:                 ${id}\nversion:                    0.3.0\n`

/** Answer the keychain list with the login keychain and the dump with `dump`. */
const macWith = dump => (command, args) => {
  if (command === LSREGISTER && args[0] === '-dump') return { status: 0, stdout: `${dump}${SEPARATOR}\n` }
  if (command === '/usr/bin/security') return keychainList([LOGIN])
}

const keychainList = paths => ({ status: 0, stdout: paths.map(path => `    "${path}"\n`).join('') })

function runCleanup(machine, mode, run, env = {}) {
  const lines = []
  const code = cleanup({ mode, run, env, workFolder: machine.workspace, tempFolder: machine.runnerTemp, tmpDir: machine.tmpDir, lockDir: machine.lockDir, log: line => lines.push(line) })
  return { code, lines }
}

for (const mode of ['after', 'preflight']) {
  test(`${mode}: the search list keeps the login keychain and loses each temporary signing keychain`, () => {
    const machine = fixture()
    const listed = signingKeychain(machine, 'aaaaaa')
    const unlisted = signingKeychain(machine, 'bbbbbb')
    const fake = fakeRun((command, args) => {
      if (command === '/usr/bin/security' && args.length === 3 && args[0] === 'list-keychains') return keychainList([listed, LOGIN, SYSTEM])
    })
    const { code } = runCleanup(machine, mode, fake.run)
    assert.equal(code, 0)
    const security = fake.calls.filter(([command]) => command === '/usr/bin/security').map(([, ...args]) => args)
    assert.deepEqual(security.filter(args => args.includes('-s')), [['list-keychains', '-d', 'user', '-s', LOGIN, SYSTEM]])
    assert.deepEqual(security.filter(args => args[0] === 'delete-keychain').map(args => args[1]).sort(), [listed, unlisted].sort())
    for (const args of security) assert.ok(!(args[0] === 'delete-keychain' && (args[1] === LOGIN || args[1] === SYSTEM)), 'keeps the login and System keychains')
    assert.ok(!existsSync(listed) && !existsSync(unlisted), 'removes each signing keychain folder')
  })
}

test('a search list with no signing keychain is not set again', () => {
  const machine = fixture()
  const fake = fakeRun((command, args) => {
    if (command === '/usr/bin/security' && args.length === 3) return keychainList([LOGIN, SYSTEM])
  })
  assert.equal(runCleanup(machine, 'after', fake.run).code, 0)
  assert.deepEqual(fake.calls.filter(([command]) => command === '/usr/bin/security'), [['/usr/bin/security', 'list-keychains', '-d', 'user']])
})

test('the signing files go, and other runner temp files stay', () => {
  const machine = fixture()
  const env = join(machine.workspace, 'apps/desktop/.env.macos')
  writeFileSync(env, 'CSC_LINK=fixture\n')
  for (const name of ['developer-id.p12', 'AuthKey_KEYID12345.p8', 'package.log']) writeFileSync(join(machine.runnerTemp, name), 'fixture')
  const fake = fakeRun(() => keychainList([LOGIN]))
  assert.equal(runCleanup(machine, 'after', fake.run).code, 0)
  assert.ok(!existsSync(env))
  assert.ok(!existsSync(join(machine.runnerTemp, 'developer-id.p12')))
  assert.ok(!existsSync(join(machine.runnerTemp, 'AuthKey_KEYID12345.p8')))
  assert.ok(existsSync(join(machine.runnerTemp, 'package.log')))
})

test('when one part throws, the other parts still run and the exit code is not 0', () => {
  const machine = fixture()
  const env = join(machine.workspace, 'apps/desktop/.env.macos')
  writeFileSync(env, 'CSC_LINK=fixture\n')
  const fake = fakeRun(command => {
    if (command === '/usr/bin/security') throw new Error('security is missing')
  })
  const { code, lines } = runCleanup(machine, 'after', fake.run)
  assert.notEqual(code, 0)
  assert.ok(lines.some(line => /signing keychains failed: security is missing/u.test(line)), lines.join('\n'))
  assert.ok(!existsSync(env), 'runs the signing files part after the keychain part throws')
})

test('a record of a bundle that is not on the disk does not fail', () => {
  const machine = fixture()
  const fake = fakeRun(macWith(record('com.rohanmalik.deepwidgets', join(machine.workspace, 'apps/desktop/.desktop-build/gone/deepWidgets.app'))))
  const { code, lines } = runCleanup(machine, 'after', fake.run)
  assert.equal(code, 0, lines.join('\n'))
})

test('a record of a bundle that exists in the work folder fails', () => {
  const machine = fixture()
  const app = join(machine.workspace, 'elsewhere/deepWidgets.app')
  mkdirSync(app, { recursive: true })
  const fake = fakeRun(macWith(record('com.rohanmalik.deepwidgets.dev.abc', app) + record('com.rohanmalik.deepwidgets', app)))
  for (const mode of ['after', 'preflight']) {
    const { code, lines } = runCleanup(machine, mode, fake.run)
    assert.equal(code, 1)
    assert.ok(lines.some(line => /has 1 record\(s\) of com\.rohanmalik\.deepwidgets/u.test(line)), lines.join('\n'))
  }
})

test('a record of a bundle outside the work folder does not count', () => {
  const machine = fixture()
  const app = join(machine.root, 'outside/deepWidgets.app')
  mkdirSync(app, { recursive: true })
  const fake = fakeRun(macWith(record('com.rohanmalik.deepwidgets', app)))
  assert.equal(runCleanup(machine, 'after', fake.run).code, 0)
})

test('each app bundle of the build folder is unregistered and removed, and a failed unregister does not fail', () => {
  const machine = fixture()
  const apps = ['mac-arm64/deepWidgets.app', 'mac-arm64/notarization-1/zip/deepWidgets.app'].map(path => join(machine.workspace, 'apps/desktop/.desktop-build', path))
  for (const app of apps) mkdirSync(join(app, 'Contents'), { recursive: true })
  const answer = macWith('')
  const fake = fakeRun((command, args) => command === LSREGISTER && args[0] === '-u' ? { status: 1, stdout: '' } : answer(command, args))
  assert.equal(runCleanup(machine, 'after', fake.run).code, 0)
  assert.deepEqual(fake.calls.filter(([command, flag]) => command === LSREGISTER && flag === '-u').map(call => call[2]).sort(), [...apps].sort())
  for (const app of apps) assert.ok(!existsSync(app), `removes ${app}`)
})

/** Take the lock as the build step does. `owner` gives run_id, run_attempt, and pid, or is undefined for an agent lock. */
function takeLock(machine, owner) {
  mkdirSync(machine.lockDir)
  if (owner !== undefined) writeOwner(machine, owner)
}

/** Write the owner file with the identity of the lock folder on the disk, as `stat -f '%i %B'` gives it. */
function writeOwner(machine, { run = '41', attempt = '1', pid = '4242' }) {
  const stat = statSync(machine.lockDir, { bigint: true })
  writeFileSync(`${machine.lockDir}.owner`, `run_id=${run}\nrun_attempt=${attempt}\npid=${pid}\nlock_inode=${stat.ino}\nlock_birth=${stat.birthtimeNs / 1_000_000_000n}\n`)
}

/** A Mac where `ps -p` finds only the processes in `alive`. */
const macWithProcesses = (alive, dump = '') => {
  const answer = macWith(dump)
  return (command, args) => command === '/bin/ps' ? { status: alive.includes(args[1]) ? 0 : 1, stdout: '' } : answer(command, args)
}

const THIS_RUN = { GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '1' }

const lockStays = machine => existsSync(machine.lockDir)
const ownerStays = machine => existsSync(`${machine.lockDir}.owner`)

test('preflight keeps a lock with a live owner', () => {
  const machine = fixture()
  takeLock(machine, { run: '41' })
  assert.equal(runCleanup(machine, 'preflight', fakeRun(macWithProcesses(['4242'])).run, THIS_RUN).code, 0)
  assert.ok(lockStays(machine) && ownerStays(machine))
})

test('preflight keeps a lock with no owner file, because another agent holds it', () => {
  const machine = fixture()
  takeLock(machine)
  const fake = fakeRun(macWithProcesses([]))
  assert.equal(runCleanup(machine, 'preflight', fake.run, THIS_RUN).code, 0)
  assert.ok(lockStays(machine))
  assert.ok(!fake.calls.some(([command]) => command === '/bin/ps'), 'checks no process when no owner file exists')
})

test('preflight removes a lock with a dead owner, and then its owner file', () => {
  const machine = fixture()
  takeLock(machine, { run: '41' })
  const { code, lines } = runCleanup(machine, 'preflight', fakeRun(macWithProcesses([])).run, THIS_RUN)
  assert.equal(code, 0, lines.join('\n'))
  assert.ok(!lockStays(machine) && !ownerStays(machine))
})

test('a lock held by another process keeps the signing keychains', () => {
  const machine = fixture()
  const keychain = signingKeychain(machine, 'cccccc')
  takeLock(machine)
  const fake = fakeRun(macWithProcesses([]))
  assert.equal(runCleanup(machine, 'preflight', fake.run).code, 0)
  assert.ok(existsSync(keychain))
  assert.ok(!fake.calls.some(([command]) => command === '/usr/bin/security'))
})

test('after removes only a lock that this run owns', () => {
  const cases = [
    { name: 'this run', owner: { run: '42' }, env: THIS_RUN, removed: true },
    { name: 'another run', owner: { run: '41' }, env: THIS_RUN, removed: false },
    { name: 'a second attempt of this run', owner: { run: '42', attempt: '1' }, env: { GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '2' }, removed: false },
    { name: 'an agent', owner: undefined, env: THIS_RUN, removed: false },
    { name: 'no run id', owner: { run: '42' }, env: {}, removed: false },
  ]
  for (const { name, owner, env, removed } of cases) {
    const machine = fixture()
    takeLock(machine, owner)
    const { code, lines } = runCleanup(machine, 'after', fakeRun(macWithProcesses([])).run, env)
    assert.equal(code, 0, `${name}: ${lines.join('\n')}`)
    assert.equal(!lockStays(machine), removed, name)
    if (removed) assert.ok(!ownerStays(machine), `${name}: removes the owner file`)
  }
})

test('after with this run as owner removes the signing keychains before the lock', () => {
  const machine = fixture()
  const keychain = signingKeychain(machine, 'dddddd')
  takeLock(machine, { run: '42' })
  assert.equal(runCleanup(machine, 'after', fakeRun(macWithProcesses(['4242'])).run, THIS_RUN).code, 0)
  assert.ok(!existsSync(keychain) && !lockStays(machine))
})

test('a malformed owner file keeps the lock and fails', () => {
  const machine = fixture()
  takeLock(machine)
  writeFileSync(`${machine.lockDir}.owner`, 'pid=\n')
  const { code } = runCleanup(machine, 'preflight', fakeRun(macWithProcesses([])).run)
  assert.equal(code, 1)
  assert.ok(lockStays(machine))
})

for (const mode of ['after', 'preflight']) {
  test(`${mode}: an owner file of an older lock keeps a newer lock and goes`, () => {
    const machine = fixture()
    takeLock(machine, { run: '42', pid: '4242' })
    rmdirSync(machine.lockDir)
    mkdirSync(machine.lockDir)
    const { code, lines } = runCleanup(machine, mode, fakeRun(macWithProcesses([])).run, THIS_RUN)
    assert.equal(code, 0, lines.join('\n'))
    assert.ok(lockStays(machine), 'keeps the newer lock of an agent')
    assert.ok(!ownerStays(machine), 'removes the stale owner file')
  })

  test(`${mode}: an owner file with no lock goes`, () => {
    const machine = fixture()
    takeLock(machine, { run: '42' })
    rmdirSync(machine.lockDir)
    assert.equal(runCleanup(machine, mode, fakeRun(macWithProcesses([])).run, THIS_RUN).code, 0)
    assert.ok(!ownerStays(machine), 'removes the owner file')
  })
}

/** Put a signing file, a key file, and an app bundle in each place that the tool cleans. */
function seedRunFiles(machine, workspace = machine.workspace, temp = machine.runnerTemp) {
  const files = [join(workspace, 'apps/desktop/.env.macos'), join(temp, 'developer-id.p12'), join(temp, 'AuthKey_KEYID12345.p8')]
  mkdirSync(join(workspace, 'apps/desktop'), { recursive: true })
  mkdirSync(temp, { recursive: true })
  for (const file of files) writeFileSync(file, 'fixture')
  const app = join(workspace, 'apps/desktop/.desktop-build/mac-arm64/deepWidgets.app')
  mkdirSync(app, { recursive: true })
  return [...files, app]
}

for (const missing of ['workFolder', 'tempFolder']) {
  for (const value of [undefined, '', '  ']) {
    test(`a ${missing} of ${JSON.stringify(value)} changes nothing and gives a usage error`, () => {
      const machine = fixture()
      const paths = seedRunFiles(machine)
      const keychain = signingKeychain(machine, 'eeeeee')
      takeLock(machine, { run: '42', pid: '4242' })
      const fake = fakeRun(macWithProcesses([]))
      const lines = []
      const options = { mode: 'preflight', run: fake.run, env: THIS_RUN, workFolder: machine.workspace, tempFolder: machine.runnerTemp, tmpDir: machine.tmpDir, lockDir: machine.lockDir, log: line => lines.push(line) }
      options[missing] = value
      assert.equal(cleanup(options), 2)
      assert.match(lines.join('\n'), /usage: .*--work-folder <path> --temp-folder <path>/u)
      assert.deepEqual(fake.calls, [], 'runs no command')
      for (const path of [...paths, keychain, machine.lockDir, `${machine.lockDir}.owner`]) assert.ok(existsSync(path), `keeps ${path}`)
    })
  }
}

test('a run for one work folder does not touch another clone', () => {
  const machine = fixture()
  const own = seedRunFiles(machine)
  const otherClone = seedRunFiles(machine, join(machine.root, 'other-clone'), join(machine.root, 'other-clone-temp'))
  const fake = fakeRun(macWithProcesses([]))
  assert.equal(runCleanup(machine, 'preflight', fake.run).code, 0)
  for (const path of own) assert.ok(!existsSync(path), `removes ${path}`)
  for (const path of otherClone) assert.ok(existsSync(path), `keeps ${path}`)
  assert.ok(!fake.calls.some(call => call.some(arg => String(arg).includes('other-clone'))), 'runs no command on the other clone')
})
