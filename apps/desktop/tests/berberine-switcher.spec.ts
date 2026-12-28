import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SwitcherWidget, WidgetSwitcherOwner } from '../src/berberine-switcher.ts'
import { fake } from './helpers/switcher-electron.ts'

vi.mock('electron', async () => (await import('./helpers/switcher-electron.ts')).electron)

const {
  FocusOrder, openSelection, stepSelection, switcherLayout, switcherList, SWITCHER_URL, WidgetSwitcher,
} = await import('../src/berberine-switcher.ts')
const { parseSwitcherCommand, parseSwitcherMessage, WIDGET_SWITCHER_IPC } = await import('../src/berberine-switcher-protocol.ts')
const { DesktopShortcuts } = await import('../src/berberine-shortcuts.ts')

const widget = (slug: string, fields: Partial<SwitcherWidget> = {}): SwitcherWidget =>
  ({ slug, title: slug.toUpperCase(), value: '', look: undefined, minimised: false, ...fields })

const slugs = (items: readonly { slug: string }[]): string[] => items.map(item => item.slug)

beforeEach(() => {
  fake.windows.length = 0
  fake.listeners.clear()
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the list of the switcher', () => {
  it('follows the last focus, the latest first, then the widgets with no focus in the order of their opens', () => {
    const order = new FocusOrder()
    for (const slug of ['a', 'b', 'c', 'd']) order.opened(slug)
    order.focused('c')
    order.focused('a')
    const all = ['d', 'c', 'b', 'a'].map(slug => widget(slug))
    expect(slugs(switcherList(all, order))).toEqual(['a', 'c', 'b', 'd'])
    order.focused('c')
    expect(slugs(switcherList(all, order))).toEqual(['c', 'a', 'b', 'd'])
  })

  it('leaves out main, and marks a widget in the dock', () => {
    const order = new FocusOrder()
    for (const slug of ['main', 'a', 'docked']) order.opened(slug)
    order.focused('a')
    order.focused('main')
    const list = switcherList([widget('main'), widget('a'), widget('docked', { minimised: true })], order)
    expect(slugs(list)).toEqual(['a', 'docked'])
    expect(list.map(item => item.docked)).toEqual([false, true])
    expect(list[0]).toEqual({ slug: 'a', title: 'A', value: '', look: undefined, docked: false })
  })
})

describe('the selection', () => {
  it('starts on the second item for the next key, and on the last item for the back key', () => {
    expect(openSelection(3, 1)).toBe(1)
    expect(openSelection(2, 1)).toBe(1)
    expect(openSelection(3, -1)).toBe(2)
    expect(openSelection(1, 1), 'with one item, the selection is on that item').toBe(0)
    expect(openSelection(1, -1)).toBe(0)
  })

  it('wraps at each end', () => {
    expect(stepSelection(2, 3, 1)).toBe(0)
    expect(stepSelection(0, 3, -1)).toBe(2)
    expect(stepSelection(1, 3, 1)).toBe(2)
    expect(stepSelection(1, 3, -1)).toBe(0)
    expect(stepSelection(0, 1, 1)).toBe(0)
  })
})

describe('the place of the switcher', () => {
  const area = { x: 0, y: 25, width: 1440, height: 875 }

  it('is one row in the middle of the work area for up to 8 items, with the caption under the tiles', () => {
    const one = switcherLayout(area, 2)
    expect(one).toEqual({ x: (1440 - 188) / 2, y: 25 + Math.round((875 - 144) / 2), width: 16 + 72 + 12 + 72 + 16, height: 16 + 72 + 40 + 16 })
    expect(switcherLayout(area, 8).width).toBe(32 + 8 * 72 + 7 * 12)
    expect(switcherLayout(area, 8).height).toBe(144)
  })

  it('puts more than 8 items into more rows', () => {
    const many = switcherLayout(area, 9)
    expect(many.width).toBe(32 + 8 * 72 + 7 * 12)
    expect(many.height).toBe(32 + 2 * 72 + 12 + 40)
  })
})

describe('the channel of the switcher', () => {
  it('parses the commands of the page', () => {
    expect(parseSwitcherCommand({ session: 2, step: 1 })).toEqual({ session: 2, step: 1 })
    expect(parseSwitcherCommand({ session: 2, step: -1 })).toEqual({ session: 2, step: -1 })
    expect(parseSwitcherCommand({ session: 2, pick: true })).toEqual({ session: 2, pick: true })
    expect(parseSwitcherCommand({ session: 2, pick: 'sample' })).toEqual({ session: 2, pick: 'sample' })
    expect(parseSwitcherCommand({ session: 2, close: true })).toEqual({ session: 2, close: true })
    for (const bad of [{ step: 1 }, { session: 2, step: 2 }, { session: 2, pick: '' }, { session: 'x', close: true }, { session: 2 }, null]) {
      expect(parseSwitcherCommand(bad)).toBeUndefined()
    }
  })

  it('parses a state message, and drops a message with a bad item or selection', () => {
    const item = { slug: 'a', title: 'A', value: '3', docked: true, look: { icon: { glyph: 'A' }, color: '#112233', foreground: '#FFFFFF' } }
    expect(parseSwitcherMessage({ session: 1, items: [item], selected: 0 })).toEqual({ session: 1, items: [item], selected: 0 })
    expect(parseSwitcherMessage({ session: 1, items: [], selected: 0 })).toEqual({ session: 1, items: [], selected: 0 })
    expect(parseSwitcherMessage({ session: 1, items: [item], selected: 1 })).toBeUndefined()
    expect(parseSwitcherMessage({ session: 1, items: [{ ...item, docked: 'yes' }], selected: 0 })).toBeUndefined()
  })
})

function switcherSetup(widgets: SwitcherWidget[], focused?: string) {
  const owner = {
    widgets: () => widgets,
    focusedSlug: vi.fn(() => focused),
    pick: vi.fn((_slug: string, _docked: boolean) => {}),
    refocus: vi.fn((_slug: string) => {}),
  } satisfies WidgetSwitcherOwner
  const switcher = new WidgetSwitcher(owner, () => ({ x: 10, y: 10 }), '/preload.cjs')
  for (const { slug } of widgets) switcher.order.opened(slug)
  const holds: boolean[] = []
  switcher.setKeyHold((on) => { holds.push(on) })
  switcher.prepare()
  const window = fake.windows.at(-1)!
  const sends: { session: number; items: { slug: string }[]; selected: number }[] = []
  window.webContents.send = (_channel: unknown, message: unknown) => { sends.push(message as typeof sends[number]) }
  window.webContents.emit('did-finish-load')
  const command = (value: unknown, sender: object = window.webContents): void => {
    fake.listeners.get(WIDGET_SWITCHER_IPC.command)?.({ sender, senderFrame: window.webContents.mainFrame }, value)
  }
  const last = () => sends.at(-1)!
  return { owner, switcher, window, holds, sends, command, last }
}

describe('the switcher window', () => {
  it('is one hidden panel that loads the switcher page before the first press', () => {
    const { window } = switcherSetup([widget('a')])
    expect(window.options.type).toBe('panel')
    expect(window.visible).toBe(false)
    expect(window.level).toEqual([true, 'pop-up-menu'])
    expect(SWITCHER_URL).toBe('dsh-app://app/widget/switcher.html')
    expect(window.loads).toEqual([SWITCHER_URL])
  })

  it('opens with the selection on the second item, takes the keys, and holds the global keys while it has them', () => {
    const { switcher, window, holds, last } = switcherSetup([widget('a'), widget('b'), widget('c')])
    switcher.press(1)
    expect(window.calls).toEqual(['show', 'focus'])
    expect(window.visible).toBe(true)
    expect(slugs(last().items)).toEqual(['a', 'b', 'c'])
    expect(last().selected).toBe(1)
    expect(holds).toEqual([true])
    switcher.press(1)
    expect(last().selected).toBe(2)
    switcher.press(1)
    expect(last().selected, 'the selection goes to the other end').toBe(0)
    switcher.press(-1)
    expect(last().selected).toBe(2)
  })

  it('does nothing with no item', () => {
    const { switcher, window, holds } = switcherSetup([])
    switcher.press(1)
    expect(window.visible).toBe(false)
    expect(holds).toEqual([])
  })

  it('moves on the keys of the page, and a release picks the selection', () => {
    const { switcher, owner, window, holds, command, last } = switcherSetup([widget('a'), widget('b', { minimised: true }), widget('c')])
    switcher.press(1)
    const { session } = last()
    command({ session, step: 1 })
    command({ session, step: -1 })
    command({ session, step: 1 })
    expect(last().selected).toBe(2)
    command({ session, pick: true })
    expect(owner.pick).toHaveBeenCalledWith('c', false)
    expect(window.visible).toBe(false)
    expect(holds).toEqual([true, false])
    expect(last().items, 'the page empties for the next open').toEqual([])
    expect(owner.refocus).not.toHaveBeenCalled()
  })

  it('picks a widget in the dock through the dock path', () => {
    const { switcher, owner, command, last } = switcherSetup([widget('a'), widget('b', { minimised: true })])
    switcher.press(1)
    command({ session: last().session, pick: true })
    expect(owner.pick).toHaveBeenCalledWith('b', true)
  })

  it('a click picks its item', () => {
    const { switcher, owner, command, last } = switcherSetup([widget('a'), widget('b'), widget('c')])
    switcher.press(1)
    command({ session: last().session, pick: 'c' })
    expect(owner.pick).toHaveBeenCalledWith('c', false)
  })

  it('Escape closes it with no pick, and the focus goes back to the widget that had it', () => {
    const { switcher, owner, window, command, last } = switcherSetup([widget('a'), widget('b')], 'a')
    switcher.press(1)
    command({ session: last().session, close: true })
    expect(owner.pick).not.toHaveBeenCalled()
    expect(owner.refocus).toHaveBeenCalledWith('a')
    expect(window.visible).toBe(false)
  })

  it('a loss of focus closes it with no pick', () => {
    const { switcher, owner, window, holds } = switcherSetup([widget('a'), widget('b')])
    switcher.press(1)
    window.blur()
    expect(switcher.isOpen).toBe(false)
    expect(window.visible).toBe(false)
    expect(owner.pick).not.toHaveBeenCalled()
    expect(owner.refocus).not.toHaveBeenCalled()
    expect(holds).toEqual([true, false])
  })

  it('a pick of the widget that had the focus changes nothing else', () => {
    const { switcher, owner, command, last } = switcherSetup([widget('a'), widget('b')], 'b')
    switcher.press(1)
    command({ session: last().session, pick: true })
    expect(owner.pick).not.toHaveBeenCalled()
    expect(owner.refocus).toHaveBeenCalledWith('b')
  })

  it('a pick of a widget that went away does nothing, and the switcher closes', () => {
    const widgets = [widget('a'), widget('b')]
    const { switcher, owner, window, command, last } = switcherSetup(widgets)
    switcher.press(1)
    widgets.pop()
    command({ session: last().session, pick: true })
    expect(owner.pick).not.toHaveBeenCalled()
    expect(window.visible).toBe(false)
  })

  it('drops a command of an older open and a command of another sender', () => {
    const { switcher, owner, command, last } = switcherSetup([widget('a'), widget('b'), widget('c')])
    switcher.press(1)
    const old = last().session
    command({ session: old, close: true })
    switcher.press(1)
    command({ session: old, pick: true })
    command({ session: last().session, pick: true }, {})
    expect(owner.pick).not.toHaveBeenCalled()
    expect(switcher.isOpen).toBe(true)
  })
})

function registry() {
  const keys = new Map<string, () => void>()
  let suspended = false
  return {
    keys,
    register: vi.fn((accelerator: string, callback: () => void): boolean => {
      if (suspended || keys.has(accelerator)) return false
      keys.set(accelerator, callback)
      return true
    }),
    unregister: vi.fn((accelerator: string) => { keys.delete(accelerator) }),
    isRegistered: vi.fn((accelerator: string) => keys.has(accelerator)),
    setSuspended: vi.fn((value: boolean) => { suspended = value }),
    isSuspended: vi.fn(() => suspended),
  }
}

describe('the keys of the switcher', () => {
  function keysSetup(file: string | null = null) {
    const shortcut = registry()
    const actions = { front: vi.fn(), minimise: vi.fn(), next: vi.fn(), back: vi.fn() }
    const shortcuts = new DesktopShortcuts({
      shortcut, platform: 'darwin', file: '/home/berberine/shortcuts.json', read: () => file, write: async () => {}, actions,
    })
    shortcuts.start()
    return { shortcut, actions, shortcuts }
  }

  it('registers the next key ⌃⌥→ and the back key ⌃⌥←, and each runs its function', () => {
    const { shortcut, actions, shortcuts } = keysSetup()
    shortcut.keys.get('Control+Alt+Right')?.()
    shortcut.keys.get('Control+Alt+Left')?.()
    expect(actions.next).toHaveBeenCalledTimes(1)
    expect(actions.back).toHaveBeenCalledTimes(1)
    shortcuts.trigger('next')
    expect(actions.next).toHaveBeenCalledTimes(2)
    shortcuts.stop()
    expect(shortcut.keys.size).toBe(0)
  })

  const ALL = ['Control+Alt+Command+B', 'Control+Alt+Command+M', 'Control+Alt+Left', 'Control+Alt+Right']
  const names = (shortcut: ReturnType<typeof registry>) => [...shortcut.keys.keys()].sort()

  it('while the switcher has the keys, only ↓ and ↑ with its modifiers are global, and they do what → and ← do', () => {
    const { shortcut, actions, shortcuts } = keysSetup()
    expect(names(shortcut)).toEqual(ALL)
    shortcuts.holdForSwitcher(true)
    shortcuts.holdForSwitcher(true)
    expect(names(shortcut)).toEqual(['Control+Alt+Down', 'Control+Alt+Up'])
    shortcut.keys.get('Control+Alt+Down')?.()
    shortcut.keys.get('Control+Alt+Down')?.()
    shortcut.keys.get('Control+Alt+Up')?.()
    expect([actions.next.mock.calls.length, actions.back.mock.calls.length]).toEqual([2, 1])
    shortcuts.holdForSwitcher(false)
    shortcuts.holdForSwitcher(false)
    expect(names(shortcut)).toEqual(ALL)
    shortcut.keys.get('Control+Alt+Right')?.()
    expect(actions.next).toHaveBeenCalledTimes(3)
  })

  it('follows the modifiers of the operator, also when ↓ with them is the key of another shortcut', () => {
    const { shortcut, actions, shortcuts } = keysSetup('{"switcher": "Control+Command+Right", "front": "Control+Command+Down"}')
    shortcuts.holdForSwitcher(true)
    expect(names(shortcut)).toEqual(['Control+Command+Down', 'Control+Command+Up'])
    shortcut.keys.get('Control+Command+Down')?.()
    expect([actions.next.mock.calls.length, actions.front.mock.calls.length]).toEqual([1, 0])
    shortcuts.holdForSwitcher(false)
    shortcut.keys.get('Control+Command+Down')?.()
    expect([actions.next.mock.calls.length, actions.front.mock.calls.length]).toEqual([1, 1])
  })

  it('a recording gets each key, and the keys work again after it', async () => {
    const { shortcut, shortcuts } = keysSetup()
    shortcuts.holdForSwitcher(true)
    await shortcuts.answer({ op: 'record', id: 'front' })
    expect([shortcut.isSuspended(), names(shortcut)]).toEqual([true, ALL])
    shortcuts.holdForSwitcher(false)
    shortcuts.holdForSwitcher(true)
    shortcuts.holdForSwitcher(false)
    expect([shortcut.isSuspended(), names(shortcut)], 'the recording still holds the keys').toEqual([true, ALL])
    shortcuts.panelClosed()
    expect(shortcut.isSuspended()).toBe(false)
  })

  it('a change of a key while the switcher is open works after the close, and the old key does not', async () => {
    const { shortcut, shortcuts } = keysSetup()
    shortcuts.holdForSwitcher(true)
    const key = { code: 'ArrowRight', control: true, alt: false, shift: false, meta: true }
    expect(await shortcuts.answer({ op: 'set', id: 'switcher', key })).toMatchObject({ ok: true })
    shortcuts.holdForSwitcher(false)
    expect(names(shortcut)).toEqual(['Control+Alt+Command+B', 'Control+Alt+Command+M', 'Control+Command+Left', 'Control+Command+Right'])
  })

  it('a key that macOS does not give back shows as refused, and a stop leaves no key', async () => {
    const { shortcut, shortcuts } = keysSetup()
    shortcuts.holdForSwitcher(true)
    shortcut.register.mockImplementationOnce(() => false)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    shortcuts.holdForSwitcher(false)
    const answer = await shortcuts.answer({ op: 'get' })
    expect(answer.ok && answer.state.available && answer.state.rows.map(row => row.status)).toEqual(['refused', 'on', 'on'])
    shortcuts.holdForSwitcher(true)
    shortcuts.stop()
    expect(shortcut.keys.size).toBe(0)
  })

  it('registers no key off macOS', () => {
    const shortcut = registry()
    new DesktopShortcuts({
      shortcut, platform: 'linux', file: '/f', read: () => null, write: async () => {},
      actions: { front: vi.fn(), minimise: vi.fn(), next: vi.fn(), back: vi.fn() },
    }).start()
    expect(shortcut.register).not.toHaveBeenCalled()
  })
})
