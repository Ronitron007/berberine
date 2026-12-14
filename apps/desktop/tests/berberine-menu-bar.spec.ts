/** The macOS menu bar and its panel (main_widget.menu_bar, main_widget.panel), with fakes of Electron and electron-menubar. */
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  const trays: FakeTray[] = []
  const menus: Array<{ items: Array<{ label?: string; type?: string; click?: () => void }> }> = []
  class FakeTray extends EventEmitter {
    destroyed = false
    /** The menu of `setContextMenu`. On macOS, a Tray with this menu shows it at a left click and emits no click. */
    menu: unknown = null
    popUps = 0
    readonly destroy = vi.fn(() => { this.destroyed = true })
    readonly setContextMenu = vi.fn((menu: unknown) => { this.menu = menu })
    constructor(readonly image: unknown) { super(); trays.push(this) }
    isDestroyed() { return this.destroyed }
    /** A left click of the operator on macOS. */
    leftClick() {
      if (this.menu === null) this.emit('click')
      else this.popUps += 1
    }
  }
  class FakeWindow extends EventEmitter {
    visible = false
    destroyed = false
    readonly showInactive = vi.fn(() => { this.visible = true })
    readonly focus = vi.fn(() => { fake.focused = this })
    readonly webContents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler: vi.fn<(handler: () => { action: string }) => void>(),
      loadURL: vi.fn(async (_url: string) => {}),
      executeJavaScript: vi.fn(async (_code: string) => true),
    })
    isVisible() { return this.visible }
    isDestroyed() { return this.destroyed }
  }
  const menubars: FakeMenubar[] = []
  class FakeMenubar extends EventEmitter {
    window: FakeWindow | undefined
    /** The clicks of the Tray that toggled the panel, as menubar binds them. */
    toggles = 0
    readonly showWindow = vi.fn(async () => {})
    readonly destroy = vi.fn()
    readonly setContextMenu = vi.fn()
    constructor(readonly app: unknown, readonly options: Record<string, unknown>) {
      super()
      menubars.push(this)
      if (options.tray instanceof FakeTray) options.tray.on('click', () => { this.toggles += 1 })
    }
  }
  const app = { hide: vi.fn(() => { for (const window of windows) window.visible = false }) }
  const windows: FakeWindow[] = []
  const fake = { FakeTray, FakeWindow, FakeMenubar, menubars, trays, menus, app, windows, focused: undefined as FakeWindow | undefined }
  return fake
})

vi.mock('electron', () => ({
  Tray: fake.FakeTray,
  nativeImage: {
    createFromPath: (path: string) => ({ path, isEmpty: () => path === 'missing.png', setTemplateImage: vi.fn() }),
  },
  Menu: {
    buildFromTemplate: (template: Array<{ label?: string; type?: string; click?: () => void }>) => {
      const menu = { items: template }
      fake.menus.push(menu)
      return menu
    },
  },
  BrowserWindow: { getAllWindows: () => fake.windows, getFocusedWindow: () => fake.focused ?? null },
}))
vi.mock('electron-menubar', () => ({ Menubar: fake.FakeMenubar }))

const { DesktopMenuBar, PANEL_CONNECT_TAB_EVENT, PANEL_CRASH_WINDOW_MS, PANEL_DETAIL_EVENT, PANEL_FIRST_TAB_EVENT, PANEL_URL, START_DEADLINE_MS } = await import('../src/berberine-menu-bar.ts')

type Item = { label?: string; type?: string; click?: () => void }

function make(extra: { connectSeen?: string; checkForUpdates?: () => void } = {}) {
  const options = { iconPath: 'trayTemplate.png', about: vi.fn(), quit: vi.fn(), failed: vi.fn<(error: Error) => void>(), attention: vi.fn(), ...extra }
  const bar = new DesktopMenuBar(fake.app as never, options)
  const menubar = fake.menubars.at(-1)!
  return { bar, menubar, options }
}

/** Give the fake menubar its panel, as menubar does before it loads the page. */
function withPanel(menubar: InstanceType<typeof fake.FakeMenubar>) {
  const panel = new fake.FakeWindow()
  menubar.window = panel
  fake.windows.push(panel)
  menubar.emit('before-load')
  return panel
}

beforeEach(() => {
  vi.useFakeTimers()
  fake.menubars.length = 0
  fake.trays.length = 0
  fake.menus.length = 0
  fake.windows.length = 0
  fake.app.hide.mockClear()
  fake.focused = undefined
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the macOS menu bar (main_widget.menu_bar)', () => {
  it('makes a template icon, the menu of the icon, and a panel of 420 by 600 on the page of main', () => {
    const { bar, menubar, options } = make()
    const image = (bar.tray as unknown as { image: { path: string; setTemplateImage: ReturnType<typeof vi.fn> } }).image
    expect(image.path).toBe('trayTemplate.png')
    expect(image.setTemplateImage).toHaveBeenCalledWith(true)
    expect(PANEL_URL).toBe('dsh-app://w-main.widget/widget/main.html?slug=main')
    expect(menubar.options).toMatchObject({
      tray: bar.tray, icon: image, index: PANEL_URL, preloadWindow: true, showDockIcon: true, activateWithApp: false,
      browserWindow: { width: 420, height: 600, resizable: false },
    })
    const items = (bar.contextMenu as unknown as { items: Item[] }).items.filter(item => item.type !== 'separator')
    expect(items.map(item => item.label)).toEqual(['Open berberine', 'About berberine', 'Quit berberine'])
    items[0]!.click!()
    expect(menubar.showWindow).toHaveBeenCalledOnce()
    items[1]!.click!()
    expect(options.about).toHaveBeenCalledOnce()
    items[2]!.click!()
    expect(options.quit).toHaveBeenCalledOnce()
  })

  it('refuses an icon that does not load', () => {
    expect(() => new DesktopMenuBar(fake.app as never, { iconPath: 'missing.png', about: vi.fn(), quit: vi.fn(), failed: vi.fn(), attention: vi.fn() }))
      .toThrow('no icon at missing.png')
  })

  it('reports a failure when menubar does not start in time (menubar_ready_failure_silent)', () => {
    const late = make()
    vi.advanceTimersByTime(START_DEADLINE_MS)
    expect(late.options.failed).toHaveBeenCalledOnce()
    // main_widget.menu_bar.start: `before-load` comes after the click and the menu of the icon. menubar emits `ready`
    // only after a first load that ends, so a first load that fails or stops gives no `ready`.
    const started = make()
    withPanel(started.menubar)
    vi.advanceTimersByTime(START_DEADLINE_MS)
    expect(started.options.failed).not.toHaveBeenCalled()
  })

  it('reports no failure when the renderer of the panel ends during the first load (menu_bar_fatal_on_aborted_first_load)', () => {
    const { menubar, options } = make()
    const panel = withPanel(menubar)
    panel.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect(panel.webContents.loadURL).toHaveBeenCalledWith(PANEL_URL)
    vi.advanceTimersByTime(START_DEADLINE_MS)
    expect(options.failed).not.toHaveBeenCalled()
  })

  it('removes the panel and the icon, and reports no failure after that', () => {
    const { bar, menubar, options } = make()
    bar.dispose()
    expect(menubar.destroy).toHaveBeenCalledOnce()
    expect((bar.tray as unknown as { destroy: ReturnType<typeof vi.fn> }).destroy).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(START_DEADLINE_MS)
    expect(options.failed).not.toHaveBeenCalled()
  })
})

describe('the panel (main_widget.panel)', () => {
  it('denies new windows and navigation', () => {
    const { menubar } = make()
    const panel = withPanel(menubar)
    expect(panel.webContents.setWindowOpenHandler.mock.calls[0]![0]()).toEqual({ action: 'deny' })
    const event = { preventDefault: vi.fn() }
    panel.webContents.emit('will-navigate', event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
  })

  it('gives the keys back after a click closes it, and shows the floating windows again (panel_close_keeps_focus)', () => {
    const { bar, menubar } = make()
    const panel = withPanel(menubar)
    const widget = new fake.FakeWindow()
    const hidden = new fake.FakeWindow()
    fake.windows.push(widget, hidden)
    widget.visible = true
    panel.visible = true
    bar.tray.emit('click')
    panel.visible = false
    menubar.emit('after-hide')
    expect(fake.app.hide).toHaveBeenCalledOnce()
    expect(widget.showInactive).toHaveBeenCalledOnce()
    expect(widget.isVisible()).toBe(true)
    expect(hidden.showInactive).not.toHaveBeenCalled()
    expect(panel.showInactive).not.toHaveBeenCalled()
    // A hide at a loss of focus leaves the focus where it went.
    menubar.emit('after-hide')
    expect(fake.app.hide).toHaveBeenCalledOnce()
  })

  it('gives the keys back to the widget window that had them when the panel opened (panel_close_takes_widget_focus)', () => {
    const { bar, menubar } = make()
    const panel = withPanel(menubar)
    const widget = new fake.FakeWindow()
    fake.windows.push(widget)
    widget.visible = true
    fake.focused = widget
    menubar.emit('show')
    panel.visible = true
    fake.focused = panel
    bar.tray.emit('click')
    panel.visible = false
    menubar.emit('after-hide')
    expect(widget.focus).toHaveBeenCalledOnce()
    expect(fake.app.hide).not.toHaveBeenCalled()
    // The next close by a click with no window of the app in focus before it gives the keys to the app before it.
    fake.focused = undefined
    menubar.emit('show')
    panel.visible = true
    bar.tray.emit('click')
    panel.visible = false
    menubar.emit('after-hide')
    expect(widget.focus).toHaveBeenCalledOnce()
    expect(fake.app.hide).toHaveBeenCalledOnce()
  })

  it('gives the keys to the app before it when the widget window that had them is hidden now', () => {
    const { bar, menubar } = make()
    const panel = withPanel(menubar)
    const widget = new fake.FakeWindow()
    fake.windows.push(widget)
    widget.visible = true
    fake.focused = widget
    menubar.emit('show')
    panel.visible = true
    // The operator hides the widget window in the panel (main_widget.window_state).
    widget.visible = false
    bar.tray.emit('click')
    panel.visible = false
    menubar.emit('after-hide')
    expect(widget.focus).not.toHaveBeenCalled()
    expect(fake.app.hide).toHaveBeenCalledOnce()
    expect(widget.showInactive).not.toHaveBeenCalled()
  })

  it('does not take the keys when a click opens it', () => {
    const { bar, menubar } = make()
    withPanel(menubar)
    bar.tray.emit('click')
    menubar.emit('after-show')
    menubar.emit('after-hide')
    expect(fake.app.hide).not.toHaveBeenCalled()
  })

  it('shows its first tab when a second launch opens it, and keeps the tab at another open (second_launch_keeps_tab)', () => {
    const { bar, menubar } = make()
    const panel = withPanel(menubar)
    bar.open()
    expect(panel.webContents.executeJavaScript).not.toHaveBeenCalled()
    bar.open({ firstTab: true })
    expect(PANEL_FIRST_TAB_EVENT).toBe('berberine-panel-first-tab')
    expect(panel.webContents.executeJavaScript).toHaveBeenCalledOnce()
    expect(panel.webContents.executeJavaScript.mock.calls[0]![0]).toContain(`new Event(${JSON.stringify(PANEL_FIRST_TAB_EVENT)})`)
    expect(menubar.showWindow).toHaveBeenCalledTimes(2)
  })

  it('sends one detail event with the slug as JSON before it shows the panel, for Settings… of a dock item (dock.window.menu)', () => {
    const { bar, menubar } = make()
    const panel = withPanel(menubar)
    const order: string[] = []
    panel.webContents.executeJavaScript.mockImplementation(async () => { order.push('event'); return true })
    menubar.showWindow.mockImplementation(async () => { order.push('show') })
    const run = (slug: string) => {
      bar.open({ detail: slug })
      const events: CustomEvent[] = [], page = { dispatchEvent: (event: CustomEvent) => { events.push(event); return true } }
      expect(new Function('window', `return ${panel.webContents.executeJavaScript.mock.calls.at(-1)![0]}`)(page)).toBe(true)
      return { events: events.map(event => [event.type, event.detail]), page }
    }
    expect([run('canvas-3d').events, order]).toEqual([[[PANEL_DETAIL_EVENT, 'canvas-3d']], ['event', 'show']])
    const quoted = run(`a"); window.x = 1; ("`)
    expect([quoted.events, 'x' in quoted.page]).toEqual([[[PANEL_DETAIL_EVENT, `a"); window.x = 1; ("`]], false])
  })

  it('tells Electron main that the operator looks at the app (session_end_never_resets_on_macos)', () => {
    const { menubar, options } = make()
    const panel = withPanel(menubar)
    menubar.emit('after-show')
    panel.emit('focus')
    expect(options.attention).toHaveBeenCalledTimes(2)
  })

  it('loads its page again after its renderer ends, and fails at a second end in the time window (panel_no_crash_recovery)', () => {
    const { menubar, options } = make()
    const panel = withPanel(menubar)
    panel.webContents.emit('render-process-gone', {}, { reason: 'clean-exit' })
    expect(panel.webContents.loadURL).not.toHaveBeenCalled()
    panel.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect(panel.webContents.loadURL).toHaveBeenCalledWith(PANEL_URL)
    expect(options.failed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(PANEL_CRASH_WINDOW_MS + 1)
    panel.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect(panel.webContents.loadURL).toHaveBeenCalledTimes(2)
    expect(options.failed).not.toHaveBeenCalled()
    panel.webContents.emit('render-process-gone', {}, { reason: 'oom' })
    expect(options.failed).toHaveBeenCalledOnce()
  })
})

describe('the first start (connect.wizard.first_start)', () => {
  const marker = (): string => join(mkdtempSync(join(tmpdir(), 'berberine-menu-bar-')), 'berberine', 'connect-seen')

  it('opens the panel on the Connect tab and writes the marker after the page shows that tab', async () => {
    const file = marker()
    const { menubar } = make({ connectSeen: file })
    const panel = withPanel(menubar)
    panel.visible = true
    panel.webContents.emit('did-finish-load')
    expect(menubar.showWindow).toHaveBeenCalledOnce()
    await vi.waitFor(() => { expect(existsSync(file)).toBe(true) })
    expect(PANEL_CONNECT_TAB_EVENT).toBe('berberine-panel-connect-tab')
    expect(panel.webContents.executeJavaScript.mock.calls[0]![0]).toContain(`new Event(${JSON.stringify(PANEL_CONNECT_TAB_EVENT)})`)
  })

  it('writes no marker while the panel is hidden, and writes it when the panel shows (first_start_seen_while_hidden)', async () => {
    const file = marker()
    const { bar, menubar } = make({ connectSeen: file })
    const panel = withPanel(menubar)
    panel.webContents.emit('did-finish-load')
    await vi.waitFor(() => { expect(panel.webContents.executeJavaScript.mock.calls.length).toBeGreaterThanOrEqual(2) })
    expect(existsSync(file)).toBe(false)
    panel.visible = true
    await vi.waitFor(() => { expect(existsSync(file)).toBe(true) })
    bar.dispose()
  })

  it('writes no marker while the page shows another tab', async () => {
    const file = marker()
    const { bar, menubar } = make({ connectSeen: file })
    const panel = withPanel(menubar)
    panel.visible = true
    panel.webContents.executeJavaScript.mockResolvedValue(false)
    panel.webContents.emit('did-finish-load')
    await vi.waitFor(() => { expect(panel.webContents.executeJavaScript).toHaveBeenCalled() })
    await Promise.resolve()
    expect(existsSync(file)).toBe(false)
    bar.dispose()
  })

  it('starts after the page loads again when the renderer ended during the first load, and starts once', async () => {
    const file = marker()
    const { menubar } = make({ connectSeen: file })
    const panel = withPanel(menubar)
    panel.visible = true
    panel.webContents.emit('render-process-gone', {}, { reason: 'crashed' })
    expect(menubar.showWindow).not.toHaveBeenCalled()
    panel.webContents.emit('did-finish-load')
    panel.webContents.emit('did-finish-load')
    expect(menubar.showWindow).toHaveBeenCalledOnce()
    await vi.waitFor(() => { expect(existsSync(file)).toBe(true) })
  })

  it('opens nothing when the marker exists', () => {
    const file = marker()
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, '')
    const { menubar } = make({ connectSeen: file })
    const panel = withPanel(menubar)
    panel.webContents.emit('did-finish-load')
    expect(menubar.showWindow).not.toHaveBeenCalled()
    expect(panel.webContents.executeJavaScript).not.toHaveBeenCalled()
  })

  it('wires Check for Updates in the context menu and updates its label dynamically', () => {
    const checkForUpdates = vi.fn()
    const { bar } = make({ checkForUpdates })
    const tray = fake.trays.at(-1)!
    const labels = () => fake.menus.at(-1)!.items.filter(i => i.type !== 'separator').map(i => i.label)
    expect(labels()).toEqual(['Open berberine', 'Check for Updates…', 'About berberine', 'Quit berberine'])
    const item = fake.menus.at(-1)!.items.find(i => i.label === 'Check for Updates…')!
    item.click!()
    expect(checkForUpdates).toHaveBeenCalledOnce()
    bar.setUpdateMenuLabel('Restart to Update (v0.3.2)')
    expect(labels()).toEqual(['Open berberine', 'Restart to Update (v0.3.2)', 'About berberine', 'Quit berberine'])
    expect(tray.setContextMenu).not.toHaveBeenCalled()
    bar.dispose()
  })
})

describe('the update label of the menu (packaged_app)', () => {
  it('gives the new menu to menubar, and a left click still toggles the panel (update_label_keeps_click)', () => {
    const { bar, menubar } = make({ checkForUpdates: vi.fn() })
    const tray = fake.trays.at(-1)!
    bar.setUpdateMenuLabel('Update Available…')
    expect(tray.setContextMenu).not.toHaveBeenCalled()
    expect(menubar.setContextMenu).toHaveBeenCalledOnce()
    expect(menubar.setContextMenu).toHaveBeenCalledWith(bar.contextMenu)
    expect(fake.menus.at(-1)!.items.map(item => item.label)).toContain('Update Available…')
    tray.leftClick()
    expect(tray.popUps).toBe(0)
    expect(menubar.toggles).toBe(1)
    bar.dispose()
  })
})
