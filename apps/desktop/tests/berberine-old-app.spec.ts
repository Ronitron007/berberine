/**
 * rename.migration: Electron main finds a running app of the old name by the `SingletonLock` of the shared user data
 * folder, and quits it only when the operator says yes.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { oldAppPid, settleOldApp } from '../src/berberine-old-app.ts'
import { running } from '../src/profile-lock.ts'

const OLD_BINARY = `/Applications/${['deep', 'Widgets'].join('')}.app/Contents/MacOS/${['deep', 'Widgets'].join('')}`
const folders: string[] = []
const children: number[] = []
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
  for (const pid of children.splice(0)) if (running(pid)) process.kill(pid, 'SIGKILL')
})

/** A shared user data folder whose lock names the process `pid`, as Chromium writes it. */
function sharedFolder(pid: number): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'brne-old-app-')))
  folders.push(folder)
  symlinkSync(`host.local-${String(pid)}`, join(folder, 'SingletonLock'))
  return folder
}

/** A live process in place of the old app. */
function fakeOldApp(): number {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  children.push(child.pid!)
  return child.pid!
}

describe('rename.migration: a running app of the old name', () => {
  it('names the owner of the shared folder only when it is the old app and it runs', () => {
    const pid = fakeOldApp()
    expect(oldAppPid(sharedFolder(pid), () => OLD_BINARY)).toBe(pid)
    expect(oldAppPid(sharedFolder(pid), () => '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness')).toBeUndefined()
    expect(oldAppPid(sharedFolder(2 ** 22 + 12345), () => OLD_BINARY)).toBeUndefined()
    const none = realpathSync(mkdtempSync(join(tmpdir(), 'brne-old-app-')))
    folders.push(none)
    expect(oldAppPid(none, () => OLD_BINARY)).toBeUndefined()
  })

  it('exits with no change when the operator says no, and quits the old app when the operator says yes', async () => {
    const pid = fakeOldApp()
    const folder = sharedFolder(pid)
    let asked = 0
    expect(await settleOldApp(folder, { ask: async () => { asked += 1; return false }, command: () => OLD_BINARY })).toBe('exit')
    expect(running(pid)).toBe(true)
    expect(await settleOldApp(folder, { ask: async () => { asked += 1; return true }, command: () => OLD_BINARY })).toBe('clear')
    expect(running(pid)).toBe(false)
    expect(asked).toBe(2)
    expect(await settleOldApp(folder, { ask: async () => { throw new Error('no old app, no question') }, command: () => OLD_BINARY })).toBe('clear')
  })

  it('gives stuck when the old app does not end in time', async () => {
    const child = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: 'ignore' })
    children.push(child.pid!)
    await new Promise(resolve => setTimeout(resolve, 300))
    expect(await settleOldApp(sharedFolder(child.pid!), { ask: async () => true, command: () => OLD_BINARY, waitMs: 500 })).toBe('stuck')
  })
})
