import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { WidgetStanding, WidgetStatus } from '@berberine/widgets'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createExplain, ReachError } from '../src/reach.ts'
import type { SourceFolder } from '../src/source-copy.ts'

const dir = mkdtempSync(join(tmpdir(), 'reach-explain-'))
const settingsFile = join(dir, 'settings.json')
const setModes = (modes: Record<string, boolean>): void => { writeFileSync(settingsFile, JSON.stringify({ modes })) }
beforeEach(() => { setModes({}) })
afterAll(() => { rmSync(dir, { recursive: true, force: true }) })

const standing = (slug: string, status: WidgetStatus): WidgetStanding => ({ slug, status, rows: [], agent: true, turnedOff: false, summary: { slug, title: slug, rev: 1, programRev: 1 } })
const all = [
  standing('live', { kind: 'live' }),
  standing('off', { kind: 'turned-off' }),
  standing('safe', { kind: 'safe-mode', message: 'the host is in safe mode' }),
  standing('broken', { kind: 'failed', reason: 'timer throw' }),
  standing('held', { kind: 'failed', reason: 'its saved data cannot be read', dataHeld: true }),
]
const at = (from: SourceFolder['from'], folder = dir): SourceFolder => ({ from, folder, recorded: from === 'copy' ? '/gone' : folder })
const explainFrom = (source: SourceFolder | undefined) => createExplain({ standings: () => Promise.resolve(all), sourceFolder: () => Promise.resolve(source), settingsFile })
const explainWith = (folder: string) => explainFrom(at('folder', folder))
const missing = (slug: string) => Object.assign(new Error(`no widget ${slug}`), { code: 'unknown-widget' })

describe('agent_fixes.errors: a slug that is not live', () => {
  it('gives safe-mode with the message for a widget that safe mode keeps off', async () => {
    expect(await explainWith(dir)('safe', missing('safe'))).toMatchObject({ code: 'safe-mode', message: 'the host is in safe mode' })
  })

  it('gives widget-off for a widget that the user turned off, and names the widgets for an unknown slug', async () => {
    expect(await explainWith(dir)('off', missing('off'))).toMatchObject({ code: 'widget-off' })
    expect(await explainWith(dir)('ghost', missing('ghost'))).toMatchObject({ code: 'unknown-widget', message: 'no widget "ghost"; the widgets are live, off, safe, broken, held' })
  })
})

describe('one_bad_record.hold: a widget whose saved data cannot be read', () => {
  it('gives data-held with no folder and no widget_reload, because a change of the files does not repair saved data', async () => {
    const error = await explainWith(dir)('held', missing('held'))
    expect(error).toMatchObject({ code: 'data-held', message: 'held: its saved data cannot be read' })
    expect(error).toHaveProperty('nextStep', undefined)
  })
})

describe('agent_fixes.errors: the next step of widget-failed', () => {
  it('names the folder and widget_reload when both work', async () => {
    expect(await explainWith(dir)('broken', missing('broken'))).toMatchObject({ code: 'widget-failed', message: 'broken failed: timer throw', nextStep: expect.stringContaining('widget_reload'), detail: { source: dir } })
  })

  it('names no folder and no widget_reload when the folder is gone, or when there is none', async () => {
    for (const source of [at('none'), undefined]) {
      const error = await explainFrom(source)('broken', missing('broken'))
      expect(error).toMatchObject({ code: 'widget-failed', detail: {} })
      expect(error).toHaveProperty('nextStep', undefined)
    }
  })

  it('names the copy, a new folder, and widget_install when only the copy is left', async () => {
    const error = await explainFrom(at('copy'))('broken', missing('broken'))
    expect(error).toMatchObject({ code: 'widget-failed', nextStep: expect.stringMatching(/new folder.*widget_install/), detail: { source: dir } })
  })

  it('names no widget_reload when the mode create is off, and says to tell the user', async () => {
    setModes({ create: false })
    const error = await explainWith(dir)('broken', missing('broken'))
    expect(error).toMatchObject({ code: 'widget-failed', nextStep: expect.stringContaining('Tell the user') })
    expect(error).not.toMatchObject({ nextStep: expect.stringContaining('widget_reload') })
  })

  it('keeps a next step that the error already has', async () => {
    const own = new ReachError('widget-failed', 'broken did not start: x', 'Do this.')
    expect(await explainWith(dir)('broken', own)).toBe(own)
  })
})
