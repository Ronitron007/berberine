import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { en, resolveDesktopLocale } from '../src/locale.ts'
import { DesktopUpdateDialog, UPDATE_DIALOG_IPC, type UpdateDialogApi, type UpdateDialogOptions, type UpdateDialogView } from '../src/update-dialog.ts'

const PAGE = 'dsh-app://shell/berberine-message.html'

const fixture = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const windows: FakeWindow[] = []
  const displays = [{ id: 1, workArea: { x: 0, y: 30, width: 1500, height: 900 } }, { id: 2, workArea: { x: 1500, y: 0, width: 2000, height: 1200 } }]
  const state = { mouse: 1, failLoad: false }
  class FakeWindow {
    destroyed = false
    bounds = { x: 0, y: 0, width: 360, height: 160 }
    readonly log: string[] = []
    readonly webContents = Object.assign(new EventEmitter(), {
      send: vi.fn(), setWindowOpenHandler: vi.fn(), mainFrame: { url: 'dsh-app://shell/berberine-message.html' }, isDestroyed: () => this.destroyed,
    })
    constructor(readonly options: Record<string, unknown>) { windows.push(this) }
    readonly loadURL = vi.fn(async (_url: string) => { if (state.failLoad) throw new Error('load failed') })
    readonly setAlwaysOnTop = vi.fn()
    readonly setVisibleOnAllWorkspaces = vi.fn()
    setBounds(bounds: FakeWindow['bounds']) { this.bounds = bounds; this.log.push('bounds') }
    getBounds() { return this.bounds }
    show() { this.log.push('show') }
    showInactive() { this.log.push('showInactive') }
    focus() { this.log.push('focus') }
    isDestroyed() { return this.destroyed }
    destroy() { this.destroyed = true; this.webContents.emit('destroyed') }
  }
  return { handlers, windows, displays, state, FakeWindow }
})
vi.mock('electron', () => ({
  BrowserWindow: fixture.FakeWindow,
  nativeTheme: { shouldUseDarkColors: true },
  screen: {
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    getDisplayNearestPoint: () => fixture.displays.find(display => display.id === fixture.state.mouse),
    getDisplayMatching: ({ x }: { x: number }) => fixture.displays[x < 1500 ? 0 : 1],
  },
  ipcMain: {
    handle: (name: string, fn: (...args: unknown[]) => unknown) => fixture.handlers.set(name, fn),
    removeHandler: (name: string) => fixture.handlers.delete(name),
  },
}))

let dialog: DesktopUpdateDialog
const overlay = vi.fn(() => { throw new Error('no overlay') })
beforeEach(() => {
  fixture.state.mouse = 1
  fixture.state.failLoad = false
  fixture.windows.length = 0
  dialog = new DesktopUpdateDialog('preload-update-dialog.cjs', resolveDesktopLocale('en'), { create: overlay }, item => item === 'native:update' ? { x: 900, y: 400 } : undefined)
})
afterEach(() => {
  dialog.dispose()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const show = (options: Partial<UpdateDialogOptions> = {}) => dialog.show(undefined, { message: en.updateCurrent, ...options })
const fromPage = (channel: string, ...args: unknown[]): unknown => {
  const { webContents } = fixture.windows.at(-1)!
  return fixture.handlers.get(channel)!({ sender: webContents, senderFrame: webContents.mainFrame }, ...args)
}
const answer = (index: number): unknown => fromPage(UPDATE_DIALOG_IPC.respond, (fromPage(UPDATE_DIALOG_IPC.status) as UpdateDialogView).revision, index)

it('opens over the widget windows on each Space, and shows with the focus when the page gives its height', async () => {
  const pending = show()
  const window = fixture.windows[0]!
  expect(window.loadURL).toHaveBeenCalledWith(PAGE)
  expect(window.options).toMatchObject({ type: 'panel', show: false, frame: false })
  expect(window.options).not.toHaveProperty('modal')
  expect(window.options).not.toHaveProperty('parent')
  expect(window.setAlwaysOnTop).toHaveBeenCalledWith(true, 'modal-panel')
  expect(window.setVisibleOnAllWorkspaces).toHaveBeenCalledWith(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  expect(window.log).toEqual([])
  fromPage(UPDATE_DIALOG_IPC.resize, 129.4)
  expect(window.log).toEqual(['bounds', 'show', 'focus'])
  expect(window.bounds).toEqual({ x: 570, y: 287, width: 360, height: 130 })
  answer(0)
  expect(await pending).toMatchObject({ response: 0 })
})

it('keeps one window: the answer takes the place of the check, and keeps the top edge and the focus', async () => {
  const check = show({ message: en.updateChecking, buttons: [en.later], cancelId: 0 })
  fromPage(UPDATE_DIALOG_IPC.resize, 130)
  const offer = show({ message: 'New version available: 1.0.3', buttons: [en.updateDownload], cancelId: 1 })
  expect(await check).toMatchObject({ response: 0 })
  fromPage(UPDATE_DIALOG_IPC.resize, 170)
  const window = fixture.windows[0]!
  expect(fixture.windows).toHaveLength(1)
  expect(window.bounds).toEqual({ x: 570, y: 287, width: 360, height: 170 })
  expect(window.log).toEqual(['bounds', 'show', 'focus', 'bounds'])
  answer(0)
  expect(await offer).toMatchObject({ response: 0 })
})

it('comes to the front on the display of the mouse', async () => {
  const pending = show()
  dialog.focus()
  const window = fixture.windows[0]!
  expect(window.log).toEqual([])
  fromPage(UPDATE_DIALOG_IPC.resize, 130)
  window.log.length = 0
  dialog.focus()
  expect(window.log).toEqual(['show', 'focus'])
  fixture.state.mouse = 2
  dialog.focus()
  expect(window.bounds).toMatchObject({ x: 2320, height: 130 })
  dialog.cancel()
  await pending
})

it('opens a quiet card beside the dock with no focus, and the next dialog goes back to the middle', async () => {
  const card = show({ beside: 'native:update', quiet: true })
  fromPage(UPDATE_DIALOG_IPC.resize, 130)
  const window = fixture.windows[0]!
  expect(window.log).toEqual(['bounds', 'showInactive'])
  expect(window.bounds).toEqual({ x: 900, y: 400, width: 360, height: 130 })
  const about = show({ message: 'berberine' })
  await card
  fromPage(UPDATE_DIALOG_IPC.resize, 130)
  expect(window.bounds).toMatchObject({ x: 570 })
  expect(window.log.at(-1)).toBe('focus')
  dialog.cancel()
  await about
})

it('closes the window after the answer, and opens a new one for the next dialog', async () => {
  vi.useFakeTimers()
  const first = show()
  answer(0)
  await first
  await vi.advanceTimersByTimeAsync(150)
  expect(fixture.windows[0]!.destroyed).toBe(true)
  const next = show()
  expect(fixture.windows).toHaveLength(2)
  fixture.windows[1]!.destroy()
  expect(await next).toMatchObject({ response: 0 })
})

it('takes a height only from its own page', async () => {
  const pending = show()
  for (const height of [0, -1, NaN, '120', undefined]) expect(() => fromPage(UPDATE_DIALOG_IPC.resize, height)).toThrow(/invalid dialog height/)
  const { webContents } = fixture.windows[0]!
  const resize = fixture.handlers.get(UPDATE_DIALOG_IPC.resize)!
  expect(() => resize({ sender: webContents, senderFrame: { url: PAGE } }, 120)).toThrow(/unowned/)
  expect(() => resize({ sender: {}, senderFrame: webContents.mainFrame }, 120)).toThrow(/unowned/)
  dialog.cancel()
  await pending
})

it('cancels and writes a warning when the page does not load', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  fixture.state.failLoad = true
  expect(await show({ buttons: [en.updateDownload], cancelId: 1 })).toMatchObject({ response: 1 })
  expect(warn).toHaveBeenCalledOnce()
})

it('gives the height of its content, and Escape closes it', async () => {
  const dom = new JSDOM(readFileSync(new URL('../renderer/berberine-message.html', import.meta.url), 'utf8'), { runScripts: 'outside-only' })
  onTestFinished(() => { dom.window.close() })
  const { document } = dom.window
  const element = document.getElementById('dialog')!
  Object.defineProperty(element, 'offsetHeight', { get: () => document.querySelector('details')!.open ? 300 : 130 })
  const state: UpdateDialogView = { revision: 1, locale: 'en', title: en.updateFailedTitle, message: en.updateCheckFailed, detail: '', buttons: ['OK'], cancelId: 0,
    closeLabel: 'Close', technicalDetails: 'Feed unavailable', technicalDetailsLabel: en.updateTechnicalDetails }
  const api = { status: async () => state, respond: vi.fn(async () => {}), resize: vi.fn(async () => {}), subscribe: () => () => {} } satisfies UpdateDialogApi
  Object.defineProperty(dom.window, 'dshUpdateDialog', { value: api })
  runInContext(readFileSync(new URL('../renderer/update-dialog.js', import.meta.url), 'utf8'), dom.getInternalVMContext())
  await expect.poll(() => api.resize.mock.calls).toEqual([[130]])
  expect(document.getElementById('title')!.textContent).toBe(en.updateCheckFailed)
  expect(document.activeElement).toBe(element)
  document.querySelector('details')!.open = true
  await expect.poll(() => api.resize.mock.calls).toContainEqual([300])
  document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
  expect(api.respond).toHaveBeenCalledExactlyOnceWith(1, 0)
})
