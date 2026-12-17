import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseSkinRequest, readSkinMode, SKIN_MESSAGE } from '../src/berberine-skin-setting.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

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
})
