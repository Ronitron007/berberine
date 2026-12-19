// The kitMatching switches of the settings file (spec `kit_matching`, S10, `one_turn`): the read, the first write of
// both keys, the shared write queue of McpSettingsService, and a file that does not parse.
// Run: corepack pnpm exec vitest run --root berberine/mcp (after build:artifacts, for @deepseek-ai/cordis).
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { McpSettingsService } from '../src/settings-service.ts'

let folder: string
let file: string
let svc: McpSettingsService

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'kit-matching-settings-'))
  file = join(folder, 'settings.json')
  svc = new McpSettingsService(new Context(), file, join(folder, 'mcp.json'))
})

afterEach(async () => {
  await rm(folder, { recursive: true, force: true })
})

const readJson = async (): Promise<Record<string, unknown>> => JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>

describe('kitMatching settings', () => {
  it('reads a missing file or a missing key as not set', async () => {
    expect(await svc.kitMatching()).toEqual({ file, set: false, askFirst: undefined, scanAtInstall: undefined })
    await writeFile(file, JSON.stringify({ modes: { create: true } }))
    expect(await svc.kitMatching()).toEqual({ file, set: false, askFirst: undefined, scanAtInstall: undefined })
  })

  it('writes both keys at the first change, keeping the untouched switch on, and keeps the other keys', async () => {
    await writeFile(file, JSON.stringify({ modes: { create: false }, kit: { refuseBuilds: ['esbuild'] } }))
    const result = await svc.setKitMatching({ scanAtInstall: false })
    expect(result).toEqual({ ok: true, setting: { file, set: true, askFirst: true, scanAtInstall: false } })
    expect(await readJson()).toEqual({ modes: { create: false }, kit: { refuseBuilds: ['esbuild'] }, kitMatching: { askFirst: true, scanAtInstall: false } })
  })

  it('changes only the given key after the first change', async () => {
    await svc.setKitMatching({ scanAtInstall: false })
    const result = await svc.setKitMatching({ askFirst: false })
    expect(result).toEqual({ ok: true, setting: { file, set: true, askFirst: false, scanAtInstall: false } })
    expect(await svc.kitMatching()).toEqual({ file, set: true, askFirst: false, scanAtInstall: false })
  })

  it('keeps another key inside kitMatching at each change (Codex review 188)', async () => {
    await writeFile(file, JSON.stringify({ kitMatching: { other: 'kept' } }))
    await svc.setKitMatching({ scanAtInstall: true })
    await svc.setKitMatching({ askFirst: true })
    expect(await readJson()).toEqual({ kitMatching: { other: 'kept', askFirst: true, scanAtInstall: true } })
  })

  it('serializes a mode switch and a kitMatching switch, so both keys stay', async () => {
    const [mode, kit] = await Promise.all([svc.setMode('create', false), svc.setKitMatching({ scanAtInstall: false })])
    expect(mode.ok).toBe(true)
    expect(kit.ok).toBe(true)
    expect(await readJson()).toEqual({ modes: { create: false }, kitMatching: { askFirst: true, scanAtInstall: false } })
  })

  it('serializes all three writers of the settings file, so each key stays (Codex review)', async () => {
    const results = await Promise.all([svc.setMode('create', false), svc.setRefuseBuilds(['esbuild']), svc.setKitMatching({ askFirst: false })])
    expect(results.map((one) => one.ok)).toEqual([true, true, true])
    expect(await readJson()).toEqual({ modes: { create: false }, kit: { refuseBuilds: ['esbuild'] }, kitMatching: { askFirst: false, scanAtInstall: true } })
  })

  it.each([
    ['a file that is not JSON', '{ "kitMatching": '],
    ['a kitMatching key that is not boolean', JSON.stringify({ kitMatching: { askFirst: 'yes' } })],
  ])('refuses %s and leaves the file as it was', async (_name, text) => {
    await writeFile(file, text)
    const read = await svc.kitMatching()
    expect(read).toMatchObject({ file, set: false, askFirst: undefined, scanAtInstall: undefined })
    expect(read.error).toEqual(expect.any(String))
    const result = await svc.setKitMatching({ scanAtInstall: true })
    expect(result).toMatchObject({ ok: false, code: 'settings-unreadable' })
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('never lists the switches as MCP modes', async () => {
    await svc.setKitMatching({ askFirst: true, scanAtInstall: true })
    const { modes } = await svc.modes()
    expect(modes.map((mode) => mode.name)).toEqual(['interact', 'create', 'library', 'window'])
    expect(JSON.stringify(modes)).not.toMatch(/askFirst|scanAtInstall|kitMatching/)
  })
})
