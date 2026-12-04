import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { cleanup } from './release-run-cleanup.mjs'

const LOGIN = '/Users/example/Library/Keychains/login.keychain-db'
const SYSTEM = '/Library/Keychains/System.keychain'

/** A temporary Mac: a tmp folder, a work folder, and a runner temp folder. */
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'release-run-cleanup-'))
  const machine = { root, tmpDir: join(root, 'tmp'), workspace: join(root, 'work'), runnerTemp: join(root, 'runner-temp') }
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

const keychainList = paths => ({ status: 0, stdout: paths.map(path => `    "${path}"\n`).join('') })

function runCleanup(machine, mode, run, env = {}) {
  const lines = []
  const code = cleanup({ mode, run, env: { RUNNER_TEMP: machine.runnerTemp, ...env }, workspace: machine.workspace, tmpDir: machine.tmpDir, log: line => lines.push(line) })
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
    for (const args of security) assert.ok(!(args[0] === 'delete-keychain' && (args[1] === LOGIN || args[1] === SYSTEM)), 'deleted a protected keychain')
    assert.ok(!existsSync(listed) && !existsSync(unlisted), 'a signing keychain folder stays')
  })
}

test('a search list with no signing keychain is not set again', () => {
  const machine = fixture()
  const fake = fakeRun((command, args) => {
    if (command === '/usr/bin/security' && args.length === 3) return keychainList([LOGIN, SYSTEM])
  })
  assert.equal(runCleanup(machine, 'after', fake.run).code, 0)
  assert.deepEqual(fake.calls, [['/usr/bin/security', 'list-keychains', '-d', 'user']])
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
  assert.ok(!existsSync(env), 'the signing files part did not run')
})
