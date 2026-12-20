// @vitest-environment jsdom
/**
 * The preload of the header of a widget window on the header page (window_manager.header): the commands of the drag
 * area, the window button, the marks, the more button, a right click, and the menu items, and the state that Electron
 * main sends. The page is the real header page of berberine-window-bar.ts, and ipcRenderer is a fake.
 */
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
/** The data attributes of the bar, as a plain object. */
const dataOf = (element: HTMLElement): Record<string, string | undefined> => Object.fromEntries(Object.entries(element.dataset))
const mouse = (target: Element, type: string, init: MouseEventInit = {}): boolean =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }))

beforeAll(async () => {
  const html = decodeURIComponent(WIDGET_BAR_URL.slice(WIDGET_BAR_URL.indexOf(',') + 1))
  const page = new DOMParser().parseFromString(html, 'text/html')
  document.replaceChild(document.adoptNode(page.documentElement), document.documentElement)
  await import('../src/preload-widget-bar.ts')
  window.dispatchEvent(new Event('DOMContentLoaded'))
})

/** The state message of Electron main, with the base of an unlocked window on top, with the mouse over it. */
const setState = (change: Record<string, unknown> = {}): void => {
  ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', title: 'Sample', watching: false, watcherLabel: '', watcherTip: '', locked: false, menu: false, hover: true, focused: true, ...change })
}

beforeEach(() => {
  // The mouse leaves the header: the mark that kept its place after a click takes no space again.
  at('header').dispatchEvent(new MouseEvent('pointerleave'))
  setState()
  ipc.send.mockClear()
})

describe('the header preload', () => {
  it('shows the title, the mark, the hover, the focus, and the menu that Electron main sends', () => {
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', title: 'Counter', watching: false, watcherLabel: '', watcherTip: '', locked: false, menu: false, hover: true, focused: false })
    const bar = document.querySelector<HTMLElement>('[data-berberine-bar]')!
    expect(at('title').textContent).toBe('Counter')
    expect(dataOf(bar)).toMatchObject({ layer: 'top', menu: 'false', hover: 'true', focused: 'false' })
    expect(at('layer').getAttribute('aria-checked')).toBe('true')
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'normal', title: 'Counter', watching: false, watcherLabel: '', watcherTip: '', locked: false, menu: true, hover: false, focused: true })
    expect(dataOf(bar)).toMatchObject({ layer: 'normal', menu: 'true', hover: 'false', focused: 'true' })
    expect(at('layer').getAttribute('aria-checked')).toBe('false')
    expect(at('more').getAttribute('aria-expanded')).toBe('true')
    expect(bar.dataset.locked).toBe('false')
    // The header has no control that locks a window, and no Lock Position (window_manager.header).
    expect(document.querySelector('[data-bar=lock]')).toBeNull()
    // A bad message changes nothing.
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top' })
    expect(bar.dataset.layer).toBe('normal')
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', title: 'Counter', watching: false, watcherLabel: '', watcherTip: '', locked: false, menu: false, hover: false, focused: false })
  })

  it('minimises at the first click of the window button, and its double click does not reach the drag area', () => {
    mouse(at('window-button'), 'click')
    expect(commands()).toEqual(['minimise'])
    mouse(at('window-button'), 'dblclick')
    expect(commands()).toEqual(['minimise'])
  })

  it('turns Show on All Desktops off with a click on the all-desktops mark', () => {
    mouse(at('layer-mark'), 'click')
    expect(commands()).toEqual(['layer'])
  })

  it('keeps the clicked mark in its place until the mouse leaves, and a second click on it does nothing', () => {
    // A double click on the mark: the first click turns the layer off, and Electron main sends the layer normal.
    mouse(at('layer-mark'), 'click')
    setState({ layer: 'normal' })
    mouse(at('layer-mark'), 'click')
    mouse(at('layer-mark'), 'dblclick')
    // The second click does not reach the drag area, so the window does not minimise.
    expect(commands()).toEqual(['layer'])
    // The mark that keeps its place has data-ghost, so the header draws no label for it (berberine-window-tips.ts).
    expect(at('layer-mark').dataset.ghost).toBeDefined()
    // The mouse leaves the window: the mark takes no space again. The preload never adds a native tooltip.
    setState({ layer: 'normal', hover: false })
    expect(at('layer-mark').dataset.ghost).toBeUndefined()
    expect(at('layer-mark').hasAttribute('title')).toBe(false)
  })

  it('ends the place of the clicked mark when the mouse leaves the header', () => {
    mouse(at('layer-mark'), 'click')
    setState({ layer: 'normal' })
    at('header').dispatchEvent(new MouseEvent('pointerleave'))
    expect(at('layer-mark').dataset.ghost).toBeUndefined()
  })

  it('takes a click on the mark at once when an agent turns the layer top again while the mouse is on the header', () => {
    mouse(at('layer-mark'), 'click')
    // The second click of a double click comes before the state of the first click: it does nothing.
    mouse(at('layer-mark'), 'click')
    setState({ layer: 'normal' })
    expect(commands()).toEqual(['layer'])
    // An agent sets the layer top again: the mark shows with its label, and its click turns the layer off again at once.
    setState({ layer: 'top' })
    expect(at('layer-mark').dataset.ghost).toBeUndefined()
    expect(at('layer-mark').dataset.tip).toMatch(/click to show it only on this desktop/i)
    mouse(at('layer-mark'), 'click')
    // The guard against a double click still holds.
    mouse(at('layer-mark'), 'click')
    mouse(at('layer-mark'), 'dblclick')
    expect(commands()).toEqual(['layer', 'layer'])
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
    // The header takes the right click: no context menu of Chromium.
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

  it('sends one unlock for a click on the lock mark, and nothing more for a double click', () => {
    setState({ locked: true })
    mouse(at('lock-mark'), 'click')
    setState({ locked: false })
    mouse(at('lock-mark'), 'click')
    mouse(at('lock-mark'), 'dblclick')
    // The second click does not reach the drag area, so the window does not minimise, and it does not lock the window.
    expect(commands()).toEqual(['unlock'])
    expect(at('lock-mark').dataset.ghost).toBeDefined()
    // The mouse leaves: the mark takes no space again, keeps its label text, and the all-desktops mark did not change.
    setState({ locked: false, hover: false })
    expect(at('lock-mark').dataset.ghost).toBeUndefined()
    expect(at('lock-mark').dataset.tip).toBe('Position locked. Click to unlock.')
    expect(at('lock-mark').hasAttribute('title')).toBe(false)
    expect(at('layer-mark').dataset.ghost).toBeUndefined()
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
