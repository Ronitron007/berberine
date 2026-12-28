import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { WidgetStanding } from '@berberine/widgets'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WidgetInstaller } from '../src/creation.ts'
import type { Doer } from '../src/event-log.ts'
import { ServerStoppedError } from '../src/hold.ts'
import { createReach, TURN_LIMIT_MS, type Reach } from '../src/reach.ts'

let work: string
let ctx: Context
let standings: WidgetStanding[]
let readable: boolean
let setEnabled: (slug: string, enabled: boolean) => Promise<unknown[]>
let startRefusal: () => { code: string, message: string } | undefined
let reach: Reach
let stopping: AbortController
let installer: WidgetInstaller
let recorded: unknown[]

const AGENT: Doer = { by: 'agent', agent: 'Check Agent', agentId: 'check-agent-1' }

const off = (slug: string): WidgetStanding => ({ slug, status: { kind: 'turned-off' }, rows: [], agent: true, turnedOff: true })
const failed = (slug: string, diagnostic: string): WidgetStanding => ({ slug, status: { kind: 'failed', reason: diagnostic }, agent: true, turnedOff: false, rows: [{ entryId: slug as never, id: slug, moduleName: slug, enabled: true, fiberPhase: 'failed', diagnostic }] })
const rowsError = (code: string, message: string): Error => Object.assign(new Error(message), { name: 'WidgetRowsError', code, diagnostics: ['the detail'] })

const turnedOffFile = (): string => join(work, 'berberine-widgets', '.turned-off.json')
const stored = (): unknown => JSON.parse(readFileSync(turnedOffFile(), 'utf8'))

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'reach-'))
  mkdirSync(join(work, 'berberine-widgets'))
  writeFileSync(turnedOffFile(), JSON.stringify(['clock']))
  standings = [off('clock')]
  readable = true
  recorded = []
  setEnabled = () => Promise.resolve([])
  startRefusal = () => undefined
  ctx = new Context()
  ctx.provide('widgets', { cursor: () => 'c:1' } as never)
  ctx.provide('widgetRecords', { titles: (_slug: string, title: string) => ({ title }) } as never)
  ctx.provide('widgetInstaller', {} as never)
  ctx.provide('widgetRows', { readable: () => readable, standings: () => Promise.resolve(standings), startRefusal: () => startRefusal(), setEnabled: (slug: string, enabled: boolean) => setEnabled(slug, enabled) } as never)
  installer = new WidgetInstaller({ profileDir: work, events: { record: (...line: unknown[]) => { recorded.push(line) } } } as never)
  stopping = new AbortController()
  reach = createReach(ctx, () => installer, join(work, 'settings.json'), stopping.signal)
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
    await expect(reach.turnOn('clock', AGENT)).rejects.toMatchObject({ code: 'widget-failed', message: 'clock did not start: no battery', nextStep: expect.stringContaining('widget_reload') as string })
    expect(stored()).toEqual([])
  })

  it('gives the detail of the plugin manager when the row stays off', async () => {
    setEnabled = () => Promise.reject(rowsError('change-failed', 'overridden'))
    await expect(reach.turnOn('clock', AGENT)).rejects.toMatchObject({ code: 'widget-failed', message: 'clock did not start: overridden; the detail' })
  })

  it('keeps the stored Turn off after a refusal with no row to change', async () => {
    await expect(installer.turn('clock', false, () => Promise.reject(rowsError('no-row', 'no row')), AGENT)).rejects.toThrow('no row')
    expect(recorded).toEqual([])
    expect(stored()).toEqual(['clock'])
  })

  it('refuses a widget that failed while the Turn on waited for another change, and changes nothing', async () => {
    let finish: (() => void) | undefined
    const turns = vi.spyOn(installer, 'turn')
    const before = installer.turn('lamp', false, () => new Promise<void>((resolve) => { finish = resolve }))
    const enabled = vi.fn(() => Promise.resolve([]))
    setEnabled = enabled
    const answer = reach.turnOn('clock').catch((error: unknown) => error)
    await vi.waitFor(() => { expect([turns.mock.calls.length, typeof finish]).toEqual([2, 'function']) })
    startRefusal = () => ({ code: 'widget-failed', message: 'clock failed: it crashed the host' })
    finish?.()
    await before
    expect(await answer).toMatchObject({ code: 'widget-failed', message: 'clock failed: it crashed the host' })
    expect(enabled).not.toHaveBeenCalled()
    expect(stored()).toEqual(['clock'])
  })

  it('answers with timeout when the start never ends, and the stored Turn off ends', async () => {
    let started = (): void => undefined
    const running = new Promise<void>((resolve) => { started = resolve })
    setEnabled = () => { started(); return new Promise(() => undefined) }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const answer = reach.turnOn('clock', AGENT).catch((error: unknown) => error)
    await running
    await vi.advanceTimersByTimeAsync(TURN_LIMIT_MS)
    expect(await answer).toMatchObject({ code: 'timeout', nextStep: expect.stringContaining('widget_list') as string })
    expect(stored()).toEqual([])
  })
})

describe('widget_reach: the MCP server stops during a call', () => {
  it.each(['turnOn', 'turnOff'] as const)('%s gives server-stopped at once, also when the change of the widget never ends', async (name) => {
    if (name === 'turnOff') standings = [{ ...off('clock'), status: { kind: 'live' }, turnedOff: false }]
    let changing = (): void => undefined
    const running = new Promise<void>((resolve) => { changing = resolve })
    setEnabled = () => { changing(); return new Promise(() => undefined) }
    const answer = reach[name]('clock', AGENT).catch((error: unknown) => error)
    await running
    stopping.abort()
    const error = await answer
    expect(error).toBeInstanceOf(ServerStoppedError)
    expect(error).toMatchObject({ nextStep: expect.stringContaining('widget_list') as string })
  })

  it('changes nothing for a call after the stop', async () => {
    const enabled = vi.fn(() => Promise.resolve([]))
    setEnabled = enabled
    stopping.abort()
    await expect(reach.turnOn('clock', AGENT)).rejects.toBeInstanceOf(ServerStoppedError)
    expect(enabled).not.toHaveBeenCalled()
    expect(stored()).toEqual(['clock'])
  })
})

describe('widget_reach: a change that fails after its answer', () => {
  const unhandled: unknown[] = []
  const collect = (error: unknown): void => { unhandled.push(error) }
  beforeEach(() => {
    unhandled.length = 0
    process.on('unhandledRejection', collect)
  })
  afterEach(() => { process.off('unhandledRejection', collect) })

  it.each([['turnOn', 'timeout'], ['turnOff', 'timeout'], ['turnOn', 'stop'], ['turnOff', 'stop']] as const)('%s leaves no unhandled rejection after a %s, because that would end the host', async (name, cause) => {
    if (name === 'turnOff') standings = [{ ...off('clock'), status: { kind: 'live' }, turnedOff: false }]
    const late = Promise.withResolvers<unknown[]>()
    const running = Promise.withResolvers<undefined>()
    setEnabled = () => { running.resolve(undefined); return late.promise }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const answer = reach[name]('clock', AGENT).catch((error: unknown) => error)
    await running.promise
    if (cause === 'stop') stopping.abort()
    else await vi.advanceTimersByTimeAsync(TURN_LIMIT_MS)
    if (cause === 'stop') expect(await answer).toBeInstanceOf(ServerStoppedError)
    else expect(await answer).toMatchObject({ code: 'timeout' })

    const ended = vi.spyOn(ctx.get('widgetRows')!, 'standings')
    late.reject(rowsError('change-failed', 'late'))
    await vi.waitFor(() => { expect(ended).toHaveBeenCalled() })
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => { setImmediate(resolve) })
    expect(unhandled).toEqual([])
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
    const answer = reach.turnOn('clock', AGENT).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(TURN_LIMIT_MS / 2)
    const error = await answer
    expect(error).toMatchObject({ code: 'timeout', message: 'the start of clock still runs', nextStep: expect.stringContaining('tell the user') as string })
    expect(error).not.toMatchObject({ nextStep: expect.stringMatching(/widget_reload|widget_install/) as string })
  })
})

describe('widget_reach.turn_off', () => {
  const row = (enabled: boolean): WidgetStanding['rows'][number] => ({ entryId: 'clock' as never, id: 'clock', moduleName: 'clock', enabled, fiberPhase: enabled ? 'active' : null })
  const live = (): WidgetStanding => ({ slug: 'clock', status: { kind: 'live' }, summary: { slug: 'clock', title: 'Clock', rev: 1, programRev: 1 }, rows: [row(true)], agent: true, turnedOff: false })
  const offRow = { slug: 'clock', title: 'clock', status: 'off' }

  beforeEach(() => {
    writeFileSync(turnedOffFile(), '[]')
    standings = [live()]
    setEnabled = (_slug, enabled) => {
      standings = [enabled ? live() : off('clock')]
      return Promise.resolve([])
    }
  })

  it('gives the row with the status off, and stores the Turn off', async () => {
    expect(await reach.turnOff('clock', AGENT)).toEqual(offRow)
    expect(stored()).toEqual(['clock'])
  })

  it('records who turned the widget off and on, and nothing for a widget that is off already', async () => {
    await reach.turnOff('clock', AGENT)
    await reach.turnOff('clock', AGENT)
    await reach.turnOn('clock', AGENT)
    expect(recorded).toEqual([[{ event: 'turned', widget: 'clock', on: false }, AGENT], [{ event: 'turned', widget: 'clock', on: true }, AGENT]])
  })

  it('gives off for a widget that is off already, and changes no row', async () => {
    standings = [off('clock')]
    setEnabled = () => Promise.reject(new Error('no change is allowed'))
    expect(await reach.turnOff('clock', AGENT)).toEqual(offRow)
  })

  it.each([
    { status: { kind: 'failed', reason: 'it threw' }, kept: { failed: 'it threw' } },
    { status: { kind: 'safe-mode', message: 'safe mode' }, kept: {} },
  ] as const)('turns off a widget with the status $status.kind, whose status stays in the list', async ({ status, kept }) => {
    standings = [{ ...failed('clock', 'it threw'), status }]
    setEnabled = () => {
      standings = [{ ...failed('clock', 'it threw'), status, turnedOff: true }]
      return Promise.resolve([])
    }
    expect(await reach.turnOff('clock', AGENT)).toEqual({ ...offRow, ...kept })
    expect(stored()).toEqual(['clock'])
  })

  it('gives unknown-widget for a slug that does not exist', async () => {
    await expect(reach.turnOff('ghost', AGENT)).rejects.toMatchObject({ code: 'unknown-widget' })
  })

  it('gives the reason when the row stays on, and stores no Turn off', async () => {
    setEnabled = () => Promise.reject(rowsError('change-failed', 'overridden'))
    await expect(reach.turnOff('clock', AGENT)).rejects.toMatchObject({ code: 'internal-error', message: 'clock did not turn off: overridden; the detail' })
    expect(stored()).toEqual([])
  })

  it('answers with timeout when the stop never ends', async () => {
    let started = (): void => undefined
    const running = new Promise<void>((resolve) => { started = resolve })
    setEnabled = () => { started(); return new Promise(() => undefined) }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const answer = reach.turnOff('clock', AGENT).catch((error: unknown) => error)
    await running
    await vi.advanceTimersByTimeAsync(TURN_LIMIT_MS)
    expect(await answer).toMatchObject({ code: 'timeout', message: expect.stringContaining('the Turn off of clock') as string, nextStep: expect.stringContaining('with the status off, the widget is off') as string })
  })

  it('does not hold a call for another slug while a Turn off runs', async () => {
    standings = [live(), { ...live(), slug: 'lamp', summary: { slug: 'lamp', title: 'Lamp', rev: 1, programRev: 1 } }]
    let end = (): void => undefined
    setEnabled = () => new Promise((resolve) => { end = () => { standings = [off('clock')]; resolve([]) } })
    let ended = false
    const clock = reach.turnOff('clock', AGENT).finally(() => { ended = true })
    expect(await reach.turnOn('lamp', AGENT)).toMatchObject({ slug: 'lamp', status: 'on' })
    expect(ended).toBe(false)
    await vi.waitFor(() => { end(); expect(ended).toBe(true) })
    expect(await clock).toEqual(offRow)
  })

  it('gives server-stopped when the host ends during the Turn off', async () => {
    setEnabled = () => {
      standings = []
      readable = false
      return Promise.reject(new Error('the manager is disposed'))
    }
    await expect(reach.turnOff('clock', AGENT)).rejects.toMatchObject({ code: 'server-stopped', nextStep: expect.stringContaining('widget_list') as string })
  })

  it('runs calls of one slug in their order, so the state fits the last call', async () => {
    const statuses = async (...calls: Promise<{ status: string }>[]): Promise<string[]> => (await Promise.all(calls)).map((answer) => answer.status)
    expect(await statuses(reach.turnOff('clock', AGENT), reach.turnOn('clock', AGENT))).toEqual(['off', 'on'])
    expect(standings[0]?.turnedOff).toBe(false)
    expect(stored()).toEqual([])
    expect(await statuses(reach.turnOff('clock', AGENT), reach.turnOn('clock', AGENT), reach.turnOn('clock', AGENT), reach.turnOff('clock', AGENT))).toEqual(['off', 'on', 'on', 'off'])
    expect(standings[0]?.turnedOff).toBe(true)
    expect(stored()).toEqual(['clock'])
  })
})

describe('widget_reach.errors: the host ends', () => {
  const restarting = { code: 'server-stopped', nextStep: expect.stringContaining('widget_list') as string }
  const missing = Object.assign(new Error('no widget "clock"'), { name: 'WidgetError', code: 'unknown-widget' })

  it('never says that a widget does not exist, or gives a list that misses it', async () => {
    standings = []
    readable = false
    await expect(reach.turnOn('clock', AGENT)).rejects.toMatchObject(restarting)
    await expect(reach.list()).rejects.toMatchObject(restarting)
    expect(await reach.explain('clock', missing)).toMatchObject(restarting)
  })

  it('gives server-stopped when the start of the widget ends the host', async () => {
    setEnabled = () => {
      standings = []
      readable = false
      return Promise.reject(new Error('the manager is disposed'))
    }
    await expect(reach.turnOn('clock', AGENT)).rejects.toMatchObject(restarting)
  })

  it('keeps unknown-widget while the host runs', async () => {
    expect(await reach.explain('ghost', missing)).toMatchObject({ code: 'unknown-widget', message: 'no widget "ghost"; the widgets are clock' })
    await expect(reach.turnOn('ghost', AGENT)).rejects.toMatchObject({ code: 'unknown-widget' })
  })
})

describe('widget_reach.list: the stored titles', () => {
  it('gives the slug as the title when the profile manifest is not readable', async () => {
    writeFileSync(join(work, 'package.json'), '{ broken')
    expect(await reach.list()).toEqual({ cursor: 'c:1', widgets: [{ slug: 'clock', title: 'clock', status: 'off' }] })
  })
})
