import { ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DOCK_HIDE_MESSAGE, dockHideChannel, readDockHide } from '../src/berberine-dock-setting.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

function settings(text: string): string {
  const folder = mkdtempSync(join(tmpdir(), 'berberine-dock-setting-'))
  folders.push(folder)
  const file = join(folder, 'settings.json')
  writeFileSync(file, text)
  return file
}

describe('the dock setting of Electron main', () => {
  it('hides the dock only for true, and not for a missing file, a broken file, a missing key, and a bad value', () => {
    expect(readDockHide(join(tmpdir(), 'berberine-no-such-folder', 'settings.json'))).toBe(false)
    for (const text of ['{ not json', 'null', '{}', '{"dock":null}', '{"dock":{}}', '{"dock":{"hide":"yes"}}', '{"dock":{"hide":false}}']) expect(readDockHide(settings(text))).toBe(false)
    expect(readDockHide(settings('{"dock":{"hide":true}}'))).toBe(true)
  })

  it('takes only a dock request of the right shape from the Host, applies it, and answers with its id', () => {
    const apply = vi.fn()
    const send = vi.fn()
    const child = Object.assign(new ChildProcess(), { connected: true, send })
    const receive = dockHideChannel(apply).attach(child, { fail: () => {}, stopping: () => false })
    for (const bad of [null, 'x', { type: 'berberine-skin', callId: 1, hide: true }, { type: DOCK_HIDE_MESSAGE, hide: true }, { type: DOCK_HIDE_MESSAGE, callId: 1, hide: 'yes' }]) expect(receive(bad)).toBe(false)
    expect(apply).not.toHaveBeenCalled()
    expect(receive({ type: DOCK_HIDE_MESSAGE, callId: 7, hide: true })).toBe(true)
    expect(apply.mock.calls).toEqual([[true]])
    expect(send.mock.calls[0]?.[0]).toEqual({ type: DOCK_HIDE_MESSAGE, callId: 7, ok: true })
  })
})
