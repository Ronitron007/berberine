/**
 * The header page of a widget window (window_manager.header): its markup, its sheet, its marks, its tooltips, and its
 * menu items, read from the HTML of berberine-window-bar.ts. The behaviour of the header has its own specs:
 * berberine-window-bar.spec.ts and berberine-window-bar-preload.client.spec.ts.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  Menu: { buildFromTemplate: vi.fn() },
  WebContentsView: vi.fn(),
  ipcMain: { on: vi.fn() },
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
}))

const { WIDGET_BAR_URL, WINDOW_BUTTON_TOOLTIP } = await import('../src/berberine-window-bar.ts')
const { WIDGET_MENU_HEIGHT } = await import('../src/berberine-window-header.ts')
const { LOCK_MARK_TOOLTIP, LOCK_SHAPE } = await import('../src/berberine-window-lock.ts')

/** The header page, as its HTML. */
const PAGE = decodeURIComponent(WIDGET_BAR_URL.slice(WIDGET_BAR_URL.indexOf(',') + 1))
/** The tooltip of one control or mark of the header page. */
const tip = (name: string) => new RegExp(`data-bar="${name}"[^>]* title="([^"]+)"`).exec(PAGE)?.[1]

describe('the header page', () => {
  it('keeps its CSP with no script, and has the window button, the title, the marks, and the more button in order', () => {
    expect(PAGE).toContain('content="default-src \'none\'; style-src \'unsafe-inline\'"')
    expect(PAGE).not.toMatch(/<script/i)
    const at = (name: string) => PAGE.indexOf(`data-bar="${name}"`)
    const order = ['header', 'window-button', 'title', 'lock-mark', 'layer-mark', 'more', 'menu', 'layer', 'reset', 'minimise', 'close']
    expect(order.map(at).every(index => index > -1)).toBe(true)
    expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b))
    // No red and yellow circles, and no control that locks a window (window_manager.header).
    expect(PAGE).not.toMatch(/#FF5F57|#FEBC2E/i)
    expect(PAGE).not.toMatch(/data-bar="lock"|Lock Position|M12 17v5/i)
  })

  it('shows the mark only while the layer is top, and the controls only on hover or while the menu is open', () => {
    expect(PAGE).toContain('[data-bar=layer-mark],[data-bar=lock-mark]{width:16px;display:none}')
    expect(PAGE).toContain('[data-layer=top] [data-bar=layer-mark],')
    expect(PAGE).toContain('[data-bar=window-button]{width:20px;display:none}')
    expect(PAGE).toContain('[data-hover=true] [data-bar=window-button]{display:flex}')
    expect(PAGE).toContain('[data-bar=more]{width:20px;visibility:hidden}')
    expect(PAGE).toContain('[data-hover=true] [data-bar=more],[data-menu=true] [data-bar=more]{visibility:visible}')
    expect(PAGE).toContain('[data-focused=false] [data-bar=header] button{color:var(--muted)}')
  })

  it('keeps the mark in its place with no ink after the operator clicks it off, so a second click does not reach the drag area', () => {
    // The preload sets data-ghost on the clicked mark until the mouse leaves the header (berberine-window-bar-preload).
    expect(PAGE).toContain('[data-bar=layer-mark][data-ghost]{display:flex}')
    expect(PAGE).toContain('[data-layer=normal] [data-bar=layer-mark][data-ghost],')
    // The more button keeps its place at rest (visibility, not display), so the mark does not move when the controls show.
    expect(PAGE).not.toContain('[data-bar=more]{width:20px;display:none}')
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
    // The three columns: the window button, the title, and the mark with the more button.
    const at = (name: string) => PAGE.indexOf(`data-bar="${name}"`)
    expect([at('start'), at('window-button'), at('title'), at('end'), at('layer-mark')]).toEqual([...[at('start'), at('window-button'), at('title'), at('end'), at('layer-mark')]].sort((a, b) => a - b))
  })

  it('gives each control and the mark a tooltip that says what a click does', () => {
    expect(tip('window-button')).toBe(WINDOW_BUTTON_TOOLTIP)
    expect(WINDOW_BUTTON_TOOLTIP).toBe('Click to minimise. Double-click to close.')
    expect(tip('layer-mark')).toMatch(/click to show it only on this desktop/i)
    expect(tip('more')).toMatch(/click/i)
  })

  it('names the four menu items Show on All Desktops, Reset Position, Minimise, and Close, with no Lock Position', () => {
    const item = /role="menuitem(?:checkbox)?" data-bar="([a-z]+)"[^>]*>.*?<span>([^<]+)<\/span>/g
    const items = [...PAGE.matchAll(item)].map(match => [match[1], match[2]])
    expect(items).toEqual([['layer', 'Show on All Desktops'], ['reset', 'Reset Position'], ['minimise', 'Minimise'], ['close', 'Close']])
    expect(WIDGET_MENU_HEIGHT).toBe(132)
  })
})

describe('the lock mark on the header page (window_manager.header)', () => {
  it('draws the Lucide lock with its tooltip, before the all-desktops mark', () => {
    const mark = /<button [^>]*data-bar="lock-mark"[^>]*>(.*?)<\/button>/.exec(PAGE)?.[1] ?? ''
    expect(mark).toContain(LOCK_SHAPE)
    expect(LOCK_SHAPE).toBe('<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>')
    expect(tip('lock-mark')).toBe(LOCK_MARK_TOOLTIP)
    expect(LOCK_MARK_TOOLTIP).toBe('Position locked. Click to unlock.')
    expect(PAGE.indexOf('data-bar="lock-mark"')).toBeLessThan(PAGE.indexOf('data-bar="layer-mark"'))
  })

  it('shows the lock mark only while the window is locked, also at rest, and for each layer', () => {
    expect(PAGE).toContain('<div data-berberine-bar data-layer="top" data-locked="false"')
    expect(PAGE).toContain('[data-locked=true] [data-bar=lock-mark],[data-bar=lock-mark][data-ghost]{display:flex}')
    expect(PAGE).toContain('[data-locked=false] [data-bar=lock-mark][data-ghost]{opacity:0}')
    // No rule ties the lock mark to the hover, the menu, or the layer.
    expect(PAGE).not.toMatch(/\[data-(?:hover|menu|layer)=[a-z]+\] \[data-bar=lock-mark\]/)
  })
})
