import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  views: [] as FakeBackView[],
  receive: undefined as ((event: unknown, value: unknown) => void) | undefined,
  reduced: false,
  shot: { ok: true, png: 'AAAA' } as object,
  nextId: 1,
}))

interface FakeBackView {
  bounds: unknown
  webContents: EventEmitter & {
    id: number
    mainFrame: object
    focused: boolean
    loadURL: ReturnType<typeof vi.fn>
    send: ReturnType<typeof vi.fn>
    close: ReturnType<typeof vi.fn>
  }
}

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    ipcMain: { on: (_channel: string, listener: typeof fake.receive) => { fake.receive = listener } },
    systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: fake.reduced }) },
    WebContentsView: class {
      bounds: unknown
      webContents = Object.assign(new EventEmitter(), {
        id: fake.nextId++, mainFrame: {}, focused: false,
        loadURL: vi.fn(async () => {}), send: vi.fn(), close: vi.fn(),
        setWindowOpenHandler: () => {}, isDestroyed: () => false,
        isFocused() { return this.focused }, focus() { this.focused = true },
      })
      constructor() { fake.views.push(this as never) }
      setBackgroundColor() {}
      setBounds(bounds: unknown) { this.bounds = bounds }
    },
  }
})
vi.mock('../src/berberine-screenshot.ts', () => ({ captureWidget: async () => fake.shot }))

const { BACK_DEADLINE_MS, WidgetBack } = await import('../src/berberine-window-back.ts')
const { FLIP_MS, backUrl, isBackPage, parseBackTurn } = await import('../src/berberine-window-back-protocol.ts')

const PICTURE = { ok: true, png: 'AAAA', width: 1, height: 1 }

function make() {
  const shown: unknown[] = []
  const header = { visible: true, setVisible(value: boolean) { this.visible = value } }
  const window = Object.assign(new EventEmitter(), {
    size: { width: 320, height: 328 },
    visible: true,
    contentView: {
      addChildView: (view: unknown) => { if (shown.includes(view)) shown.splice(shown.indexOf(view), 1); shown.push(view) },
      removeChildView: (view: unknown) => { shown.splice(shown.indexOf(view), 1) },
    },
    isDestroyed: () => false,
    isVisible() { return this.visible },
    isFocused: () => true,
    getContentBounds() { return { x: 5, y: 5, ...this.size } },
  })
  const page = { focus: vi.fn() }
  const bar = { view: header, side: 'front', setSide(side: string) { this.side = side }, closeMenuAtPress: vi.fn() }
  const back = new WidgetBack({ slug: 'sample', window: window as never, page: page as never, bar: bar as never }, 'preload.cjs')
  const view = () => fake.views.at(-1)!
  const say = (value: unknown, frame: object = view().webContents.mainFrame) => { fake.receive?.({ sender: view().webContents, senderFrame: frame }, value) }
  const turnTo = async (command: 'ready' | 'done') => {
    say(command)
    await vi.advanceTimersByTimeAsync(0)
  }
  const openBack = async () => {
    back.open()
    await turnTo('ready')
    say('turning')
    await vi.advanceTimersByTimeAsync(FLIP_MS + 100)
  }
  return { back, window, page, bar, header, shown, view, say, turnTo, openBack }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  Object.assign(fake, { reduced: false, shot: PICTURE })
  fake.views.length = 0
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the back of a widget window (window_manager.back)', () => {
  it('turns over with a picture of the page, hides the header for the turn, and brings it back with Done', async () => {
    const f = make()
    f.back.open()
    expect(f.view().webContents.loadURL).toHaveBeenCalledWith(backUrl('sample'))
    expect(f.shown, 'the header stays above the back').toEqual([f.view(), f.header])
    await f.turnTo('ready')
    expect(f.view().webContents.send.mock.lastCall?.[1]).toEqual({ to: 'back', ms: FLIP_MS, image: 'data:image/png;base64,AAAA' })
    expect(f.header.visible).toBe(true)
    f.say('turning')
    await vi.advanceTimersByTimeAsync(FLIP_MS - 1)
    expect(f.header.visible).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    expect([f.header.visible, f.bar.side, f.view().webContents.focused]).toEqual([true, 'back', true])
  })

  it('turns back at Done, and then ends the back and gives the page the focus', async () => {
    const f = make()
    await f.openBack()
    await f.turnTo('done')
    expect(f.view().webContents.send.mock.lastCall?.[1]).toMatchObject({ to: 'front' })
    f.say('turning')
    await vi.advanceTimersByTimeAsync(FLIP_MS - 1)
    expect(f.header.visible).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    expect([f.header.visible, f.bar.side]).toEqual([true, 'front'])
    expect(f.shown).toEqual([f.header])
    expect(f.view().webContents.close).toHaveBeenCalledTimes(1)
    expect(f.page.focus).toHaveBeenCalledTimes(1)
  })

  it('does not turn twice: a second Settings, and a Done during the turn, do nothing', async () => {
    const f = make()
    f.back.open()
    f.back.open()
    expect(fake.views).toHaveLength(1)
    await f.turnTo('ready')
    f.say('turning')
    await f.turnTo('done')
    expect(f.view().webContents.send).toHaveBeenCalledTimes(1)
  })

  it.each([['with reduced motion', true, PICTURE], ['with no picture of the page', false, { ok: false, code: 'capture-failed', message: '' }]])('swaps at once %s, and the header stays', async (_name, reduced, shot) => {
    Object.assign(fake, { reduced, shot })
    const f = make()
    f.back.open()
    await f.turnTo('ready')
    expect(f.view().webContents.send.mock.lastCall?.[1]).toEqual({ to: 'back', ms: 0, image: undefined })
    f.say('turning')
    expect([f.header.visible, f.bar.side]).toEqual([true, 'back'])
  })

  it('goes back to the widget when the settings page never answers, or ends', async () => {
    const silent = make()
    silent.back.open()
    await vi.advanceTimersByTimeAsync(BACK_DEADLINE_MS)
    expect(silent.shown).toEqual([silent.header])
    const ended = make()
    await ended.openBack()
    ended.view().webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect([ended.shown, ended.bar.side, ended.header.visible]).toEqual([[ended.header], 'front', true])
  })

  it('shows the header again when the window goes away in the middle of a turn', async () => {
    const f = make()
    f.back.open()
    await f.turnTo('ready')
    f.say('turning')
    f.back.drop()
    expect([f.header.visible, f.bar.side]).toEqual([true, 'front'])
    await vi.advanceTimersByTimeAsync(BACK_DEADLINE_MS)
    expect(f.shown).toEqual([f.header])
  })

  it('goes back to the widget when the settings page loads again', async () => {
    const f = make()
    f.back.open()
    f.view().webContents.emit('did-navigate')
    expect(f.shown, 'the first load is no failure').toHaveLength(2)
    await f.turnTo('ready')
    f.say('turning')
    await vi.advanceTimersByTimeAsync(FLIP_MS + 100)
    f.view().webContents.emit('did-navigate')
    expect([f.shown, f.bar.side]).toEqual([[f.header], 'front'])
  })

  it('follows the size of the window', () => {
    const f = make()
    f.back.open()
    f.window.size = { width: 500, height: 400 }
    f.window.emit('resize')
    expect(f.view().bounds).toEqual({ x: 0, y: 0, width: 500, height: 400 })
  })

  it('drops a message from another frame, and one that it does not know', async () => {
    const f = make()
    f.back.open()
    f.say('ready', {})
    await f.turnTo('open' as never)
    expect(f.view().webContents.send).not.toHaveBeenCalled()
  })
})

describe('the messages of the back', () => {
  it('gives the bridge only to the back page', () => {
    expect(isBackPage(backUrl('sample'))).toBe(true)
    for (const url of ['dsh-app://w-sample.widget/widget/back.html?widget=sample', 'dsh-app://w-main.widget/widget/main.html?widget=sample', 'dsh-app://w-main.widget/widget/back.html']) expect(isBackPage(url)).toBe(false)
  })

  it('takes only a picture as data, and a real time', () => {
    const turn = { to: 'back', ms: 420, image: 'data:image/png;base64,AA' }
    expect(parseBackTurn(turn)).toEqual(turn)
    for (const change of [{ to: 'side' }, { ms: -1 }, { ms: Number.NaN }, { image: 'https://example.com/a.png' }]) expect(parseBackTurn({ ...turn, ...change })).toBeUndefined()
  })
})
