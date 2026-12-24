import { describe, expect, it } from 'vitest'
import { activityActions, type ActivityActions, type RecordedCallsAccess, type TraceSettingAccess } from '../../widget-main/src/activity.ts'
import type { TraceCallsResult } from '../src/trace-setting.ts'

const EMPTY = { calls: [], matching: 0, recorded: 0, agents: [], widgets: [] }
const UNREADABLE: TraceCallsResult & { ok: false } = { ok: false, code: 'settings-unreadable', message: 'settings.json does not parse' }

function pageOf({ trace = {}, setting = { ok: true, on: true }, written = [] }: { trace?: Partial<RecordedCallsAccess>, setting?: TraceCallsResult, written?: boolean[] }, hasServer = true): ActivityActions {
  const service: RecordedCallsAccess = { eventsFolder: '/home/berberine/events', failed: () => false, list: () => Promise.resolve(EMPTY), contents: () => Promise.resolve(undefined), clear: () => Promise.resolve(), ...trace }
  const settings: TraceSettingAccess = {
    traceCalls: () => Promise.resolve(setting),
    setTraceCalls: (on: boolean) => {
      written.push(on)
      return Promise.resolve(setting.ok ? { ok: true, on } : setting)
    },
  }
  return activityActions({
    trace: () => hasServer ? service : undefined,
    settings: () => hasServer ? settings : undefined,
    asHost: (run) => run(),
    refuse: (code, message) => { throw new Error(`${code}: ${message}`) },
  })
}

describe('the page of main', () => {
  it('learns why nothing is recorded', async () => {
    expect((await pageOf({ setting: UNREADABLE }).list({})).recording).toEqual({ on: false, problem: { code: 'settings-unreadable', message: UNREADABLE.message } })
    expect((await pageOf({ trace: { failed: () => true } }).list({})).recording).toMatchObject({ on: false, problem: { code: 'write-failed' } })
  })

  it('shows no problem when the operator turned recording off', async () => {
    expect((await pageOf({ setting: { ok: true, on: false }, trace: { failed: () => true } }).list({})).recording).toEqual({ on: false })
  })

  it('learns that the records can not be read', async () => {
    const page = pageOf({ trace: { list: () => Promise.reject(new Error('EACCES')), contents: () => Promise.reject(new Error('EACCES')) } })
    await expect(page.list({})).rejects.toThrow('calls-unreadable: the recorded calls could not be read: EACCES')
    await expect(page.contents('one')).rejects.toThrow('calls-unreadable: ')
  })

  it('is refused in a host with no MCP server', async () => {
    const page = pageOf({}, false)
    for (const asked of [page.list({}), page.contents('one'), page.clear(), page.record(true)]) await expect(asked).rejects.toThrow('unavailable: ')
  })

  it('turns recording on and off, and learns that the file refused it', async () => {
    const written: boolean[] = []
    const page = pageOf({ written })
    expect([await page.record(false), await page.record(true)]).toEqual([{ on: false }, { on: true }])
    expect(written).toEqual([false, true])
    await expect(pageOf({ setting: UNREADABLE }).record(true)).rejects.toThrow('settings-unreadable: settings.json does not parse')
  })
})
