import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { McpSettingsService } from '../src/settings-service.ts'

let work: string
let file: string
let settings: McpSettingsService

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'dock-setting-'))
  file = join(work, 'settings.json')
  settings = new McpSettingsService(new Context(), file, join(work, 'mcp.json'))
})

afterEach(() => { rmSync(work, { recursive: true, force: true }) })

describe('dock.hide of the settings file', () => {
  it('is off with no file, with no key, and for each value that is not true', async () => {
    expect(await settings.dockHide()).toEqual({ ok: true, hide: false })
    for (const dock of [undefined, null, 'x', {}, { hide: false }, { hide: 'yes' }, { hide: 1 }]) {
      writeFileSync(file, JSON.stringify({ dock }))
      expect(await settings.dockHide()).toEqual({ ok: true, hide: false })
    }
    writeFileSync(file, '{"dock":{"hide":true}}')
    expect(await settings.dockHide()).toEqual({ ok: true, hide: true })
  })

  it('keeps each other key, also when the skin and a mode change at the same time', async () => {
    writeFileSync(file, '{"mine":1,"dock":{"other":2}}')
    const answers = await Promise.all([settings.setSkin('dark'), settings.setDockHide(true), settings.setMode('create', false)])
    expect(answers[1]).toEqual({ ok: true, hide: true })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ mine: 1, dock: { other: 2, hide: true }, skin: { mode: 'dark' }, modes: { create: false } })
    expect(await settings.setDockHide(false)).toEqual({ ok: true, hide: false })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ dock: { other: 2, hide: false } })
  })

  it('does not write a file that does not parse', async () => {
    writeFileSync(file, '{ "dock": ')
    expect(await settings.setDockHide(true)).toMatchObject({ ok: false, code: 'settings-unreadable' })
    expect(await settings.dockHide()).toMatchObject({ ok: false, code: 'settings-unreadable' })
    expect(readFileSync(file, 'utf8')).toBe('{ "dock": ')
  })
})
