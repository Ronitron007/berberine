import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signMacOSRuntime } from '../scripts/macos-runtime.ts'
import { withMacOSSigningKeychain } from '../scripts/macos-signing-keychain.mjs'
import { signMacOSRuntimeCode } from '../scripts/verify-macos-signature.mjs'

const { delay, execFileSync, spawn } = vi.hoisted(() => ({ delay: vi.fn(), execFileSync: vi.fn(), spawn: vi.fn() }))
vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(), execFileSync, spawn,
}))
vi.mock('node:timers/promises', async importOriginal => ({
  ...await importOriginal<typeof import('node:timers/promises')>(), setTimeout: delay,
}))

const NO_TIMESTAMP = 'addon.node: replacing existing signature\naddon.node: A timestamp was expected but was not found.\n'
const NO_SERVICE = 'addon.node: The timestamp service is not available.\n'
const NO_ACCESS = 'addon.node: errSecInternalComponent\n'
const identity = { signingIdentity: 'Example (TEAMID1234)', teamId: 'TEAMID1234' }

function codesign(code: number, stderr: string) {
  return () => {
    const child = Object.assign(new EventEmitter(), { stdout: Readable.from([]), stderr: Readable.from([stderr]) })
    child.stderr.once('end', () => { child.emit('close', code, null) })
    return child
  }
}

beforeEach(() => {
  vi.stubEnv('CSC_KEYCHAIN', '/signing.keychain-db')
  vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  delay.mockResolvedValue(undefined)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe('a file of the app, when Apple\'s time server gives no answer', () => {
  const sign = () => signMacOSRuntimeCode('/addon.node', 'com.example.runtime', identity)

  it('is signed again after a longer wait each time', async () => {
    spawn.mockImplementationOnce(codesign(1, NO_TIMESTAMP)).mockImplementationOnce(codesign(1, NO_SERVICE)).mockImplementation(codesign(0, ''))
    await sign()
    expect(delay.mock.calls).toEqual([[5_000], [15_000]])
    expect(spawn).toHaveBeenCalledTimes(3)
    expect(new Set(spawn.mock.calls.map(call => JSON.stringify(call.slice(0, 2)))).size).toBe(1)
  })

  it('fails with the words of codesign after the last try', async () => {
    spawn.mockImplementation(codesign(1, NO_TIMESTAMP))
    await expect(sign()).rejects.toThrow('A timestamp was expected but was not found.')
    expect(spawn).toHaveBeenCalledTimes(5)
  })

  it('fails at once for each other error', async () => {
    spawn.mockImplementation(codesign(1, NO_ACCESS))
    await expect(sign()).rejects.toThrow('errSecInternalComponent')
    expect(spawn).toHaveBeenCalledTimes(1)
    expect(delay).not.toHaveBeenCalled()
  })
})

it('shows the error of each file in the message, because the build log has nothing else', async () => {
  const root = mkdtempSync(join(tmpdir(), 'berberine-signing-'))
  try {
    for (const name of ['a.node', 'b.node']) writeFileSync(join(root, name), Buffer.from('cffaedfe00000000', 'hex'))
    spawn.mockImplementationOnce(codesign(1, NO_ACCESS)).mockImplementationOnce(codesign(1, 'b.node: no identity found\n'))
    const failure = await signMacOSRuntime(root, 'com.example.app', identity, 'arm64').catch(String)
    for (const text of ['native signing failed', 'errSecInternalComponent', 'no identity found']) expect(failure).toContain(text)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

describe('the first test signature of a build', () => {
  const environment = { CSC_LINK: '/signing.p12', CSC_KEY_PASSWORD: 'export-secret', DSH_DESKTOP_MACOS_SIGNING_IDENTITY: 'Example (TEAMID1234)' }

  function apple(failures: { command: string; stderr: string; code?: string }[]) {
    execFileSync.mockImplementation((command: string, args: string[]) => {
      const failure = failures[0]
      if (failure !== undefined && args.includes(failure.command)) {
        failures.shift()
        throw Object.assign(new Error(`Command failed: ${command} ${args.join(' ')}`), failure)
      }
      return '"/login.keychain-db"\n'
    })
  }

  it('is made again when the time server gives no answer', async () => {
    apple([{ command: '--force', stderr: NO_SERVICE }])
    const build = vi.fn(async () => {})
    await withMacOSSigningKeychain(environment, build)
    expect(delay.mock.calls).toEqual([[5_000]])
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('names the reason of codesign, and never the output or the password of another command', async () => {
    const build = vi.fn(async () => {})
    apple([{ command: '--force', stderr: NO_ACCESS }])
    await expect(withMacOSSigningKeychain(environment, build)).rejects.toThrow('errSecInternalComponent')
    apple([{ command: '--force', stderr: '', code: 'ETIMEDOUT' }])
    await expect(withMacOSSigningKeychain(environment, build)).rejects.toThrow('signing access: ETIMEDOUT')
    apple([{ command: 'import', stderr: 'bad password export-secret' }])
    const refused = await withMacOSSigningKeychain(environment, build).catch(String)
    expect(refused).toContain('/usr/bin/security import failed')
    expect(refused).not.toContain('export-secret')
    expect(delay).not.toHaveBeenCalled()
    expect(build).not.toHaveBeenCalled()
  })
})

const fromBuilder = createRequire(createRequire(import.meta.url).resolve('electron-builder'))
const fromDiskImage = createRequire(fromBuilder.resolve('dmg-builder'))

describe.runIf(process.platform === 'darwin')('the disk image', () => {
  const failsFirst = (error: string) => vi.spyOn(fromDiskImage('builder-util') as { exec: (command: string, args: string[]) => Promise<string> }, 'exec')
    .mockRejectedValueOnce(new Error(error)).mockResolvedValue('')

  async function sign(): Promise<void> {
    vi.stubEnv('CSC_IDENTITY_AUTO_DISCOVERY', 'true')
    const { DmgTarget } = fromBuilder('dmg-builder') as { DmgTarget: { prototype: { signDmg: (path: string) => Promise<void> } } }
    const signing = fromDiskImage('app-builder-lib/out/codeSign/macCodeSign') as { findIdentity: () => Promise<{ hash: string }> }
    vi.spyOn(signing, 'findIdentity').mockResolvedValue({ hash: 'HASH' })
    const target = { packager: { platformSpecificBuildOptions: {}, codeSigningInfo: { value: Promise.resolve({ keychainFile: '/signing.keychain-db' }) } } }
    await DmgTarget.prototype.signDmg.call(target, '/berberine.dmg')
  }

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('is signed again when the time server gives no answer', async () => {
    const exec = failsFirst(NO_TIMESTAMP)
    await Promise.all([sign(), vi.runAllTimersAsync()])
    expect(exec.mock.calls).toEqual(Array.from({ length: 2 }, () => ['codesign', ['--sign', 'HASH', '--keychain', '/signing.keychain-db', '/berberine.dmg']]))
  })

  it('fails at once for each other error', async () => {
    const exec = failsFirst(NO_ACCESS)
    await Promise.all([expect(sign()).rejects.toThrow('errSecInternalComponent'), vi.runAllTimersAsync()])
    expect(exec).toHaveBeenCalledTimes(1)
  })
})
