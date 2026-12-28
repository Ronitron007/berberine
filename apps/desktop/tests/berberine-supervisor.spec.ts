import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostFailure } from '../src/berberine-failures.ts'
import { DesktopHostSupervisor } from '../src/berberine-supervisor.ts'

const exitOf = (pid: number): Error => Object.assign(new Error('dsh desktop host exited with 1'), { hostPid: pid })

function fixture() {
  let record: unknown
  const restarts: number[] = []
  const supervisor = new DesktopHostSupervisor(() => { restarts.push(Date.now()); return Promise.resolve() }, () => record)
  return {
    supervisor,
    restarts,
    setRecord: (next: unknown): void => { record = next },
    fail: async (pid: number): Promise<boolean> => {
      const restarting = supervisor.failed(exitOf(pid), false)
      await vi.runOnlyPendingTimersAsync()
      return restarting
    },
  }
}

describe('DesktopHostSupervisor blame (widget_phase2.isolation.blame)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('does not count a crash of the blamed Host, then counts each later Host that dies before it applies the record', async () => {
    const { supervisor, setRecord, fail } = fixture()
    supervisor.ready()
    setRecord({ row: 'berberine-widget-blame-timer', pid: 100, at: Date.now(), applied: false })
    expect(await fail(100)).toBe(true)
    expect(supervisor.hostEnvironment()).toEqual({})
    expect(await fail(101)).toBe(true)
    expect(await fail(102)).toBe(true)
    expect(supervisor.hostEnvironment()).toEqual({ BERBERINE_SAFE_MODE: '1' })
    expect(await fail(103)).toBe(true)
    expect(await fail(104)).toBe(false)
  })

  it('counts a blamed crash toward neither safe mode nor the give-up', async () => {
    const { supervisor, setRecord, fail } = fixture()
    supervisor.ready()
    for (let pid = 200; pid < 206; pid += 1) {
      setRecord({ row: 'berberine-widget-blame-timer', pid, at: Date.now(), applied: false })
      expect(await fail(pid)).toBe(true)
      supervisor.ready()
    }
    expect(supervisor.hostEnvironment()).toEqual({})
  })

  it('counts a crash as unblamed when the record is applied or the failure has no pid', async () => {
    const { supervisor, setRecord, fail } = fixture()
    supervisor.ready()
    setRecord({ row: 'berberine-widget-blame-timer', pid: 300, at: Date.now(), applied: true })
    expect(await fail(300)).toBe(true)
    setRecord({ row: 'berberine-widget-blame-timer', pid: 301, at: Date.now(), applied: false })
    expect(supervisor.failed(new Error('dsh desktop host sent an invalid IPC event'), false)).toBe(true)
    await vi.runOnlyPendingTimersAsync()
    expect(supervisor.hostEnvironment()).toEqual({ BERBERINE_SAFE_MODE: '1' })
  })
})

describe('DesktopHostSupervisor disarm (supervisor.replacement_restart)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('drops a waiting restart, and owns no failure until the next Host is ready', async () => {
    const { supervisor, restarts, fail } = fixture()
    supervisor.ready()
    expect(supervisor.failed(exitOf(600), false)).toBe(true)
    expect(supervisor.recovering).toBe(true)
    supervisor.disarm()
    expect(supervisor.recovering).toBe(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(restarts).toEqual([])
    expect(await fail(601)).toBe(false)
    expect(restarts).toEqual([])
    supervisor.ready()
    expect(await fail(602)).toBe(true)
    expect(restarts).toHaveLength(1)
  })
})

describe('DesktopHostSupervisor provisional record (widget_phase2.isolation.watchdog)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const endOf = (pid: number, signal: string | null, code: number | null = null): Error =>
    Object.assign(new Error('dsh desktop host stopped'), { hostPid: pid, hostCode: code, hostSignal: signal })

  function provisionalFixture() {
    let crash: unknown
    let provisional: unknown
    const discarded: number[] = []
    const supervisor = new DesktopHostSupervisor(() => Promise.resolve(), () => crash, () => provisional, (pid) => { discarded.push(pid) })
    return {
      supervisor,
      discarded,
      set: (nextCrash: unknown, nextProvisional: unknown): void => { crash = nextCrash; provisional = nextProvisional },
      fail: async (failure: Error): Promise<boolean> => {
        const restarting = supervisor.failed(failure, false)
        await vi.runOnlyPendingTimersAsync()
        return restarting
      },
    }
  }

  const records = (pid: number): [unknown, unknown] => [
    { row: null, pid: 1, at: 0, applied: true },
    { row: 'berberine-widget-watchdog', pid, at: Date.now(), applied: false },
  ]

  it('counts an abort that only the provisional record blames as blamed, and keeps the record', async () => {
    const { supervisor, discarded, set, fail } = provisionalFixture()
    supervisor.ready()
    const ends = [endOf(400, 'SIGABRT'), endOf(401, 'SIGTRAP'), endOf(402, 'SIGILL'), endOf(403, null, 134), endOf(404, 'SIGABRT')]
    for (const end of ends) {
      set(...records((end as unknown as { hostPid: number }).hostPid))
      expect(await fail(end)).toBe(true)
      supervisor.ready()
    }
    expect(supervisor.hostEnvironment()).toEqual({})
    expect(discarded).toEqual([])
  })

  it('counts another end with only a provisional record as unblamed, and discards the record', async () => {
    const { supervisor, discarded, set, fail } = provisionalFixture()
    supervisor.ready()
    set(...records(410))
    expect(await fail(endOf(410, 'SIGKILL'))).toBe(true)
    set(...records(411))
    expect(await fail(endOf(411, null, 1))).toBe(true)
    expect(discarded).toEqual([410, 411])
    expect(supervisor.hostEnvironment()).toEqual({ BERBERINE_SAFE_MODE: '1' })
  })

  it('discards the provisional record of an end that is not an abort also before the first ready, on quit, and for an IPC fatal event', async () => {
    const { supervisor, discarded, set, fail } = provisionalFixture()
    set(...records(420))
    expect(await fail(endOf(420, 'SIGKILL'))).toBe(false)
    set(...records(421))
    expect(supervisor.failed(endOf(421, null, 1), true)).toBe(false)
    supervisor.ready()
    set(...records(422))
    expect(await fail(Object.assign(new Error('startup failed'), { hostPid: 422 }))).toBe(true)
    set(...records(423))
    expect(supervisor.failed(endOf(423, 'SIGABRT'), true)).toBe(false)
    expect(discarded).toEqual([420, 421, 422])
  })

  it('lets a crash record of the dead Host win over its provisional record', async () => {
    const { supervisor, discarded, set, fail } = provisionalFixture()
    supervisor.ready()
    set({ row: null, pid: 500, at: Date.now(), applied: false }, { row: 'berberine-widget-watchdog', pid: 500, at: Date.now(), applied: false })
    expect(await fail(endOf(500, 'SIGABRT'))).toBe(true)
    set({ row: null, pid: 501, at: Date.now(), applied: false }, { row: 'berberine-widget-watchdog', pid: 500, at: Date.now(), applied: true })
    expect(await fail(endOf(501, 'SIGABRT'))).toBe(true)
    expect(supervisor.hostEnvironment()).toEqual({ BERBERINE_SAFE_MODE: '1' })
    expect(discarded).toEqual([])
  })
})

describe('DesktopHostSupervisor record of a Host failure (failures.kinds)', () => {
  const crash = (pid: number, extra: object = {}): object => ({ row: 'berberine-widget-notes', slugs: ['notes'], pid, applied: false, event: 'uncaughtException', error: { name: 'TypeError', message: 'secret' }, ...extra })
  const died = (pid: number, extra: object = {}): Error => Object.assign(new Error('secret'), { hostPid: pid, ...extra })

  function recorded(steps: (supervisor: DesktopHostSupervisor, set: (records: { crash?: object, provisional?: object }) => void) => void): HostFailure[] {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    let records: { crash?: object, provisional?: object } = {}
    const failures: HostFailure[] = []
    const supervisor = new DesktopHostSupervisor(() => Promise.resolve(), () => records.crash, () => records.provisional, () => {}, (failure) => { failures.push(failure) })
    steps(supervisor, (next) => { records = next })
    supervisor.dispose()
    vi.restoreAllMocks()
    expect(JSON.stringify(failures)).not.toContain('secret')
    return failures
  }

  it('has the kind, the cause, and the widget of the crash record', () => {
    expect(recorded((supervisor, set) => { supervisor.ready(); set({ crash: crash(1) }); supervisor.failed(died(1), false) }))
      .toEqual([{ place: 'host', failure: 'error', cause: 'TypeError', widget: 'notes', after: 'restart' }])
    expect(recorded((supervisor, set) => { supervisor.ready(); set({ crash: crash(1, { event: 'stall', row: null }) }); supervisor.failed(died(1), false) }))
      .toEqual([{ place: 'host', failure: 'stall', cause: 'other', after: 'restart' }])
  })

  it('does not take the kind from the record of an older Host', () => {
    expect(recorded((supervisor, set) => { supervisor.ready(); set({ crash: crash(1) }); supervisor.failed(died(2, { hostCode: null, hostSignal: 'SIGKILL' }), false) }))
      .toEqual([{ place: 'host', failure: 'exit', cause: 'SIGKILL', after: 'restart' }])
  })

  it('names the widget whose call ended in an abort', () => {
    expect(recorded((supervisor, set) => { supervisor.ready(); set({ provisional: crash(1) }); supervisor.failed(died(1, { hostSignal: 'SIGABRT' }), false) }))
      .toEqual([{ place: 'host', failure: 'exit', cause: 'SIGABRT', widget: 'notes', after: 'restart' }])
  })

  it('records a Host that was never ready, and nothing at a quit', () => {
    expect(recorded((supervisor) => { supervisor.failed(died(1, { hostCode: 1 }), false) })).toEqual([{ place: 'host', failure: 'exit', cause: 'exit-code', after: 'stopped' }])
    expect(recorded((supervisor) => { supervisor.ready(); supervisor.failed(died(1, { hostCode: 1 }), true) })).toEqual([])
  })

  it('says what berberine did after each crash, up to the give-up', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const failures: HostFailure[] = []
    const supervisor = new DesktopHostSupervisor(() => Promise.resolve(), () => undefined, () => undefined, () => {}, (failure) => { failures.push(failure) })
    supervisor.ready()
    for (let pid = 1; pid <= 4; pid += 1) {
      supervisor.failed(died(pid), false)
      supervisor.failed(died(pid), false)
      await vi.runOnlyPendingTimersAsync()
    }
    vi.useRealTimers()
    vi.restoreAllMocks()
    expect(failures.map(({ after }) => after)).toEqual(['restart', 'safe-mode', 'safe-mode', 'stopped'])
  })
})
