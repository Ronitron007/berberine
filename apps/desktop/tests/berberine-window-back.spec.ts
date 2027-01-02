import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  views: [] as FakeView[],
  flips: [] as FakeFlip[],
  receive: undefined as ((event: unknown, value: unknown) => void) | undefined,
  reduced: false,
  shot: { ok: true, png: 'AAAA' } as object,
  flipLoads: true,
  nextId: 1,
}))

interface FakeContents extends EventEmitter {
  id: number
  mainFrame: object
  focused: boolean
  loadURL: ReturnType<typeof vi.fn>
  send: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
}
interface FakeView { bounds: unknown; webContents: FakeContents }
interface FakeFlip { options: Record<string, unknown>; bounds: unknown; shown: boolean; destroyed: boolean; webContents: FakeContents }

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  const contents = (load: () => Promise<void>) => Object.assign(new EventEmitter(), {
    id: fake.nextId++, mainFrame: {}, focused: false,
    loadURL: vi.fn(load), send: vi.fn(), close: vi.fn(),
    setWindowOpenHandler: () => {}, isDestroyed: () => false,
    isFocused() { return this.focused }, focus() { this.focused = true },
  })
  return {
    ipcMain: { on: (_channel: string, listener: typeof fake.receive) => { fake.receive = listener } },
    systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: fake.reduced }) },
    WebContentsView: class {
      bounds: unknown
      webContents = contents(async () => {})
      constructor() { fake.views.push(this as never) }
      setBounds(bounds: unknown) { this.bounds = bounds }
    },
    BrowserWindow: class {
      bounds: unknown
      shown = false
      destroyed = false
      webContents = contents(async () => { if (!fake.flipLoads) throw new Error('no page') })
      constructor(readonly options: Record<string, unknown>) { fake.flips.push(this as never) }
      setBounds(bounds: unknown) { this.bounds = bounds }
      getBounds() { return this.bounds }
      showInactive() { this.shown = true }
      hide() { this.shown = false }
      isDestroyed() { return this.destroyed }
      destroy() { this.destroyed = true }
    },
  }
})
vi.mock('../src/berberine-screenshot.ts', () => ({ captureWidget: async () => fake.shot }))

const { BACK_DEADLINE_MS, WidgetBack } = await import('../src/berberine-window-back.ts')
const { flipRoom } = await import('../src/berberine-flip-stage.ts')
const { FLIP_MS, WIDGET_BACK_IPC, backUrl, isBackPage } = await import('../src/berberine-window-back-protocol.ts')

const PICTURE = 'data:image/png;base64,AAAA'
const PAGE = 'the page of the widget'

function make() {
  const header = { name: 'header' }
  const layers: unknown[] = [PAGE, header]
  const window = Object.assign(new EventEmitter(), {
    size: { width: 320, height: 328 },
    opacity: 1,
    contentView: {
      addChildView: (view: unknown, index?: number) => {
        if (layers.includes(view)) layers.splice(layers.indexOf(view), 1)
        layers.splice(index ?? layers.length, 0, view)
      },
      removeChildView: (view: unknown) => { layers.splice(layers.indexOf(view), 1) },
    },
    setOpacity(value: number) {
      if (this.destroyed) throw new Error('Object has been destroyed')
      this.opacity = value
    },
    destroyed: false,
    isDestroyed() { return this.destroyed },
    isVisible: () => true,
    isFocused: () => true,
    getContentBounds() { return { x: 50, y: 60, ...this.size } },
  })
  const page = { focus: vi.fn() }
  const bar = { view: header, side: 'front', setSide(side: string) { this.side = side }, closeMenuAtPress: vi.fn() }
  const back = new WidgetBack({ slug: 'sample', window: window as never, page: page as never, bar: bar as never }, 'preload.cjs')
  const view = () => fake.views.at(-1)!
  const flip = () => fake.flips.at(-1)!
  const say = async (value: unknown, sender: FakeContents = view().webContents, frame: object = sender.mainFrame) => {
    fake.receive?.({ sender, senderFrame: frame }, value)
    await vi.advanceTimersByTimeAsync(0)
  }
  const turn = async (command: 'ready' | 'done') => {
    await say(command)
    await say('drawn', flip().webContents)
  }
  const openBack = async () => {
    back.open()
    await turn('ready')
    await vi.advanceTimersByTimeAsync(FLIP_MS + 100)
  }
  const atFront = () => ({ layers: [...layers], side: bar.side, opacity: window.opacity })
  return { back, window, page, bar, header, layers, view, flip, say, turn, openBack, atFront, FRONT: { layers: [PAGE, header], side: 'front', opacity: 1 } }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  Object.assign(fake, { reduced: false, shot: { ok: true, png: 'AAAA' }, flipLoads: true })
  fake.views.length = 0
  fake.flips.length = 0
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the back of a widget window (window_manager.back)', () => {
  it('loads the settings under the page, so the widget stays in view until the turn', () => {
    const f = make()
    f.back.open()
    expect(f.view().webContents.loadURL).toHaveBeenCalledWith(backUrl('sample'))
    expect(f.layers).toEqual([f.view(), PAGE, f.header])
    expect(f.view().bounds).toEqual({ x: 0, y: 28, width: 320, height: 300 })
  })

  it('turns two pictures in a see-through window over the page, and hides its own window only when they are drawn', async () => {
    const f = make()
    f.back.open()
    await f.say('ready')
    expect(f.flip().options).toMatchObject({ parent: f.window, transparent: true, focusable: false, hasShadow: false })
    const room = flipRoom({ width: 320, height: 300 })
    expect(f.flip().bounds).toEqual({ x: 50 - room.x, y: 88 - room.y, width: 320 + 2 * room.x, height: 300 + 2 * room.y })
    expect(f.flip().webContents.send.mock.lastCall).toEqual([WIDGET_BACK_IPC.stage, {
      to: 'back', ms: FLIP_MS, front: PICTURE, back: PICTURE, perspective: room.perspective, place: { x: room.x, y: room.y, width: 320, height: 300 },
    }])
    expect([f.flip().shown, f.window.opacity]).toEqual([true, 1])
    await f.say('drawn', f.flip().webContents)
    expect(f.flip().webContents.send.mock.lastCall?.[0]).toBe(WIDGET_BACK_IPC.go)
    await vi.advanceTimersByTimeAsync(FLIP_MS - 1)
    expect(f.window.opacity).toBe(0)
  })

  it('shows its window with the settings on top after the turn, and then puts the see-through window away', async () => {
    const f = make()
    await f.openBack()
    expect(f.atFront()).toEqual({ layers: [PAGE, f.view(), f.header], side: 'back', opacity: 1 })
    expect([f.flip().shown, f.view().webContents.focused]).toEqual([false, true])
  })

  it('turns back at Done, and then ends the settings and gives the page the focus', async () => {
    const f = make()
    await f.openBack()
    await f.turn('done')
    expect(f.window.opacity).toBe(0)
    await vi.advanceTimersByTimeAsync(FLIP_MS + 100)
    expect(f.atFront()).toEqual(f.FRONT)
    expect([f.flip().destroyed, fake.flips.length]).toEqual([true, 1])
    expect(f.view().webContents.close).toHaveBeenCalledTimes(1)
    expect(f.page.focus).toHaveBeenCalledTimes(1)
  })

  it('does not turn twice: a second Settings, and a Done during the turn, do nothing', async () => {
    const f = make()
    f.back.open()
    f.back.open()
    expect(fake.views).toHaveLength(1)
    await f.turn('ready')
    const sent = f.flip().webContents.send.mock.calls.length
    await f.say('done')
    expect(f.flip().webContents.send).toHaveBeenCalledTimes(sent)
  })

  it.each([
    ['with reduced motion', { reduced: true }], ['with no picture', { shot: { ok: false } }], ['when the page of the turn does not load', { flipLoads: false }],
  ])('swaps at once %s, and never hides its window', async (_name, change) => {
    Object.assign(fake, change)
    const f = make()
    f.back.open()
    await f.say('ready')
    expect(f.atFront()).toEqual({ layers: [PAGE, f.view(), f.header], side: 'back', opacity: 1 })
    await f.say('done')
    expect(f.atFront()).toEqual(f.FRONT)
  })

  it('goes back to the widget when a page never answers, ends, or loads again', async () => {
    const silent = make()
    silent.back.open()
    await vi.advanceTimersByTimeAsync(BACK_DEADLINE_MS)
    expect(silent.atFront()).toEqual(silent.FRONT)
    const undrawn = make()
    undrawn.back.open()
    await undrawn.say('ready')
    await vi.advanceTimersByTimeAsync(BACK_DEADLINE_MS)
    expect([undrawn.atFront(), undrawn.flip().destroyed]).toEqual([undrawn.FRONT, true])
    for (const [event, ...args] of [['render-process-gone', {}, { reason: 'crashed' }], ['did-navigate']] as const) {
      const f = make()
      await f.openBack()
      f.view().webContents.emit(event, ...args)
      expect(f.atFront(), event).toEqual(f.FRONT)
    }
  })

  it('shows its window again when the turn is cut off in the middle', async () => {
    for (const cut of [(f: ReturnType<typeof make>) => { f.back.drop() }, (f: ReturnType<typeof make>) => { f.flip().webContents.emit('render-process-gone', {}, { reason: 'crashed' }) }]) {
      const f = make()
      f.back.open()
      await f.turn('ready')
      expect(f.window.opacity).toBe(0)
      cut(f)
      expect([f.atFront(), f.flip().destroyed]).toEqual([f.FRONT, true])
      await vi.advanceTimersByTimeAsync(BACK_DEADLINE_MS)
      expect(f.atFront()).toEqual(f.FRONT)
    }
  })

  it('ends with its window in the middle of a turn, and touches the ended window no more', async () => {
    const f = make()
    f.back.open()
    await f.turn('ready')
    f.window.destroyed = true
    f.window.emit('closed')
    await vi.advanceTimersByTimeAsync(BACK_DEADLINE_MS)
    expect(f.flip().destroyed).toBe(true)
    expect(f.view().webContents.close).toHaveBeenCalledTimes(1)
  })

  it('follows the size of the window', () => {
    const f = make()
    f.back.open()
    f.window.size = { width: 500, height: 400 }
    f.window.emit('resize')
    expect(f.view().bounds).toEqual({ x: 0, y: 28, width: 500, height: 372 })
  })

  it('drops a message from another frame, from the wrong page, and one that it does not know', async () => {
    const f = make()
    f.back.open()
    await f.say('ready', f.view().webContents, {})
    await f.say('open')
    expect(fake.flips).toHaveLength(0)
    await f.say('ready')
    await f.say('drawn')
    expect(f.window.opacity).toBe(1)
  })
})

describe('the room and the addresses of the turn', () => {
  it('gives the turning card the room that its perspective needs', () => {
    for (const size of [{ width: 240, height: 120 }, { width: 2400, height: 1400 }]) {
      const { x, y, perspective } = flipRoom(size)
      for (let degrees = 0; degrees <= 180; degrees += 1) {
        const turned = degrees * Math.PI / 180
        const near = perspective / (perspective - size.width / 2 * Math.sin(turned))
        expect(size.width / 2 * Math.abs(Math.cos(turned)) * near).toBeLessThanOrEqual(size.width / 2 + x)
        expect(size.height / 2 * near).toBeLessThanOrEqual(size.height / 2 + y)
      }
    }
  })

  it('gives the bridge only to the back page', () => {
    expect(isBackPage(backUrl('sample'))).toBe(true)
    for (const url of ['dsh-app://w-sample.widget/widget/back.html?widget=sample', 'dsh-app://w-main.widget/widget/main.html?widget=sample', 'dsh-app://w-main.widget/widget/back.html']) expect(isBackPage(url)).toBe(false)
  })
})
