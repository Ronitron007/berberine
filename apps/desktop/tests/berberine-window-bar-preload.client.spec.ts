// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const ipc = vi.hoisted(() => ({
  send: vi.fn<(channel: string, command: unknown) => void>(),
  handlers: new Map<string, (event: unknown, value: unknown) => void>(),
}))

vi.mock('electron', () => ({
  ipcRenderer: {
    send: ipc.send,
    on: (channel: string, handler: (event: unknown, value: unknown) => void) => { ipc.handlers.set(channel, handler) },
  },
  BrowserWindow: vi.fn(),
  Menu: { buildFromTemplate: () => ({ popup: () => {} }) },
  WebContentsView: vi.fn(),
  ipcMain: { on: () => {} },
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
}))

const { WIDGET_BAR_URL } = await import('../src/berberine-window-bar.ts')
const { WIDGET_BAR_IPC } = await import('../src/berberine-window-bar-protocol.ts')

const at = (name: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`[data-bar="${name}"]`)
  if (element === null) throw new Error(`the header page has no ${name}`)
  return element
}
const commands = (): unknown[] =>
  ipc.send.mock.calls.filter(([channel]) => channel === WIDGET_BAR_IPC.command).map(([, command]) => command)
const dataOf = (element: HTMLElement): Record<string, string | undefined> => Object.fromEntries(Object.entries(element.dataset))
const mouse = (target: Element, type: string, init: MouseEventInit = {}): boolean =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }))

const shownBefore: boolean[] = []

beforeAll(async () => {
  const html = decodeURIComponent(WIDGET_BAR_URL.slice(WIDGET_BAR_URL.indexOf(',') + 1))
  const page = new DOMParser().parseFromString(html, 'text/html')
  document.replaceChild(document.adoptNode(page.documentElement), document.documentElement)
  await import('../src/preload-widget-bar.ts')
  window.dispatchEvent(new Event('DOMContentLoaded'))
  const bar = document.querySelector<HTMLElement>('[data-berberine-bar]')!
  shownBefore.push(getComputedStyle(bar).display !== 'none')
  setState()
  shownBefore.push(getComputedStyle(bar).display !== 'none')
})

const setState = (change: Record<string, unknown> = {}): void => {
  ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', title: 'Sample', watching: false, watcherLabel: '', watcherTip: '', locked: false, menu: false, hover: true, focused: true, back: false, ...change })
}

beforeEach(() => {
  at('header').dispatchEvent(new MouseEvent('pointerleave'))
  setState()
  ipc.send.mockClear()
})

describe('the header preload', () => {
  it('shows only Done at the right end while the back shows, and sends settings and done', () => {
    const shown = (name: string): boolean => getComputedStyle(at(name)).display !== 'none'
    expect([shown('done'), shown('more')]).toEqual([false, true])
    at('settings').click()
    setState({ back: true })
    expect([shown('done'), shown('more'), shown('layer-mark')]).toEqual([true, false, false])
    at('done').click()
    expect(commands()).toEqual(['settings', 'done'])
  })

  it('sends done at Escape while the back shows, and nothing on the front', () => {
    const escape = (): void => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) }
    escape()
    setState({ back: true })
    escape()
    expect(commands()).toEqual(['done'])
  })

  it('shows the title, the mark, the hover, the focus, and the menu that Electron main sends', () => {
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', title: 'Counter', watching: false, watcherLabel: '', watcherTip: '', locked: false, menu: false, hover: true, focused: false, back: false })
    const bar = document.querySelector<HTMLElement>('[data-berberine-bar]')!
    expect(at('title').textContent).toBe('Counter')
    expect(dataOf(bar)).toMatchObject({ layer: 'top', menu: 'false', hover: 'true', focused: 'false' })
    expect(at('layer').getAttribute('aria-checked')).toBe('true')
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'normal', title: 'Counter', watching: false, watcherLabel: '', watcherTip: '', locked: false, menu: true, hover: false, focused: true, back: false })
    expect(dataOf(bar)).toMatchObject({ layer: 'normal', menu: 'true', hover: 'false', focused: 'true' })
    expect(at('layer').getAttribute('aria-checked')).toBe('false')
    expect(at('more').getAttribute('aria-expanded')).toBe('true')
    expect(bar.dataset.locked).toBe('false')
    expect(document.querySelector('[data-bar=lock]')).toBeNull()
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top' })
    expect(bar.dataset.layer).toBe('normal')
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', title: 'Counter', watching: false, watcherLabel: '', watcherTip: '', locked: false, menu: false, hover: false, focused: false, back: false })
  })

  it('draws nothing before its first state, so an unpinned window never shows the pin of a pinned one', () => {
    expect(shownBefore).toEqual([false, true])
  })

  it('minimises at the first click of the window button, and its double click does not reach the drag area', () => {
    mouse(at('window-button'), 'click')
    expect(commands()).toEqual(['minimise'])
    mouse(at('window-button'), 'dblclick')
    expect(commands()).toEqual(['minimise'])
  })

  it('closes at a click of the close button, and its double click does not reach the drag area', () => {
    mouse(at('close'), 'click')
    mouse(at('close'), 'dblclick')
    expect(commands()).toEqual(['close'])
  })

  const shapes = (): string[] => [...at('layer-mark').querySelectorAll('svg')]
    .filter(shape => getComputedStyle(shape).display !== 'none').map(shape => shape.innerHTML)
  const pin = (): Record<string, unknown> => ({
    shown: getComputedStyle(at('layer-mark')).display !== 'none' && getComputedStyle(at('layer-mark')).opacity !== '0' && shapes().length === 1,
    crossed: shapes().some(shape => shape.includes('m2 2 20 20')),
    label: at('layer-mark').getAttribute('aria-label'),
    says: at('layer-mark').getAttribute('aria-description'),
    tip: at('layer-mark').dataset.tip,
    menu: at('layer').getAttribute('aria-checked'),
  })
  const PINNED = {
    shown: true, crossed: false, label: 'Show only on this desktop', menu: 'true',
    says: 'Shows on all desktops. Click to show it only on this desktop.', tip: 'Shows on all desktops. Click to show it only on this desktop.',
  }
  const UNPINNED = {
    shown: true, crossed: true, label: 'Show on all desktops', menu: 'false',
    says: 'Shows only on this desktop. Click to show it on all desktops.', tip: 'Shows only on this desktop. Click to show it on all desktops.',
  }

  it.each([true, false])('changes the pin to a crossed-out pin while the window is not pinned, and back (hover %s)', (hover) => {
    setState({ layer: 'top', hover })
    expect(pin()).toEqual(PINNED)
    setState({ layer: 'normal', hover })
    expect(pin()).toEqual(UNPINNED)
    setState({ layer: 'top', hover })
    expect(pin()).toEqual(PINNED)
  })

  it('unpins with one click and pins again with the next, while the mouse stays on the pin', () => {
    mouse(at('layer-mark'), 'click')
    setState({ layer: 'normal' })
    expect(pin()).toEqual(UNPINNED)
    mouse(at('layer-mark'), 'click')
    setState({ layer: 'top' })
    expect(pin()).toEqual(PINNED)
    expect(commands()).toEqual(['layer', 'layer'])
  })

  it('does not start a drag or minimise at a double click on the pin', () => {
    mouse(at('layer-mark'), 'pointerdown')
    mouse(at('layer-mark'), 'dblclick')
    expect(commands()).toEqual([])
  })

  it('starts and ends a drag on the drag area, and not on a control, a right click, or a Control-click', () => {
    mouse(at('header'), 'pointerdown')
    mouse(at('header'), 'pointerup')
    mouse(at('end'), 'pointerdown')
    mouse(at('end'), 'pointerup')
    expect(commands()).toEqual(['drag-start', 'drag-end', 'drag-start', 'drag-end'])
    ipc.send.mockClear()
    mouse(at('window-button'), 'pointerdown')
    mouse(at('more'), 'pointerdown')
    mouse(at('layer-mark'), 'pointerdown')
    mouse(at('lock-mark'), 'pointerdown')
    mouse(at('header'), 'pointerdown', { button: 2 })
    mouse(at('header'), 'pointerdown', { ctrlKey: true })
    expect(commands().filter(command => command === 'drag-start')).toEqual([])
  })

  it('asks Electron main to minimise at a double click on the drag area, and not on a control', () => {
    mouse(at('end'), 'dblclick')
    mouse(at('header'), 'dblclick')
    mouse(at('more'), 'dblclick')
    mouse(at('window-button'), 'dblclick')
    expect(commands()).toEqual(['header-double-click', 'header-double-click'])
  })

  it('opens the menu from the more button, a right click, and a Control-click on the header', () => {
    mouse(at('more'), 'click')
    const shown = mouse(at('header'), 'contextmenu', { button: 2 })
    mouse(at('window-button'), 'contextmenu', { ctrlKey: true })
    expect(commands()).toEqual(['more', 'more', 'more'])
    expect(shown).toBe(false)
  })

  it('sends the command of each menu item', () => {
    for (const name of ['layer', 'reset', 'minimise']) mouse(at(name), 'click')
    expect(commands()).toEqual(['layer', 'reset', 'minimise'])
  })
})

describe('the lock mark of the header preload (window_manager.header)', () => {
  const bar = (): HTMLElement => document.querySelector<HTMLElement>('[data-berberine-bar]')!

  it('shows the lock of the window, not the layer, also at rest', () => {
    setState({ layer: 'normal', locked: true, hover: false })
    expect(bar().dataset.locked).toBe('true')
    setState({ layer: 'top', locked: false, hover: false })
    expect(bar().dataset.locked).toBe('false')
    setState({ layer: 'top', locked: true, hover: false })
    expect(bar().dataset.locked).toBe('true')
    expect(at('lock-mark').dataset.tip).toBe('Position locked. Click to unlock.')
    expect(at('lock-mark').hasAttribute('title')).toBe(false)
  })

  it.each(['top', 'normal'])('shows the lock mark while the window is locked, and no lock mark while it is not (layer %s)', (layer) => {
    const display = (): string => getComputedStyle(at('lock-mark')).display
    setState({ layer, locked: false })
    expect(display()).toBe('none')
    setState({ layer, locked: true })
    expect(display()).toBe('flex')
    setState({ layer, locked: false })
    expect(display()).toBe('none')
  })

  it('sends one unlock for a click on the lock mark, and nothing more for a double click', () => {
    setState({ locked: true })
    mouse(at('lock-mark'), 'click')
    setState({ locked: false })
    mouse(at('lock-mark'), 'click')
    mouse(at('lock-mark'), 'dblclick')
    expect(commands()).toEqual(['unlock'])
    expect(at('lock-mark').dataset.ghost).toBeDefined()
    setState({ locked: false, hover: false })
    expect(at('lock-mark').dataset.ghost).toBeUndefined()
    expect(at('lock-mark').dataset.tip).toBe('Position locked. Click to unlock.')
    expect(at('lock-mark').hasAttribute('title')).toBe(false)
  })

  it('takes a click on the lock mark at once when an agent locks the window again while the mouse is on the header', () => {
    setState({ locked: true })
    mouse(at('lock-mark'), 'click')
    setState({ locked: false })
    setState({ locked: true })
    expect(at('lock-mark').dataset.ghost).toBeUndefined()
    mouse(at('lock-mark'), 'click')
    expect(commands()).toEqual(['unlock', 'unlock'])
  })
})
