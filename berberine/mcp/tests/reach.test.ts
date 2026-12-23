import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { WidgetStanding } from '@berberine/widgets'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WidgetInstaller } from '../src/creation.ts'
import { createReach, TURN_ON_LIMIT_MS, type Reach } from '../src/reach.ts'

let work: string
let ctx: Context
let standings: WidgetStanding[]
let readable: boolean
let setEnabled: () => Promise<unknown[]>
let reach: Reach
let installer: WidgetInstaller

const off = (slug: string): WidgetStanding => ({ slug, status: { kind: 'turned-off' }, rows: [], agent: true, turnedOff: true })
const failed = (slug: string, diagnostic: string): WidgetStanding => ({ slug, status: { kind: 'failed', reason: diagnostic }, agent: true, turnedOff: false, rows: [{ entryId: slug as never, id: slug, moduleName: slug, enabled: true, fiberPhase: 'failed', diagnostic }] })
/** An error of the service `widgetRows`, by its shape. */
const rowsError = (code: string, message: string): Error => Object.assign(new Error(message), { name: 'WidgetRowsError', code, diagnostics: ['the detail'] })

const turnedOffFile = (): string => join(work, 'berberine-widgets', '.turned-off.json')
const stored = (): unknown => JSON.parse(readFileSync(turnedOffFile(), 'utf8'))

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'reach-'))
  mkdirSync(join(work, 'berberine-widgets'))
  writeFileSync(turnedOffFile(), JSON.stringify(['clock']))
  standings = [off('clock')]
  readable = true
  setEnabled = () => Promise.resolve([])
  ctx = new Context()
  ctx.provide('widgets', { cursor: () => 'c:1' } as never)
  ctx.provide('widgetRecords', {} as never)
  ctx.provide('widgetInstaller', {} as never)
  ctx.provide('widgetRows', { readable: () => readable, standings: () => Promise.resolve(standings), startRefusal: () => undefined, setEnabled: () => setEnabled() } as never)
  installer = new WidgetInstaller({ profileDir: work } as never)
  reach = createReach(ctx, () => installer, join(work, 'settings.json'))
})
afterEach(async () => {
  vi.useRealTimers()
  await ctx.fiber.dispose()
  rmSync(work, { recursive: true, force: true })
})

describe('widget_reach.turn_on: a widget that does not start', () => {
  it('gives widget-failed with the reason of the widget, and the stored Turn off ends', async () => {
    setEnabled = () => {
      standings = [failed('clock', 'no battery')]
      return Promise.reject(rowsError('change-failed', 'the plugin manager did not turn clock on: failed'))
    }
    await expect(reach.turnOn('clock')).rejects.toMatchObject({ code: 'widget-failed', message: 'clock did not start: no battery', nextStep: expect.stringContaining('widget_reload') as string })
    expect(stored()).toEqual([])
  })

  it('gives the detail of the plugin manager when the row stays off', async () => {
    setEnabled = () => Promise.reject(rowsError('change-failed', 'overridden'))
    await expect(reach.turnOn('clock')).rejects.toMatchObject({ code: 'widget-failed', message: 'clock did not start: overridden; the detail' })
  })

  it('keeps the stored Turn off after a refusal with no row to change', async () => {
    await expect(installer.turn('clock', false, () => Promise.reject(rowsError('no-row', 'no row')))).rejects.toThrow('no row')
    expect(stored()).toEqual(['clock'])
  })

  it('answers with timeout when the start never ends, and the stored Turn off ends', async () => {
    let started = (): void => undefined
    const running = new Promise<void>((resolve) => { started = resolve })
    setEnabled = () => { started(); return new Promise(() => undefined) }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const answer = reach.turnOn('clock').catch((error: unknown) => error)
    await running
    await vi.advanceTimersByTimeAsync(TURN_ON_LIMIT_MS)
    expect(await answer).toMatchObject({ code: 'timeout', nextStep: expect.stringContaining('widget_list') as string })
    expect(stored()).toEqual([])
  })
})

describe('widget_reach.turn_on: a start that still runs', () => {
  const loading: WidgetStanding = { slug: 'clock', status: { kind: 'failed', reason: 'the row clock is loading' }, agent: true, turnedOff: false, rows: [{ entryId: 'clock' as never, id: 'clock', moduleName: 'clock', enabled: true, fiberPhase: 'loading' }] }

  it.each(['unknown-widget', 'no-window'])('gives timeout in place of %s for a tool with the slug, and names no tool that waits behind the start', async (code) => {
    standings = [loading]
    const error = await reach.explain('clock', Object.assign(new Error('missing'), { code }))
    expect(error).toMatchObject({ code: 'timeout', message: 'the start of clock did not end yet: the row clock is loading', nextStep: expect.stringContaining('widget_list') as string })
    expect(error).not.toMatchObject({ nextStep: expect.stringMatching(/widget_reload|widget_install/) as string })
  })

  it('gives widget-failed, and not a start that did not end, for a widget whose start ended with no registration', async () => {
    const [row] = loading.rows
    const reason = 'the row clock is active and did not register clock'
    standings = [{ ...loading, status: { kind: 'failed', reason }, rows: [{ ...row!, fiberPhase: 'active' }] }]
    expect(await reach.explain('clock', Object.assign(new Error('missing'), { code: 'unknown-widget' }))).toMatchObject({ code: 'widget-failed', message: `clock failed: ${reason}` })
  })

  it.each(['pending', null] as const)('gives timeout for a row that did not come up yet, with the phase %s', async (fiberPhase) => {
    standings = [{ ...loading, rows: [{ ...loading.rows[0]!, fiberPhase }] }]
    expect(await reach.explain('clock', Object.assign(new Error('missing'), { code: 'unknown-widget' }))).toMatchObject({ code: 'timeout' })
  })

  it('gives a next step with no tool that waits behind the start', async () => {
    standings = [loading]
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const answer = reach.turnOn('clock').catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(TURN_ON_LIMIT_MS / 2)
    const error = await answer
    expect(error).toMatchObject({ code: 'timeout', message: 'the start of clock still runs', nextStep: expect.stringContaining('tell the user') as string })
    expect(error).not.toMatchObject({ nextStep: expect.stringMatching(/widget_reload|widget_install/) as string })
  })
})

describe('widget_reach.errors: the host ends', () => {
  const restarting = { code: 'server-stopped', nextStep: expect.stringContaining('widget_list') as string }
  const missing = Object.assign(new Error('no widget "clock"'), { name: 'WidgetError', code: 'unknown-widget' })

  it('never says that a widget does not exist, or gives a list that misses it', async () => {
    standings = []
    readable = false
    await expect(reach.turnOn('clock')).rejects.toMatchObject(restarting)
    await expect(reach.list()).rejects.toMatchObject(restarting)
    expect(await reach.explain('clock', missing)).toMatchObject(restarting)
  })

  it('gives server-stopped when the start of the widget ends the host', async () => {
    setEnabled = () => {
      standings = []
      readable = false
      return Promise.reject(new Error('the manager is disposed'))
    }
    await expect(reach.turnOn('clock')).rejects.toMatchObject(restarting)
  })

  it('keeps unknown-widget while the host runs', async () => {
    expect(await reach.explain('ghost', missing)).toMatchObject({ code: 'unknown-widget', message: 'no widget "ghost"; the widgets are clock' })
    await expect(reach.turnOn('ghost')).rejects.toMatchObject({ code: 'unknown-widget' })
  })
})

describe('widget_reach.list: the stored titles', () => {
  it('gives the slug as the title when the profile manifest is not readable', async () => {
    writeFileSync(join(work, 'package.json'), '{ broken')
    expect(await reach.list()).toEqual({ cursor: 'c:1', widgets: [{ slug: 'clock', title: 'clock', status: 'off' }] })
  })
})
