import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadSettingsFile, McpSettingsService } from '../src/settings-service.ts'
import { traceSwitch } from '../src/trace-setting.ts'

let work: string
let file: string
let settings: McpSettingsService

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'trace-setting-'))
  file = join(work, 'settings.json')
  settings = new McpSettingsService(new Context(), file, join(work, 'mcp.json'))
})

afterEach(() => { rmSync(work, { recursive: true, force: true }) })

describe('trace.calls', () => {
  it('is on with no file and with no key', async () => {
    expect(await settings.traceCalls()).toEqual({ ok: true, on: true })
    writeFileSync(file, '{"trace":{}}')
    expect(await settings.traceCalls()).toEqual({ ok: true, on: true })
  })

  it('is off for false and for a value that is not true', async () => {
    for (const calls of [false, 'no', 0, null]) {
      writeFileSync(file, JSON.stringify({ trace: { calls } }))
      expect(await settings.traceCalls()).toEqual({ ok: true, on: false })
    }
  })

  it('keeps each other key, also when a mode and the skin change at the same time', async () => {
    writeFileSync(file, '{"mine":1,"trace":{"other":2},"skin":{"mode":"dark"}}')
    await Promise.all([settings.setMode('create', false), settings.setTraceCalls(false), settings.setSkin('light')])
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ mine: 1, trace: { other: 2, calls: false }, skin: { mode: 'light' }, modes: { create: false } })
    expect(await settings.setTraceCalls(true)).toEqual({ ok: true, on: true })
  })

  it('does not write a file that does not parse', async () => {
    writeFileSync(file, '{ "trace": ')
    expect(await settings.setTraceCalls(false)).toMatchObject({ ok: false, code: 'settings-unreadable' })
    expect(await settings.traceCalls()).toMatchObject({ ok: false, code: 'settings-unreadable' })
    expect(readFileSync(file, 'utf8')).toBe('{ "trace": ')
  })

  it('gives one warning while the file does not parse, and one more after a new fault', async () => {
    const warnings: string[] = []
    const isOn = traceSwitch(() => loadSettingsFile(file), file, { warn: (message) => { warnings.push(message) } })
    writeFileSync(file, '{ "trace": ')
    expect([await isOn(), await isOn()]).toEqual([false, false])
    expect(warnings).toEqual([expect.stringContaining(file)])
    writeFileSync(file, '{}')
    expect(await isOn()).toBe(true)
    writeFileSync(file, 'broken')
    expect(await isOn()).toBe(false)
    expect(warnings).toHaveLength(2)
  })
})
