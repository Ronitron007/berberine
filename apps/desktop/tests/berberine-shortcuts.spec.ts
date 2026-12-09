/** The global keys of the widget windows (window_manager.shortcuts), with stubs of globalShortcut, the file, and the windows. */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  WebContentsView: vi.fn(),
  ipcMain: { on: vi.fn() },
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
}))

const {
  DesktopShortcuts, DEFAULT_KEYS, RECORD_LIMIT_MS, acceleratorOf, bindingOf, parseAccelerator, parseShortcutFile, parseShortcutsRequest,
} = await import('../src/berberine-shortcuts.ts')
const { DesktopWidgetWindows } = await import('../src/berberine-windows.ts')

/** A stub of globalShortcut: `taken` holds the keys of another app, and a suspended registry refuses a register. */
function registry(taken: string[] = []) {
  const keys = new Map<string, () => void>()
  const held = new Set(taken)
  let suspended = false
  return {
    keys,
    register: vi.fn((accelerator: string, callback: () => void): boolean => {
      if (suspended || keys.has(accelerator) || held.has(accelerator)) return false
      keys.set(accelerator, callback)
      return true
    }),
    unregister: vi.fn((accelerator: string) => { keys.delete(accelerator) }),
    isRegistered: vi.fn((accelerator: string) => keys.has(accelerator)),
    setSuspended: vi.fn((value: boolean) => { suspended = value }),
    isSuspended: vi.fn(() => suspended),
  }
}

interface SetupOptions { taken?: string[]; platform?: NodeJS.Platform; write?: (text: string) => Promise<void> }

function setup(initial: string | null = null, options: SetupOptions = {}) {
  const shortcut = registry(options.taken)
  let file = initial
  const writes: string[] = []
  const actions = { front: vi.fn(), minimise: vi.fn() }
  const shortcuts = new DesktopShortcuts({
    shortcut,
    platform: options.platform ?? 'darwin',
    file: '/home/berberine/shortcuts.json',
    read: () => file,
    write: options.write ?? (async (text) => { file = text; writes.push(text) }),
    actions,
  })
  shortcuts.start()
  return { shortcut, shortcuts, actions, writes, file: () => file }
}

const key = (code: string, mods: Partial<Record<'control' | 'alt' | 'shift' | 'meta', boolean>>) =>
  ({ code, control: false, alt: false, shift: false, meta: false, ...mods })
const hyper = (code: string) => key(code, { control: true, alt: true, meta: true })

afterEach(() => { vi.useRealTimers() })

describe('the keys', () => {
  it('makes the accelerator of a recorded key, and reads it back', () => {
    expect(acceleratorOf(bindingOf(hyper('KeyB')))).toBe('Control+Alt+Command+B')
    expect(acceleratorOf(bindingOf(key('ArrowUp', { control: true, meta: true })))).toBe('Control+Command+Up')
    expect(acceleratorOf(bindingOf(key('Slash', { meta: true, shift: true })))).toBe('Shift+Command+/')
    for (const accelerator of ['Control+Alt+Command+B', 'Control+Command+Up', 'Shift+Command+/', 'Control+F5', 'Command+Space']) {
      const binding = parseAccelerator(accelerator)
      expect(binding).toBeDefined()
      expect(acceleratorOf(binding!)).toBe(accelerator)
    }
    expect(parseAccelerator('Command+Control+B')).toBeUndefined()
    expect(parseAccelerator('Alt+Shift+K')).toBeUndefined()
  })

  it('refuses a key with only ⌥ and ⇧ (needs-modifier), and a key that is not one key (bad-key)', () => {
    expect(() => bindingOf(key('KeyK', { alt: true, shift: true }))).toThrow(expect.objectContaining({ code: 'needs-modifier' }))
    expect(() => bindingOf(key('KeyK', {}))).toThrow(expect.objectContaining({ code: 'needs-modifier' }))
    expect(() => bindingOf(key('ShiftLeft', { meta: true, shift: true }))).toThrow(expect.objectContaining({ code: 'bad-key' }))
    expect(() => bindingOf(key('Escape', { meta: true }))).toThrow(expect.objectContaining({ code: 'bad-key' }))
    expect(() => bindingOf(key('Numpad1', { meta: true }))).toThrow(expect.objectContaining({ code: 'bad-key' }))
  })

  it('parses the requests of the host at the boundary', () => {
    expect(parseShortcutsRequest({ type: 'berberine-shortcuts', callId: 1, op: 'get' })).toEqual({ op: 'get', callId: 1 })
    expect(parseShortcutsRequest({ type: 'berberine-shortcuts', callId: 2, op: 'set', id: 'front', key: hyper('KeyK') }))
      .toEqual({ op: 'set', id: 'front', key: hyper('KeyK'), callId: 2 })
    expect(parseShortcutsRequest({ type: 'berberine-shortcuts', callId: 3, op: 'set', id: 'front', key: { code: 'KeyK' } })).toBeUndefined()
    expect(parseShortcutsRequest({ type: 'berberine-shortcuts', callId: 4, op: 'off', id: 'other' })).toBeUndefined()
    expect(parseShortcutsRequest({ type: 'berberine-login-item', callId: 5, op: 'get' })).toBeUndefined()
  })
})

describe('the shortcut file', () => {
  it('reads a missing file as the defaults, and refuses a value that this module does not write', () => {
    expect(parseShortcutFile(null)).toEqual({ keys: { front: undefined, minimise: undefined }, rest: {} })
    expect(parseShortcutFile('{"front":null,"minimise":"Control+Command+K","later":1}'))
      .toEqual({ keys: { front: null, minimise: 'Control+Command+K' }, rest: { later: 1 } })
    expect(parseShortcutFile('{')).toHaveProperty('error')
    expect(parseShortcutFile('[]')).toHaveProperty('error')
    expect(parseShortcutFile('{"front":"Alt+K"}')).toHaveProperty('error')
    expect(parseShortcutFile('{"front":"Control+Alt+Command+M"}')).toHaveProperty('error')
  })
})

describe('DesktopShortcuts', () => {
  it('registers both default keys at the start, and each key runs its action', () => {
    const { shortcut, actions } = setup()
    expect([...shortcut.keys.keys()]).toEqual([DEFAULT_KEYS.front, DEFAULT_KEYS.minimise])
    shortcut.keys.get(DEFAULT_KEYS.minimise)?.()
    expect(actions.minimise).toHaveBeenCalledTimes(1)
    expect(actions.front).not.toHaveBeenCalled()
  })

  it('shows a stored key that another app holds as in-use, and a change gives it a new key', async () => {
    const { shortcuts, shortcut } = setup(null, { taken: [DEFAULT_KEYS.front] })
    const first = await shortcuts.answer({ op: 'get' })
    expect(first.ok && first.state.available && first.state.rows[0]).toMatchObject({ id: 'front', status: 'in-use', accelerator: DEFAULT_KEYS.front })
    const changed = await shortcuts.answer({ op: 'set', id: 'front', key: hyper('KeyK') })
    expect(changed.ok && changed.state.available && changed.state.rows[0]).toMatchObject({ status: 'on', accelerator: 'Control+Alt+Command+K' })
    expect(shortcut.isRegistered('Control+Alt+Command+K')).toBe(true)
  })

  it('keeps the old key when another app holds the new key (in-use)', async () => {
    const { shortcuts, shortcut, writes } = setup(null, { taken: ['Control+Alt+Command+J'] })
    const answer = await shortcuts.answer({ op: 'set', id: 'minimise', key: hyper('KeyJ') })
    expect(answer).toMatchObject({ ok: false, code: 'in-use' })
    expect(shortcut.isRegistered(DEFAULT_KEYS.minimise)).toBe(true)
    expect(writes).toEqual([])
  })

  it('refuses the key of the other shortcut (same-key) and a key with only ⌥ and ⇧ (needs-modifier)', async () => {
    const { shortcuts, writes } = setup()
    expect(await shortcuts.answer({ op: 'set', id: 'front', key: hyper('KeyM') })).toMatchObject({ ok: false, code: 'same-key' })
    expect(await shortcuts.answer({ op: 'set', id: 'front', key: key('KeyK', { alt: true, shift: true }) })).toMatchObject({ ok: false, code: 'needs-modifier' })
    expect(writes).toEqual([])
  })

  it('moves a key: the new key registers, the old key goes, and the file has the new key', async () => {
    const { shortcuts, shortcut, file } = setup()
    expect(await shortcuts.answer({ op: 'set', id: 'minimise', key: hyper('KeyK') })).toMatchObject({ ok: true })
    expect(shortcut.isRegistered('Control+Alt+Command+K')).toBe(true)
    expect(shortcut.isRegistered(DEFAULT_KEYS.minimise)).toBe(false)
    expect(JSON.parse(file()!)).toEqual({ minimise: 'Control+Alt+Command+K' })
  })

  it('turns a key off with null in the file, and Reset removes the field and registers the default again', async () => {
    const { shortcuts, shortcut, file } = setup()
    const off = await shortcuts.answer({ op: 'off', id: 'minimise' })
    expect(off.ok && off.state.available && off.state.rows[1]).toMatchObject({ status: 'off', accelerator: null, keys: [] })
    expect(shortcut.isRegistered(DEFAULT_KEYS.minimise)).toBe(false)
    expect(JSON.parse(file()!)).toEqual({ minimise: null })
    expect(await shortcuts.answer({ op: 'reset', id: 'minimise' })).toMatchObject({ ok: true })
    expect(shortcut.isRegistered(DEFAULT_KEYS.minimise)).toBe(true)
    expect(JSON.parse(file()!)).toEqual({})
  })

  it('keeps the keys and the old key when the write fails (write-failed)', async () => {
    const { shortcuts, shortcut } = setup(null, { write: () => Promise.reject(new Error('disk full')) })
    expect(await shortcuts.answer({ op: 'set', id: 'minimise', key: hyper('KeyK') })).toMatchObject({ ok: false, code: 'write-failed' })
    expect(shortcut.isRegistered('Control+Alt+Command+K')).toBe(false)
    expect(shortcut.isRegistered(DEFAULT_KEYS.minimise)).toBe(true)
  })

  it('does not change a file that does not parse: the defaults register, and a change gives bad-file', async () => {
    const { shortcuts, shortcut, writes, file } = setup('{"front": ')
    expect(shortcut.isRegistered(DEFAULT_KEYS.front)).toBe(true)
    expect(shortcut.isRegistered(DEFAULT_KEYS.minimise)).toBe(true)
    expect(await shortcuts.answer({ op: 'set', id: 'front', key: hyper('KeyK') })).toMatchObject({ ok: false, code: 'bad-file' })
    expect(await shortcuts.answer({ op: 'reset', id: 'front' })).toMatchObject({ ok: false, code: 'bad-file' })
    expect(await shortcuts.answer({ op: 'record', id: 'front' })).toMatchObject({ ok: false, code: 'bad-file' })
    const state = await shortcuts.answer({ op: 'get' })
    expect(state.ok && state.state.available && state.state.fileError).toBeTruthy()
    expect(writes).toEqual([])
    expect(file()).toBe('{"front": ')
  })

  it('suspends the keys during a recording, and a new key, Escape, the panel close, and the time limit each resume them', async () => {
    vi.useFakeTimers()
    const { shortcuts, shortcut } = setup()
    const started = await shortcuts.answer({ op: 'record', id: 'minimise' })
    expect(started.ok && started.state.available && started.state.recording).toBe('minimise')
    expect(shortcut.isSuspended()).toBe(true)
    await shortcuts.answer({ op: 'stop-record' })
    expect(shortcut.isSuspended()).toBe(false)

    await shortcuts.answer({ op: 'record', id: 'minimise' })
    shortcuts.panelClosed()
    expect(shortcut.isSuspended()).toBe(false)

    await shortcuts.answer({ op: 'record', id: 'minimise' })
    vi.advanceTimersByTime(RECORD_LIMIT_MS)
    expect(shortcut.isSuspended()).toBe(false)
    const after = await shortcuts.answer({ op: 'get' })
    expect(after.ok && after.state.available && after.state.recording).toBe(null)

    await shortcuts.answer({ op: 'record', id: 'minimise' })
    // A suspended registry refuses a register, so the new key ends the recording first.
    expect(await shortcuts.answer({ op: 'set', id: 'minimise', key: hyper('KeyK') })).toMatchObject({ ok: true })
    expect(shortcut.isSuspended()).toBe(false)
    expect(shortcut.isRegistered('Control+Alt+Command+K')).toBe(true)
  })

  it('registers no key on a platform other than macOS, and refuses each request with platform', async () => {
    const { shortcuts, shortcut } = setup(null, { platform: 'linux' })
    expect(shortcut.register).not.toHaveBeenCalled()
    expect(await shortcuts.answer({ op: 'get' })).toMatchObject({ ok: false, code: 'platform', state: { available: false } })
  })

  it('unregisters each key at the stop', () => {
    const { shortcuts, shortcut } = setup()
    shortcuts.stop()
    expect(shortcut.keys.size).toBe(0)
  })
})

/** A fake widget window: the calls that the two shortcuts can make. */
function fakeWindow(visible: boolean) {
  return {
    isDestroyed: () => false,
    isVisible: () => visible,
    showInactive: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    moveTop: vi.fn(),
  }
}

/** The parts of the windows module that the two shortcuts read. */
interface Shortcutted {
  windows: Map<string, { window: ReturnType<typeof fakeWindow>; shown: boolean }>
  data: Map<string, { minimised: boolean }>
  minimiseChosen(slug: string, minimised: boolean): void
  choose(slug: string, choice: unknown): void
  minimiseAll(): void
  bringAllToFront(): void
}

function widgetWindows() {
  const windows = new DesktopWidgetWindows() as unknown as Shortcutted
  const shown = fakeWindow(true)
  const hidden = fakeWindow(false)
  const chip = fakeWindow(false)
  const loading = fakeWindow(false)
  windows.windows.set('sample', { window: shown, shown: true })
  windows.windows.set('closed', { window: hidden, shown: false })
  windows.windows.set('chip', { window: chip, shown: true })
  windows.windows.set('loading', { window: loading, shown: true })
  windows.data.set('sample', { minimised: false })
  windows.data.set('closed', { minimised: false })
  windows.data.set('chip', { minimised: true })
  windows.data.set('loading', { minimised: false })
  const minimised: string[] = []
  // Minimise all must minimise: a call with false would open a chip.
  const minimiseChosen = vi.fn((slug: string, value: boolean) => { minimised.push(value ? slug : `${slug}:false`) })
  windows.minimiseChosen = minimiseChosen
  // Each write of window data goes through `choose` (window_manager.route).
  const choose = vi.fn()
  windows.choose = choose
  return { windows, minimised, minimiseChosen, choose, shown, hidden, chip, loading }
}

describe('the two shortcuts on the widget windows', () => {
  it('Minimise all minimises only each shown window that is not minimised', () => {
    const { windows, minimised } = widgetWindows()
    windows.minimiseAll()
    expect(minimised).toEqual(['sample', 'loading'])
  })

  it('Bring all to front orders only each visible open window to the front, with no focus', () => {
    const { windows, minimiseChosen, choose, shown, hidden, chip, loading } = widgetWindows()
    windows.bringAllToFront()
    expect(shown.showInactive).toHaveBeenCalledTimes(1)
    for (const other of [hidden, chip, loading]) expect(other.showInactive).not.toHaveBeenCalled()
    for (const window of [shown, hidden, chip, loading]) {
      expect(window.show).not.toHaveBeenCalled()
      expect(window.focus).not.toHaveBeenCalled()
    }
    expect(minimiseChosen).not.toHaveBeenCalled()
    expect(choose).not.toHaveBeenCalled()
  })
})
