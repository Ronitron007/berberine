import { afterEach, describe, expect, it, vi } from 'vitest'

const {
  DesktopShortcuts, DEFAULT_KEYS, RECORD_LIMIT_MS, acceleratorOf, bindingOf, bringAllToFront, minimiseAll, parseAccelerator,
  parseShortcutFile, parseShortcutsRequest,
} = await import('../src/berberine-shortcuts.ts')

function registry(refused: string[] = []) {
  const keys = new Map<string, () => void>()
  const held = new Set(refused)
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

interface SetupOptions { refused?: string[]; platform?: NodeJS.Platform; write?: (text: string) => Promise<void> }

function setup(initial: string | null = null, options: SetupOptions = {}) {
  const shortcut = registry(options.refused)
  let file = initial
  const writes: string[] = []
  const actions = { front: vi.fn(), minimise: vi.fn(), next: vi.fn(), back: vi.fn() }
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
    expect(parseShortcutFile(null)).toEqual({ keys: { front: undefined, minimise: undefined, switcher: undefined }, rest: {} })
    expect(parseShortcutFile('{"front":null,"minimise":"Control+Command+K","later":1}'))
      .toEqual({ keys: { front: null, minimise: 'Control+Command+K', switcher: undefined }, rest: { later: 1 } })
    expect(parseShortcutFile('{')).toHaveProperty('error')
    expect(parseShortcutFile('[]')).toHaveProperty('error')
    expect(parseShortcutFile('{"front":"Alt+K"}')).toHaveProperty('error')
    expect(parseShortcutFile('{"front":"Control+Alt+Command+M"}')).toHaveProperty('error')
    expect(parseShortcutFile('{"switcher":"Control+Command+K"}')).toHaveProperty('error')
    expect(parseShortcutFile('{"front":"Control+Command+Left","switcher":"Control+Command+Right"}')).toHaveProperty('error')
  })
})

describe('switcher.settings: the keys of Switch widgets', () => {
  const NEXT = 'Control+Alt+Right'
  const BACK = 'Control+Alt+Left'
  const arrow = (mods: Parameters<typeof key>[1]) => key('ArrowRight', mods)

  it('has one row with the next key, and a change moves both keys', async () => {
    const { shortcuts, shortcut, actions, file } = setup()
    const first = await shortcuts.answer({ op: 'get' })
    expect(first.ok && first.state.available && first.state.rows[2])
      .toEqual({ id: 'switcher', name: 'Switch widgets', accelerator: NEXT, keys: ['⌃', '⌥', '→'], status: 'on', isDefault: true })
    expect(await shortcuts.answer({ op: 'set', id: 'switcher', key: arrow({ control: true, meta: true }) })).toMatchObject({ ok: true })
    expect([NEXT, BACK].map(shortcut.isRegistered)).toEqual([false, false])
    shortcut.keys.get('Control+Command+Right')?.()
    shortcut.keys.get('Control+Command+Left')?.()
    expect([actions.next.mock.calls.length, actions.back.mock.calls.length]).toEqual([1, 1])
    expect(JSON.parse(file()!)).toEqual({ switcher: 'Control+Command+Right' })
  })

  it('refuses a next key with no → (needs-right-arrow)', async () => {
    const { shortcuts, shortcut, writes } = setup()
    for (const code of ['KeyK', 'ArrowLeft']) {
      expect(await shortcuts.answer({ op: 'set', id: 'switcher', key: key(code, { control: true, meta: true }) })).toMatchObject({ ok: false, code: 'needs-right-arrow' })
    }
    expect(shortcut.isRegistered(NEXT)).toBe(true)
    expect(writes).toEqual([])
  })

  it('refuses a key of another shortcut for the next key and for the back key (same-key)', async () => {
    const { shortcuts } = setup()
    expect(await shortcuts.answer({ op: 'set', id: 'front', key: key('ArrowLeft', { control: true, alt: true }) })).toMatchObject({ ok: false, code: 'same-key', message: '⌃⌥← is a key of Switch widgets' })
    expect(await shortcuts.answer({ op: 'set', id: 'minimise', key: key('ArrowLeft', { control: true, meta: true }) })).toMatchObject({ ok: true })
    expect(await shortcuts.answer({ op: 'set', id: 'switcher', key: arrow({ control: true, meta: true }) })).toMatchObject({ ok: false, code: 'same-key', message: '⌃⌘← is a key of Minimise all' })
  })

  it('Turn off removes both keys, and Reset registers both again', async () => {
    const { shortcuts, shortcut, file } = setup()
    await shortcuts.answer({ op: 'off', id: 'switcher' })
    expect([NEXT, BACK].map(shortcut.isRegistered)).toEqual([false, false])
    expect(JSON.parse(file()!)).toEqual({ switcher: null })
    await shortcuts.answer({ op: 'reset', id: 'switcher' })
    expect([NEXT, BACK].map(shortcut.isRegistered)).toEqual([true, true])
    expect(JSON.parse(file()!)).toEqual({})
  })

  it('keeps both old keys and registers neither new key when the write fails', async () => {
    const { shortcuts, shortcut } = setup(null, { write: () => Promise.reject(new Error('disk full')) })
    expect(await shortcuts.answer({ op: 'set', id: 'switcher', key: arrow({ control: true, meta: true }) })).toMatchObject({ ok: false, code: 'write-failed' })
    expect([NEXT, BACK, 'Control+Command+Right', 'Control+Command+Left'].map(shortcut.isRegistered)).toEqual([true, true, false, false])
  })

  it('gives its keys to another shortcut after Turn off', async () => {
    const { shortcuts, shortcut, actions } = setup()
    await shortcuts.answer({ op: 'off', id: 'switcher' })
    expect(await shortcuts.answer({ op: 'set', id: 'front', key: key('ArrowLeft', { control: true, alt: true }) })).toMatchObject({ ok: true })
    shortcut.keys.get(BACK)?.()
    expect([actions.front.mock.calls.length, actions.back.mock.calls.length]).toEqual([1, 0])
  })

  it('registers none of its keys when macOS refuses the back key', async () => {
    const { shortcuts, shortcut } = setup(null, { refused: [BACK] })
    expect(shortcut.isRegistered(NEXT)).toBe(false)
    const state = await shortcuts.answer({ op: 'get' })
    expect(state.ok && state.state.available && state.state.rows[2]).toMatchObject({ id: 'switcher', status: 'refused', accelerator: NEXT })
  })

  it('keeps a key that another shortcut had before the switcher came', async () => {
    const { shortcuts, shortcut, actions } = setup(`{"front":"${NEXT}"}`)
    shortcut.keys.get(NEXT)?.()
    expect(actions.front).toHaveBeenCalledTimes(1)
    const state = await shortcuts.answer({ op: 'get' })
    expect(state.ok && state.state.available && state.state.rows.map(row => row.status)).toEqual(['on', 'on', 'refused'])
    expect(state.ok && state.state.available && state.state.fileError).toBeUndefined()
  })
})

describe('DesktopShortcuts', () => {
  it('registers each default key at the start, and each key runs its action', () => {
    const { shortcut, actions } = setup()
    expect([...shortcut.keys.keys()]).toEqual([DEFAULT_KEYS.front, DEFAULT_KEYS.minimise, 'Control+Alt+Right', 'Control+Alt+Left'])
    shortcut.keys.get(DEFAULT_KEYS.minimise)?.()
    expect(actions.minimise).toHaveBeenCalledTimes(1)
    expect(actions.front).not.toHaveBeenCalled()
  })

  it('shows a stored key that macOS refuses as refused, and a change gives it a new key', async () => {
    const { shortcuts, shortcut } = setup(null, { refused: [DEFAULT_KEYS.front] })
    const first = await shortcuts.answer({ op: 'get' })
    expect(first.ok && first.state.available && first.state.rows[0]).toMatchObject({ id: 'front', status: 'refused', accelerator: DEFAULT_KEYS.front })
    const changed = await shortcuts.answer({ op: 'set', id: 'front', key: hyper('KeyK') })
    expect(changed.ok && changed.state.available && changed.state.rows[0]).toMatchObject({ status: 'on', accelerator: 'Control+Alt+Command+K' })
    expect(shortcut.isRegistered('Control+Alt+Command+K')).toBe(true)
  })

  it('keeps the old key when macOS refuses the new key (refused)', async () => {
    const { shortcuts, shortcut, writes } = setup(null, { refused: ['Control+Alt+Command+J'] })
    const answer = await shortcuts.answer({ op: 'set', id: 'minimise', key: hyper('KeyJ') })
    expect(answer).toMatchObject({ ok: false, code: 'refused' })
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

  it.each(['before', 'during'])('keeps a new key when the switcher opens %s the write and closes in it', async (opens) => {
    let written = () => {}
    const { shortcut, shortcuts, actions } = setup(null, { write: () => new Promise((resolve) => { written = resolve }) })
    if (opens === 'before') shortcuts.holdForSwitcher(true)
    const answer = shortcuts.answer({ op: 'set', id: 'front', key: key('ArrowDown', { control: true, alt: true }) })
    await vi.waitFor(() => { expect(shortcut.keys.has('Control+Alt+Down')).toBe(true) })
    shortcuts.holdForSwitcher(true)
    shortcuts.holdForSwitcher(false)
    written()
    expect(await answer).toMatchObject({ ok: true })
    shortcut.keys.get('Control+Alt+Down')?.()
    expect(actions.front).toHaveBeenCalledTimes(1)
    expect([...shortcut.keys.keys()].sort()).toEqual(['Control+Alt+Command+M', 'Control+Alt+Down', 'Control+Alt+Left', 'Control+Alt+Right'])
    shortcuts.holdForSwitcher(true)
    expect([...shortcut.keys.keys()].sort()).toEqual(['Control+Alt+Down', 'Control+Alt+Up'])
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

function widgetWindows() {
  const shown = fakeWindow(true)
  const chip = fakeWindow(false)
  const loading = fakeWindow(false)
  const minimised: string[] = []
  const windows = {
    windows: [
      { slug: 'sample', minimised: false, window: shown },
      { slug: 'chip', minimised: true, window: chip },
      { slug: 'loading', minimised: false, window: loading },
    ],
    minimise: vi.fn((slug: string) => { minimised.push(slug) }),
  }
  return { windows, minimised, shown, chip, loading }
}

describe('the two shortcuts on the widget windows', () => {
  it('Minimise all minimises only each window that is not minimised', () => {
    const { windows, minimised } = widgetWindows()
    minimiseAll(windows)
    expect(minimised).toEqual(['sample', 'loading'])
  })

  it('Bring all to front orders only each visible open window to the front, with no focus', () => {
    const { windows, shown, chip, loading } = widgetWindows()
    bringAllToFront(windows)
    expect(shown.showInactive).toHaveBeenCalledTimes(1)
    for (const other of [chip, loading]) expect(other.showInactive).not.toHaveBeenCalled()
    for (const window of [shown, chip, loading]) {
      expect(window.show).not.toHaveBeenCalled()
      expect(window.focus).not.toHaveBeenCalled()
    }
    expect(windows.minimise).not.toHaveBeenCalled()
  })
})
