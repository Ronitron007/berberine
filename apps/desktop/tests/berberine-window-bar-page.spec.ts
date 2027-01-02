import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  Menu: { buildFromTemplate: vi.fn() },
  WebContentsView: vi.fn(),
  ipcMain: { on: vi.fn() },
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
}))

const { CLOSE_TOOLTIP, DONE_TOOLTIP, MORE_TOOLTIP, WIDGET_BAR_URL, WINDOW_BUTTON_TOOLTIP } = await import('../src/berberine-window-bar.ts')
const { LAYER_MARK } = await import('../src/berberine-window-bar-protocol.ts')
const { WIDGET_MENU_HEIGHT } = await import('../src/berberine-window-header.ts')
const { LOCK_MARK_TOOLTIP, LOCK_SHAPE } = await import('../src/berberine-window-lock.ts')
const { PIN_OFF_SHAPE, PIN_SHAPE } = await import('../src/berberine-window-tips.ts')

const PAGE = decodeURIComponent(WIDGET_BAR_URL.slice(WIDGET_BAR_URL.indexOf(',') + 1))
const tip = (name: string) => new RegExp(`data-bar="${name}"[^>]* data-tip="([^"]+)"`).exec(PAGE)?.[1]
const tag = (name: string) => new RegExp(`<button [^>]*data-bar="${name}"[^>]*>`).exec(PAGE)?.[0] ?? ''
const body = (name: string) => new RegExp(`<button [^>]*data-bar="${name}"[^>]*>(.*?)</button>`).exec(PAGE)?.[1] ?? ''

describe('the header page', () => {
  it('keeps its CSP with no script, and has the close button, the window button, the title, the marks, and the more button in order', () => {
    expect(PAGE).toContain('content="default-src \'none\'; style-src \'unsafe-inline\'"')
    expect(PAGE).not.toMatch(/<script/i)
    const at = (name: string) => PAGE.indexOf(`data-bar="${name}"`)
    const order = ['header', 'close', 'window-button', 'title', 'lock-mark', 'layer-mark', 'more', 'done', 'menu', 'settings', 'layer', 'reset', 'minimise']
    expect(order.map(at).every(index => index > -1)).toBe(true)
    expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b))
    expect(PAGE).not.toMatch(/#FF5F57|#FEBC2E/i)
    expect(PAGE).not.toMatch(/data-bar="lock"|Lock Position/i)
  })

  it('shows the controls only on hover or while the menu is open', () => {
    expect(PAGE).toContain('[data-bar=close],[data-bar=window-button]{width:20px;display:none}')
    expect(PAGE).toContain('[data-hover=true] [data-bar=close],[data-hover=true] [data-bar=window-button]{display:flex}')
    expect(PAGE).toContain('[data-bar=more]{width:20px;visibility:hidden}')
    expect(PAGE).toContain('[data-hover=true] [data-bar=more],[data-menu=true] [data-bar=more]{visibility:visible}')
    expect(PAGE).toContain('[data-focused=false] [data-bar=header] button{color:color-mix(in srgb,var(--muted) 55%,var(--surface))}')
  })

  it('gives the title the space that the controls and the mark leave, with an ellipsis when it is cut', () => {
    expect(PAGE).toContain('display:grid;grid-template-columns:minmax(max-content,1fr) minmax(0,max-content) minmax(max-content,1fr)')
    const title = /\[data-bar=title\]\{([^}]*)\}/.exec(PAGE)?.[1] ?? ''
    expect(title).toContain('min-width:0')
    expect(title).toContain('overflow:hidden')
    expect(title).toContain('text-overflow:ellipsis')
    expect(title).toContain('white-space:nowrap')
    expect(title).toContain('pointer-events:none')
    expect(title).not.toMatch(/position:absolute|left:|right:/)
    const at = (name: string) => PAGE.indexOf(`data-bar="${name}"`)
    expect([at('start'), at('window-button'), at('title'), at('end'), at('layer-mark')]).toEqual([...[at('start'), at('window-button'), at('title'), at('end'), at('layer-mark')]].sort((a, b) => a - b))
  })

  it('uses a tight padding and gap in each header under 130 px, so that the controls of a locked window fit at 80 px, and leave the title some space at 110 px', () => {
    const narrow = /@media \(width < 130px\)\{\n([\s\S]*?)\n\}/.exec(PAGE)?.[1]?.split('\n').map(rule => rule.trim())
    expect(narrow).toContain('[data-bar=header]{padding:0 1px;column-gap:1px}')
    expect(narrow).toContain('[data-bar=header] button[data-bar]:not([data-bar=done]){width:13px}')
  })

  it('gives each control and the mark a tooltip that says what a click does, as a label and not as a title', () => {
    expect(tip('close')).toBe(CLOSE_TOOLTIP)
    expect(CLOSE_TOOLTIP).toBe('Click to close. Turn it on again in the panel.')
    expect(tip('window-button')).toBe(WINDOW_BUTTON_TOOLTIP)
    expect(WINDOW_BUTTON_TOOLTIP).toBe('Click to minimise.')
    expect(tip('layer-mark')).toBe(LAYER_MARK.top.tip)
    expect(tip('more')).toBe(MORE_TOOLTIP)
    expect(tip('done')).toBe(DONE_TOOLTIP)
    expect(MORE_TOOLTIP).toMatch(/click/i)
    for (const name of ['close', 'window-button', 'lock-mark', 'layer-mark', 'more']) expect(tag(name)).not.toMatch(/ title=/)
    expect(PAGE.match(/role="tooltip"/g)).toHaveLength(1)
    expect(PAGE).toContain('<div data-bar="tip" role="tooltip" hidden></div>')
  })

  it('draws the all-desktops mark with the Lucide pin and pin-off, and no layers shape', () => {
    expect(body('layer-mark')).toContain(PIN_SHAPE)
    expect(body('layer-mark')).toContain(PIN_OFF_SHAPE)
    expect(PIN_SHAPE).toMatch(/^<path d="M12 17v5"\/>/)
    expect(PAGE).not.toContain('M12.83 2.18')
  })

  it('names the four menu items Settings, Show on All Desktops, Reset Position, and Minimise, with no Close and no Lock Position', () => {
    const item = /role="menuitem(?:checkbox)?" data-bar="([a-z]+)"[^>]*>.*?<span>([^<]+)<\/span>/g
    const items = [...PAGE.matchAll(item)].map(match => [match[1], match[2]])
    expect(items).toEqual([['settings', 'Settings'], ['layer', 'Show on All Desktops'], ['reset', 'Reset Position'], ['minimise', 'Minimise']])
    expect(WIDGET_MENU_HEIGHT).toBe(141)
  })
})

describe('the lock mark on the header page (window_manager.header)', () => {
  it('draws the Lucide lock with its tooltip, before the all-desktops mark', () => {
    expect(body('lock-mark')).toContain(LOCK_SHAPE)
    expect(LOCK_SHAPE).toBe('<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>')
    expect(tip('lock-mark')).toBe(LOCK_MARK_TOOLTIP)
    expect(LOCK_MARK_TOOLTIP).toBe('Position locked. Click to unlock.')
    expect(PAGE.indexOf('data-bar="lock-mark"')).toBeLessThan(PAGE.indexOf('data-bar="layer-mark"'))
  })

  it('shows the lock mark only while the window is locked, also at rest, and for each layer', () => {
    expect(PAGE).toContain('<div data-berberine-bar data-layer="top" data-locked="false"')
    expect(PAGE).toContain('[data-locked=true] [data-bar=lock-mark],[data-bar=lock-mark][data-ghost]{display:flex}')
    expect(PAGE).toContain('[data-locked=false] [data-bar=lock-mark][data-ghost]{opacity:0}')
    expect(PAGE).not.toMatch(/\[data-(?:hover|menu|layer)=[a-z]+\] \[data-bar=lock-mark\]/)
  })
})
