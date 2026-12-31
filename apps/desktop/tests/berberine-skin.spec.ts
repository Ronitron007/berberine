import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'

const theme = Object.assign(new EventEmitter(), { shouldUseDarkColors: false })

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  Menu: { buildFromTemplate: vi.fn() },
  WebContentsView: vi.fn(),
  ipcMain: { on: vi.fn() },
  nativeTheme: theme,
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
}))

const { barSkinSheet, followSkinFill, SKIN_SOURCE, skinValues, windowFill } = await import('../src/berberine-skin.ts')
const { WIDGET_BAR_URL } = await import('../src/berberine-window-bar.ts')

const source = SKIN_SOURCE
const PAGE = decodeURIComponent(WIDGET_BAR_URL.slice(WIDGET_BAR_URL.indexOf(',') + 1))

function block(text: string): Record<string, string> {
  return Object.fromEntries(text.split(';').map((item) => item.split(':') as [string, string]))
}

function expected(skin: 'light' | 'dark'): Record<string, string> {
  const values = source[skin]
  return {
    '--surface': values['dsw-alias-bg-layer-1']!,
    '--pop': values['dsw-alias-bg-layer-2']!,
    '--fg': values['dsw-alias-label-primary']!,
    '--inverted': values['dsw-alias-label-primary-inverted']!,
    '--secondary': values['dsw-alias-label-secondary']!,
    '--muted': values['dsw-alias-label-tertiary']!,
    '--line': values['dsw-alias-border-l1']!,
    '--success': values['bb-success-text']!,
    '--hover': values['dsw-alias-interactive-bg-hover']!,
  }
}

describe('the header page', () => {
  it('has a light block and a dark block under prefers-color-scheme, with the values of the skin source', () => {
    const light = /^:root\{([^}]*)\}$/m.exec(PAGE)?.[1]
    const dark = /^@media \(prefers-color-scheme: dark\)\{:root\{([^}]*)\}\}$/m.exec(PAGE)?.[1]
    expect(light).toBeDefined()
    expect(dark).toBeDefined()
    expect(block(light!)).toEqual(expected('light'))
    expect(block(dark!)).toEqual(expected('dark'))
    expect(PAGE).toContain(barSkinSheet())
    expect(block(light!)['--surface']).toBe('#F4F5F6')
    expect(block(dark!)['--surface']).toBe('#1A1A1D')
  })

  it('gives the header the card, the menu the popover with a quiet edge, and the tips the text colour as their fill', () => {
    expect(/\[data-bar=header\]\{[^}]*background:var\(--surface\)/.test(PAGE)).toBe(true)
    expect(/\[data-bar=menu\]\{[^}]*background:var\(--pop\);border:1px solid color-mix\(in srgb,var\(--fg\) 14%,transparent\)/.test(PAGE)).toBe(true)
    expect(/\[data-bar=tip\]\{[^}]*background:var\(--fg\);[^}]*color:var\(--inverted\)/.test(PAGE)).toBe(true)
  })

  it('gives the controls of a header with no focus another colour than the controls of a header with the focus', () => {
    const focused = /\[data-bar=window-button\],\[data-bar=more\],\[data-bar=layer-mark\],\[data-bar=lock-mark\]\{[^}]*color:([^;}]+)/.exec(PAGE)?.[1]
    const unfocused = /\[data-focused=false\] \[data-bar=header\] button\{color:([^}]+)\}/.exec(PAGE)?.[1]
    expect(focused).toBe('var(--secondary)')
    expect(unfocused).toBeDefined()
    expect(unfocused).not.toBe(focused)
    expect(unfocused).toBe('color-mix(in srgb,var(--muted) 55%,var(--surface))')
  })

  it('holds no colour value outside the two skin blocks', () => {
    const rest = PAGE.replace(barSkinSheet(), '')
    expect(rest).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/)
  })
})

describe('the window fill', () => {
  it('is the card colour of the active skin', () => {
    theme.shouldUseDarkColors = false
    expect(windowFill()).toBe(source.light['dsw-alias-bg-layer-1'])
    theme.shouldUseDarkColors = true
    expect(windowFill()).toBe(source.dark['dsw-alias-bg-layer-1'])
    expect(skinValues('dark').card).toBe(source.dark['dsw-alias-bg-layer-1'])
    theme.shouldUseDarkColors = false
  })

  it('is set at once, again on the event updated, and no more after the window closes', () => {
    theme.shouldUseDarkColors = false
    const window = Object.assign(new EventEmitter(), { isDestroyed: () => false })
    const view = { setBackgroundColor: vi.fn() }
    followSkinFill(view, window)
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith(source.light['dsw-alias-bg-layer-1'])
    theme.shouldUseDarkColors = true
    theme.emit('updated')
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith(source.dark['dsw-alias-bg-layer-1'])
    theme.shouldUseDarkColors = false
    theme.emit('updated')
    expect(view.setBackgroundColor).toHaveBeenLastCalledWith(source.light['dsw-alias-bg-layer-1'])
    window.emit('closed')
    const calls = view.setBackgroundColor.mock.calls.length
    theme.emit('updated')
    expect(view.setBackgroundColor.mock.calls.length).toBe(calls)
  })

  it('keeps one listener on nativeTheme for 12 targets, fills each open target, and drops a closed one', () => {
    theme.shouldUseDarkColors = false
    const targets = Array.from({ length: 12 }, () => ({ owner: Object.assign(new EventEmitter(), { isDestroyed: () => false }), view: { setBackgroundColor: vi.fn() } }))
    for (const { view, owner } of targets) followSkinFill(view, owner)
    expect(theme.listenerCount('updated')).toBe(1)
    const [closed, ...open] = targets
    closed!.owner.emit('closed')
    theme.shouldUseDarkColors = true
    theme.emit('updated')
    for (const { view } of open) expect(view.setBackgroundColor).toHaveBeenLastCalledWith(source.dark['dsw-alias-bg-layer-1'])
    expect(closed!.view.setBackgroundColor).toHaveBeenCalledTimes(1)
    expect(closed!.view.setBackgroundColor).toHaveBeenLastCalledWith(source.light['dsw-alias-bg-layer-1'])
    expect(theme.listenerCount('updated')).toBe(1)
    for (const { owner } of open) owner.emit('closed')
    theme.shouldUseDarkColors = false
  })
})
