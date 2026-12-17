/** The setup window and the first start (first_run.wizard.window, first_run.wizard.first_start), with a fake of Electron. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  const windows: FakeWindow[] = []
  class FakeWindow extends EventEmitter {
    destroyed = false
    visible = false
    minimized = false
    position: [number, number]
    readonly show = vi.fn(() => { this.visible = true })
    readonly focus = vi.fn()
    readonly restore = vi.fn(() => { this.minimized = false })
    readonly setBackgroundColor = vi.fn()
    readonly setPosition = vi.fn((x: number, y: number) => { this.position = [x, y] })
    readonly webContents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler: vi.fn<(handler: () => { action: string }) => void>(),
      loadURL: vi.fn(async (_url: string) => {}),
    })
    constructor(readonly options: { x: number; y: number; width: number; height: number; useContentSize?: boolean }) {
      super()
      this.position = [options.x, options.y]
      windows.push(this)
    }
    /** The title bar of 28 points makes the outer size taller than the page. */
    getBounds() { return { x: this.position[0], y: this.position[1], width: this.options.width, height: this.options.height + 28 } }
    isDestroyed() { return this.destroyed }
    isMinimized() { return this.minimized }
    /** The close button of the operator, or a close of Electron main. */
    close() { this.destroyed = true; this.visible = false; this.emit('closed') }
  }
  const dock = { visible: false, show: vi.fn(async () => { dock.visible = true }), hide: vi.fn(() => { dock.visible = false }) }
  const displays = {
    primary: { workArea: { x: 0, y: 25, width: 1440, height: 875 } },
    second: { workArea: { x: 1440, y: 0, width: 1920, height: 1080 } },
  }
  return { FakeWindow, windows, dock, displays }
})

vi.mock('electron', () => ({
  // skins.main_pages: the window fill reads the active skin, and follows the event updated.
  nativeTheme: { shouldUseDarkColors: false, on: () => {}, removeListener: () => {} },
  BrowserWindow: fake.FakeWindow,
  screen: {
    getPrimaryDisplay: () => fake.displays.primary,
    getDisplayMatching: (bounds: { x: number }) => bounds.x >= 1440 ? fake.displays.second : fake.displays.primary,
  },
}))

const { CLOSE_GRACE_MS, DesktopSetupWindow, isFirstStart, SETUP_HEIGHT, SETUP_URL, SETUP_WIDTH, writeSkipped } = await import('../src/berberine-setup-window.ts')

const folder = (): string => join(mkdtempSync(join(tmpdir(), 'berberine-setup-')), 'berberine')
const readRecord = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))

function make(record: string, icon: { x: number; y: number; width: number; height: number } | null = { x: 1800, y: 0, width: 22, height: 22 }) {
  return new DesktopSetupWindow({ app: { dock: fake.dock } as never, record, iconBounds: () => icon ?? undefined })
}

beforeEach(() => {
  fake.windows.length = 0
  fake.dock.visible = false
  fake.dock.show.mockClear()
  fake.dock.hide.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the setup window (first_run.wizard.window)', () => {
  it('opens one window of 640 by 560 at the center of the display of the icon, on the setup page, with the Dock icon', () => {
    const setup = make(join(folder(), 'first-run.json'))
    setup.open()
    expect(fake.windows).toHaveLength(1)
    const window = fake.windows[0]!
    expect(window.options).toMatchObject({ width: SETUP_WIDTH, height: SETUP_HEIGHT, useContentSize: true, resizable: false })
    expect([SETUP_WIDTH, SETUP_HEIGHT]).toEqual([640, 560])
    expect(window.options).not.toHaveProperty('alwaysOnTop')
    // The second display: 1440 + (1920 - 640) / 2, and (1080 - 588) / 2.
    expect(window.position).toEqual([2080, 246])
    expect(window.webContents.loadURL).toHaveBeenCalledWith(SETUP_URL)
    expect(SETUP_URL).toBe('dsh-app://w-main.widget/widget/setup.html')
    expect(window.visible).toBe(true)
    expect(fake.dock.show).toHaveBeenCalledOnce()
    expect(window.webContents.setWindowOpenHandler.mock.calls[0]![0]()).toEqual({ action: 'deny' })
    const event = { preventDefault: vi.fn() }
    window.webContents.emit('will-navigate', event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    // skins.surfaces: the fill is the card colour of the active skin, the light skin here.
    expect(window.setBackgroundColor).toHaveBeenLastCalledWith('#F4F5F6')
  })

  it('opens on the primary display with no icon', () => {
    make(join(folder(), 'first-run.json'), null).open()
    expect(fake.windows[0]!.position).toEqual([400, 169])
  })

  it('shows the window that exists at a second open', () => {
    const setup = make(join(folder(), 'first-run.json'))
    setup.open()
    const window = fake.windows[0]!
    window.minimized = true
    setup.open()
    expect(fake.windows).toHaveLength(1)
    expect(window.restore).toHaveBeenCalledOnce()
    expect(window.focus).toHaveBeenCalledOnce()
    expect(setup.current).toBe(window)
  })

  it('hides the Dock icon when the window closes, and a next open makes a new window', () => {
    vi.useFakeTimers()
    const setup = make(join(folder(), 'first-run.json'))
    setup.open()
    fake.windows[0]!.close()
    expect(fake.dock.hide).toHaveBeenCalledOnce()
    expect(fake.dock.visible).toBe(false)
    expect(setup.current).toBeUndefined()
    setup.open()
    expect(fake.windows).toHaveLength(2)
  })

  it('writes skipped after a close when the page wrote no record', () => {
    vi.useFakeTimers()
    const record = join(folder(), 'first-run.json')
    const setup = make(record)
    setup.open()
    fake.windows[0]!.close()
    vi.advanceTimersByTime(CLOSE_GRACE_MS - 1)
    expect(existsSync(record)).toBe(false)
    vi.advanceTimersByTime(1)
    expect(readRecord(record)).toMatchObject({ status: 'skipped', step: 'welcome' })
  })

  it('keeps the record of the page after a close', () => {
    vi.useFakeTimers()
    const record = join(folder(), 'first-run.json')
    const setup = make(record)
    setup.open()
    fake.windows[0]!.close()
    mkdirSync(join(record, '..'), { recursive: true })
    writeFileSync(record, JSON.stringify({ status: 'done', step: 'done', at: 1 }))
    vi.advanceTimersByTime(CLOSE_GRACE_MS)
    expect(readRecord(record)).toEqual({ status: 'done', step: 'done', at: 1 })
  })
})

describe('the first start (first_run.wizard.first_start)', () => {
  it('is a first start with no record and no old marker, and writes nothing', () => {
    const dir = folder()
    expect(isFirstStart(dir, {})).toBe(true)
    expect(existsSync(join(dir, 'first-run.json'))).toBe(false)
  })

  it('is not a first start with a record, also a record that does not parse', () => {
    const dir = folder()
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'first-run.json'), '{')
    expect(isFirstStart(dir, {})).toBe(false)
    expect(readFileSync(join(dir, 'first-run.json'), 'utf8')).toBe('{')
  })

  it('writes skipped for a home with the old marker and no record', () => {
    const dir = folder()
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'connect-seen'), '')
    expect(isFirstStart(dir, {})).toBe(false)
    expect(readRecord(join(dir, 'first-run.json'))).toMatchObject({ status: 'skipped', step: 'welcome' })
  })

  it('does nothing with BERBERINE_FIRST_RUN=off', () => {
    const dir = folder()
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'connect-seen'), '')
    expect(isFirstStart(dir, { BERBERINE_FIRST_RUN: 'off' })).toBe(false)
    expect(existsSync(join(dir, 'first-run.json'))).toBe(false)
    expect(isFirstStart(folder(), { BERBERINE_FIRST_RUN: 'off' })).toBe(false)
  })

  it('never replaces a record, and leaves no temporary file', () => {
    const dir = folder()
    const record = join(dir, 'first-run.json')
    expect(writeSkipped(record)).toBe(true)
    const first = readFileSync(record, 'utf8')
    expect(writeSkipped(record, 'pick')).toBe(false)
    expect(readFileSync(record, 'utf8')).toBe(first)
    expect(readFileSync(record, 'utf8')).not.toContain('pick')
    expect(readdirSync(dir)).toEqual(['first-run.json'])
  })
})
