import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DesktopHostProcess } from '../src/host-process.ts'
import { parseSkinRequest, readSkinMode, SKIN_MESSAGE } from '../src/berberine-skin-setting.ts'

const folders: string[] = []
const hosts: DesktopHostProcess[] = []
afterEach(async () => {
  await Promise.all(hosts.splice(0).map(host => host.stop()))
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** A Host that sends berberine-skin dark right after it is ready, and writes the answer to `skin-answer.json`. */
const SKIN_HOST = `
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
process.on('message', (message) => {
  if (message.type === 'desktop-auth') {
    process.send({ type: 'ready', url: 'http://127.0.0.1:3080/' }, () => { process.send({ type: 'berberine-skin', callId: 4, mode: 'dark' }) })
    return
  }
  if (message.type === 'berberine-skin') { writeFileSync(join(process.argv[3], 'skin-answer.json'), JSON.stringify(message)); return }
  if (message.type === 'shutdown') process.send({ type: 'shutdown-complete' }, () => process.disconnect())
})
process.send({ type: 'starting', runId: 'c254ab28-97c9-4382-95e6-2db9c66f98c8' })
`

/** A settings file with `text`, in a new folder. */
function settings(text: string): string {
  const folder = mkdtempSync(join(tmpdir(), 'berberine-skin-'))
  folders.push(folder)
  const file = join(folder, 'settings.json')
  writeFileSync(file, text)
  return file
}

describe('skins.switch: the skin setting of Electron main', () => {
  it('reads each skin mode, and gives system for a missing file, a broken file, a missing key, and a bad value', () => {
    expect(readSkinMode(join(tmpdir(), 'berberine-no-such-folder', 'settings.json'))).toBe('system')
    expect(readSkinMode(settings('{ not json'))).toBe('system')
    expect(readSkinMode(settings(JSON.stringify({ modes: { create: false } })))).toBe('system')
    expect(readSkinMode(settings(JSON.stringify({ skin: { mode: 'sepia' } })))).toBe('system')
    for (const mode of ['system', 'light', 'dark'] as const) expect(readSkinMode(settings(JSON.stringify({ skin: { mode } })))).toBe(mode)
  })

  it('takes only a skin request with a call id and a skin mode', () => {
    expect(parseSkinRequest({ type: SKIN_MESSAGE, callId: 3, mode: 'dark' })).toEqual({ callId: 3, mode: 'dark' })
    expect(parseSkinRequest({ type: SKIN_MESSAGE, callId: 3, mode: 'sepia' })).toBeUndefined()
    expect(parseSkinRequest({ type: SKIN_MESSAGE, mode: 'dark' })).toBeUndefined()
    expect(parseSkinRequest({ type: 'berberine-quit', callId: 3, mode: 'dark' })).toBeUndefined()
  })

  it('sets the skin for a message berberine-skin of a real Host process, and answers with the same id', async () => {
    const project = mkdtempSync(join(tmpdir(), 'berberine-skin-host-'))
    folders.push(project)
    const packageRoot = join(project, 'node_modules', '@deepseek-ai', 'dsh-desktop-host')
    mkdirSync(join(packageRoot, 'lib'), { recursive: true })
    writeFileSync(join(packageRoot, 'package.json'), '{"name":"@deepseek-ai/dsh-desktop-host","type":"module"}\n')
    writeFileSync(join(packageRoot, 'lib', 'index.js'), SKIN_HOST)
    const onSkin = vi.fn()
    const onFailure = vi.fn()
    const host = new DesktopHostProcess(process.execPath, project, project, { environment: process.env, onSkin, onFailure })
    hosts.push(host)
    await host.start()
    const file = join(project, 'skin-answer.json')
    await vi.waitFor(() => { if (!existsSync(file)) throw new Error('no answer yet') }, { timeout: 10_000, interval: 50 })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ type: SKIN_MESSAGE, callId: 4, ok: true })
    expect(onSkin).toHaveBeenCalledWith('dark')
    expect(onFailure).not.toHaveBeenCalled()
  })
})
