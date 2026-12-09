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

/** The state message of Electron main, with the base of a window on top, not locked, with the mouse over it. */
const setState = (change: Record<string, unknown> = {}): void => {
  ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', locked: false, title: 'Sample', menu: false, hover: true, focused: true, ...change })
}

beforeEach(() => {
  // The mouse leaves the header: each mark that kept its place after a click takes no space again.
  at('header').dispatchEvent(new MouseEvent('pointerleave'))
  setState()
  ipc.send.mockClear()
})

describe('the header preload', () => {
  it('shows the title, the marks, the hover, the focus, and the menu that Electron main sends', () => {
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', locked: true, title: 'Counter', menu: false, hover: true, focused: false })
    const bar = document.querySelector<HTMLElement>('[data-berberine-bar]')!
    expect(at('title').textContent).toBe('Counter')
    expect(dataOf(bar)).toMatchObject({ layer: 'top', locked: 'true', menu: 'false', hover: 'true', focused: 'false' })
    expect(at('lock').getAttribute('aria-checked')).toBe('true')
    expect(at('layer').getAttribute('aria-checked')).toBe('true')
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'normal', locked: false, title: 'Counter', menu: true, hover: false, focused: true })
    expect(dataOf(bar)).toMatchObject({ layer: 'normal', locked: 'false', menu: 'true', hover: 'false', focused: 'true' })
    expect(at('more').getAttribute('aria-expanded')).toBe('true')
    // A bad message changes nothing.
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top' })
    expect(bar.dataset.layer).toBe('normal')
    ipc.handlers.get(WIDGET_BAR_IPC.state)?.({}, { layer: 'top', locked: false, title: 'Counter', menu: false, hover: false, focused: false })
  })

  it('sends one window-button for each click of the window button, and no minimise for its double click', () => {
    mouse(at('window-button'), 'click')
    mouse(at('window-button'), 'click')
    mouse(at('window-button'), 'dblclick')
    expect(commands()).toEqual(['window-button', 'window-button'])
  })

  it('turns a setting off with a click on its mark: the pin mark sends lock, and the all-desktops mark sends layer', () => {
    setState({ locked: true })
    mouse(at('lock-mark'), 'click')
    mouse(at('layer-mark'), 'click')
    expect(commands()).toEqual(['lock', 'layer'])
  })

  it('keeps a clicked mark in its place with no tooltip until the mouse leaves, and a second click on it does nothing', () => {
    setState({ locked: true })
    // A double click on the pin mark: the first click unlocks, and Electron main sends the state with no lock.
    mouse(at('lock-mark'), 'click')
    setState({ locked: false })
    mouse(at('lock-mark'), 'click')
    mouse(at('lock-mark'), 'dblclick')
    // The second click does not reach the all-desktops mark or the drag area.
    expect(commands()).toEqual(['lock'])
    expect(at('lock-mark').dataset.ghost).toBeDefined()
    expect(at('lock-mark').hasAttribute('title')).toBe(false)
    expect(at('layer-mark').dataset.ghost).toBeUndefined()
    // The mouse leaves the window: the mark takes no space again, and it gets its tooltip back.
    setState({ locked: false, hover: false })
    expect(at('lock-mark').dataset.ghost).toBeUndefined()
    expect(at('lock-mark').getAttribute('title')).toMatch(/click to unlock/i)
  })

  it('takes a click on a mark at once when an agent turns its setting on again while the mouse is on the header', () => {
    setState({ locked: true })
    mouse(at('lock-mark'), 'click')
    // The second click of a double click comes before the state of the unlock: it does nothing.
    mouse(at('lock-mark'), 'click')
    setState({ locked: false })
    expect(commands()).toEqual(['lock'])
    // An agent locks the window again: the mark shows with its tooltip, and its click unlocks again at once.
    setState({ locked: true })
    expect(at('lock-mark').dataset.ghost).toBeUndefined()
    expect(at('lock-mark').getAttribute('title')).toMatch(/click to unlock/i)
    mouse(at('lock-mark'), 'click')
    // The guard against a double click still holds.
    mouse(at('lock-mark'), 'click')
    mouse(at('lock-mark'), 'dblclick')
    expect(commands()).toEqual(['lock', 'lock'])
  })

  it('does not minimise at a double click on the all-desktops mark', () => {
    mouse(at('layer-mark'), 'click')
    setState({ layer: 'normal' })
    mouse(at('layer-mark'), 'click')
    mouse(at('layer-mark'), 'dblclick')
    expect(commands()).toEqual(['layer'])
    // A leave of the header ends the place of the mark too.
    at('header').dispatchEvent(new MouseEvent('pointerleave'))
    expect(at('layer-mark').dataset.ghost).toBeUndefined()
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
    for (const name of ['lock', 'layer', 'reset', 'minimise', 'close']) mouse(at(name), 'click')
    expect(commands()).toEqual(['lock', 'layer', 'reset', 'minimise', 'close'])
  })
})
