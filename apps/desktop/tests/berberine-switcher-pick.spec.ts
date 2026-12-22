/**
 * A pick of the widget switcher through the windows of Electron main (`switcher.pick` in docs/specs/switcher.md), with
 * fakes of Electron and of the Host: the dock path writes `minimised` false, the path of `frontWindow` writes nothing,
 * and Escape gives the focus back. The last window that takes the focus keeps it, and its page has the keys.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fake } from './helpers/switcher-electron.ts'

vi.mock('electron', async () => (await import('./helpers/switcher-electron.ts')).electron)
vi.mock('../src/berberine-window-bar.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/berberine-window-bar.ts')>(),
  WidgetWindowBars: class {
    attach() { return { setState: () => {} } }
    watch() {}
    stop() {}
    dragging() { return false }
    cursorPoint() { return { x: 10, y: 10 } }
  },
}))
// The dock has its own spec (berberine-dock.spec.ts).
vi.mock('../src/berberine-dock.ts', () => ({ WidgetDock: class { setItems() {} stop() {} } }))

const { WIDGET_SWITCHER_IPC } = await import('../src/berberine-switcher-protocol.ts')
const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')

type FakeWindow = InstanceType<typeof fake.FakeWindow>

beforeEach(() => {
  fake.windows.length = 0
  fake.listeners.clear()
  fake.lateFocus = false
  fake.app.active = true
  fake.app.removeAllListeners()
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a pick through the windows of Electron main', () => {
  const DATA = { layer: 'top', locked: false, width: 320, height: 300, resizable: false, minimised: false, chosen: [] }
  const posts: unknown[] = []
  let windows: InstanceType<typeof DesktopWidgetWindows> | undefined

  beforeEach(() => { posts.length = 0 })
  afterEach(() => {
    windows?.stop()
    windows = undefined
  })

  /** The Host lists `sample` and each slug of `shown` on screen and `docked` in the dock, and stores each POST. */
  async function start(shown: readonly string[] = []) {
    vi.stubGlobal('fetch', async (_url: URL, init: { method?: string; body?: string; signal: AbortSignal }) => {
      if (init.method === 'POST') {
        posts.push(JSON.parse(String(init.body)))
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const hello = {
            type: 'hello', slugs: ['sample', 'docked', ...shown],
            windows: {
              ...Object.fromEntries(shown.map(slug => [slug, DATA])),
              sample: DATA, docked: { ...DATA, minimised: true, minimisedAt: 5 },
            },
            chips: { sample: { title: 'Sample', value: '7' } },
          }
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(hello)}\n\n`))
          init.signal.addEventListener('abort', () => { controller.error(init.signal.reason) })
        },
      })
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
    })
    const appFocus = vi.spyOn(fake.app, 'focus')
    const open = new DesktopWidgetWindows()
    windows = open
    open.setPages({ root: '/profile/berberine-widgets', pages: new Map() })
    open.hostReady('http://127.0.0.1:1', 'cookie')
    await vi.waitFor(() => { expect(fake.windows.filter(window => window.visible)).toHaveLength(1 + shown.length) })
    const byTitle = (title: string): FakeWindow => fake.windows.find(window => window.options.title === title)!
    open.switcher.prepare()
    const panel = byTitle('berberine switcher')
    const sends: { session: number; items: { slug: string; docked: boolean }[]; selected: number }[] = []
    panel.webContents.send = (_channel: unknown, message: unknown) => { sends.push(message as typeof sends[number]) }
    panel.webContents.emit('did-finish-load')
    const command = (value: unknown): void => {
      fake.listeners.get(WIDGET_SWITCHER_IPC.command)?.({ sender: panel.webContents, senderFrame: panel.webContents.mainFrame }, value)
    }
    return { open, appFocus, sample: byTitle('berberine sample'), docked: byTitle('berberine docked'), byTitle, sends, command }
  }

  it('lists the windows on screen and in the dock, and a release after one press picks the widget of the focus before', async () => {
    const { open, appFocus, sample, docked, sends, command } = await start()
    // The operator used `docked`, minimised it, and then used `sample`.
    open.switcher.order.focused('docked')
    sample.focus()
    open.switcher.press(1)
    expect(sends.at(-1)?.items).toEqual([
      { slug: 'sample', title: 'Sample', value: '7', look: undefined, docked: false },
      { slug: 'docked', title: 'docked', value: '', look: undefined, docked: true },
    ])
    expect(sends.at(-1)?.selected).toBe(1)
    command({ session: sends.at(-1)!.session, pick: true })
    await vi.waitFor(() => { expect(posts).toEqual([{ minimised: false }]) })
    expect(docked.visible, 'the widget leaves the dock').toBe(true)
    expect(docked.focused).toBe(true)
    if (process.platform === 'darwin') expect(appFocus).toHaveBeenCalledWith({ steal: true })
  })

  it('a pick of a widget on screen brings it to the front with the focus and writes nothing', async () => {
    const { open, appFocus, sample, sends, command } = await start()
    // The operator used `sample`, then `docked`, and then another app took the focus.
    sample.focus()
    sample.blur()
    open.switcher.order.focused('docked')
    open.switcher.press(1)
    expect(sends.at(-1)?.items.map(item => item.slug)).toEqual(['docked', 'sample'])
    sample.calls.length = 0
    command({ session: sends.at(-1)!.session, pick: true })
    expect(sample.calls).toEqual(['show', 'focus'])
    expect(sample.focused).toBe(true)
    if (process.platform === 'darwin') expect(appFocus).toHaveBeenCalledWith({ steal: true })
    await new Promise((resolve) => { setTimeout(resolve, 30) })
    expect(posts).toEqual([])
  })

  // A pick does this: the hide of the switcher gives the focus to the widget of before, and then the picked widget takes
  // it. Both `focus` events come after that.
  it('two widgets that take the focus in one turn do not take it from each other again', async () => {
    const { sample, docked } = await start()
    docked.showInactive()
    fake.lateFocus = true
    sample.focus()
    docked.focus()
    await new Promise((resolve) => { setTimeout(resolve, 30) })
    expect({ sample: sample.keyCount, docked: docked.keyCount }).toEqual({ sample: 1, docked: 1 })
    expect(docked.focused).toBe(true)
    expect(docked.page?.webContents.isFocused(), 'the page has the keys').toBe(true)
  })

  it('a click on another widget while the switcher is open gives that widget the focus', async () => {
    const { open, sample, docked } = await start()
    docked.showInactive()
    sample.focus()
    open.switcher.press(1)
    expect(open.switcher.isOpen).toBe(true)
    fake.lateFocus = true
    docked.focus()
    await new Promise((resolve) => { setTimeout(resolve, 30) })
    expect(open.switcher.isOpen).toBe(false)
    expect({ sample: sample.focused, docked: docked.focused }).toEqual({ sample: false, docked: true })
    expect(posts).toEqual([])
  })

  it('Escape gives the focus back to the widget that had it', async () => {
    const { open, sample, sends, command } = await start()
    sample.focus()
    open.switcher.press(1)
    expect(sample.focused).toBe(false)
    command({ session: sends.at(-1)!.session, close: true })
    expect(sample.focused).toBe(true)
    await new Promise((resolve) => { setTimeout(resolve, 30) })
    expect(posts).toEqual([])
  })

  // activation_takes_pick_focus: another app is in front, and the picked widget is on another desktop. The activation of
  // berberine ends in a later turn, and macOS then gives the keys to a widget on the desktop that it leaves.
  describe.runIf(process.platform === 'darwin')('with another app in front and a widget on the desktop in front', () => {
    const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 30) })

    /** Another app is in front. An activation gives the keys to `here`, as macOS does. */
    async function away() {
      const started = await start(['here'])
      const { open, byTitle } = started
      const here = byTitle('berberine here')
      for (const slug of ['here', 'docked', 'sample']) open.switcher.order.focused(slug)
      fake.lateFocus = true
      const leave = (): void => {
        for (const window of fake.windows) window.blur()
        fake.app.active = false
      }
      const activate = (): void => {
        here.makeKey()
        fake.app.active = true
        fake.app.emit('did-become-active')
      }
      leave()
      started.appFocus.mockImplementation(() => { if (!fake.app.active) setImmediate(activate) })
      return { ...started, here, leave, activate }
    }

    it.each([{ slug: 'docked', path: 'the dock' }, { slug: 'sample', path: 'the screen' }])('a pick from $path keeps the focus', async ({ slug }) => {
      const { open, byTitle, here, sends, command } = await away()
      open.switcher.press(1)
      command({ session: sends.at(-1)!.session, pick: slug })
      await settle()
      expect({ picked: byTitle(`berberine ${slug}`).focused, here: here.focused }).toEqual({ picked: true, here: false })
    })

    it('the next press goes back to the widget before, not to the widget that the activation focused', async () => {
      const { open, sends, command } = await away()
      open.switcher.press(1)
      command({ session: sends.at(-1)!.session, pick: true })
      await settle()
      open.switcher.press(1)
      expect(sends.at(-1)?.items.map(item => item.slug)).toEqual(['docked', 'sample', 'here'])
    })

    it('an activation long after the pick does not take the focus for the picked widget', async () => {
      const { open, appFocus, docked, here, sends, command, leave, activate } = await away()
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        appFocus.mockImplementation(() => {})
        open.switcher.press(1)
        command({ session: sends.at(-1)!.session, pick: true })
        leave()
        vi.advanceTimersByTime(1000)
        activate()
        expect({ docked: docked.focused, here: here.focused }).toEqual({ docked: false, here: true })
      } finally {
        vi.useRealTimers()
      }
    })
  })
})
