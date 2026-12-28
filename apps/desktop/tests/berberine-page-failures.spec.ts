import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageFailure } from '../src/berberine-failures.ts'

vi.mock('electron', () => ({ BrowserWindow: class {}, Menu: {}, Tray: class {}, WebContentsView: class {}, app: {}, ipcMain: {}, nativeImage: {}, nativeTheme: {}, screen: {} }))
vi.mock('electron-menubar', () => ({ Menubar: class {} }))

const { pageOf, watchPages } = await import('../src/berberine-page-failures.ts')
const { DOCK_URL } = await import('../src/berberine-dock.ts')
const { PANEL_URL } = await import('../src/berberine-menu-bar.ts')
const { widgetUrl } = await import('../src/berberine-origin.ts')
const { SETUP_URL } = await import('../src/berberine-setup-window.ts')
const { SWITCHER_URL } = await import('../src/berberine-switcher.ts')
const { WIDGET_BAR_URL } = await import('../src/berberine-window-bar.ts')

const WIDGET_PAGE = widgetUrl('notes', 'page')
let app: EventEmitter
let failures: PageFailure[]

function open(url: string): EventEmitter {
  const contents = Object.assign(new EventEmitter(), { getURL: () => url })
  app.emit('web-contents-created', {}, contents)
  return contents
}
const say = (contents: EventEmitter, message: string, level = 'error'): void => { contents.emit('console-message', { level, message }) }

beforeEach(() => {
  app = new EventEmitter()
  failures = []
  watchPages(app, (failure) => { failures.push(failure) })
})

describe('the page of a window', () => {
  it.each([
    [DOCK_URL, { part: 'dock' }], [PANEL_URL, { part: 'panel' }], [`${PANEL_URL}#settings`, { part: 'panel' }], [SETUP_URL, { part: 'setup' }], [SWITCHER_URL, { part: 'switcher' }],
    [WIDGET_BAR_URL, { part: 'header' }], [WIDGET_PAGE, { part: 'widget', widget: 'notes' }], [widgetUrl('notes', 'failed'), { part: 'widget', widget: 'notes' }],
    ['dsh-app://app/a-later-feature', { part: 'other' }], ['dsh-app://widget-check/widget/notes/?slug=notes', undefined], ['https://example.com/', undefined], ['', undefined],
  ])('of %s is known', (url, page) => { expect(pageOf(url)).toEqual(page) })
})

describe('a page failure (failures.kinds)', () => {
  it('is recorded for a window with no code of its own', () => {
    open('dsh-app://app/a-later-feature').emit('render-process-gone', {}, { reason: 'oom' })
    expect(failures).toEqual([{ place: 'page', failure: 'gone', cause: 'oom', part: 'other' }])
  })

  it('is each script error that nobody caught, with its class', () => {
    const page = open(WIDGET_PAGE)
    for (const text of ['Uncaught TypeError: secret', 'Uncaught (in promise) RangeError: private words', 'Uncaught SecretError: secret', 'Uncaught secret']) say(page, text)
    say(page, 'secret')
    say(page, 'Uncaught TypeError: secret', 'warning')
    expect(failures.map(({ cause }) => cause)).toEqual(['TypeError', 'RangeError', 'SecretError', 'secret'])
    expect(failures[0]).toEqual({ place: 'page', failure: 'script', cause: 'TypeError', part: 'widget', widget: 'notes' })
  })

  it('is a load of the page itself, and not a replaced load or a frame', () => {
    const page = open('')
    page.emit('did-fail-load', {}, -2, 'ERR_FAILED', WIDGET_PAGE, true)
    page.emit('did-fail-load', {}, -3, 'ERR_ABORTED', WIDGET_PAGE, true)
    page.emit('did-fail-load', {}, -2, 'ERR_FAILED', WIDGET_PAGE, false)
    expect(failures).toEqual([{ place: 'page', failure: 'load', cause: 'ERR_FAILED', part: 'widget', widget: 'notes' }])
  })

  it('is not a page that closes, or one that ends at the quit', () => {
    const page = open(WIDGET_PAGE)
    page.emit('render-process-gone', {}, { reason: 'clean-exit' })
    app.emit('will-quit')
    page.emit('render-process-gone', {}, { reason: 'killed' })
    expect(failures).toEqual([])
  })
})
