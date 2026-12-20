/**
 * berberine skin of Electron main (`skins.surfaces` and `skins.source` in `docs/specs/skins.md`, unit
 * `skins.main_pages`). The header page of a widget window cannot load a sheet of the shell (its CSP is
 * `default-src 'none'`), and a window fill is a native colour. Thus Electron main takes the values of these surfaces
 * from the skin source of the shell, `berberine/shell/src/skins.json`. The build of Electron main puts that file in its
 * bundle (`tsdown.config.ts`), so Electron main reads no file of the shell when it runs. This module is the only place
 * that reads the skin source in Electron main: the header page, its menu, its tips, and each window fill use
 * {@link skinValues}.
 * @module berberine-skin
 */
import { nativeTheme } from 'electron'
import skinSource from '../../../berberine/shell/src/skins.json' with { type: 'json' }

/** The name of one skin of the skin source. */
export type SkinName = 'light' | 'dark'

/** The skin source as the bundle holds it: the value of each skin token for each skin. */
export const SKIN_SOURCE = skinSource

/** The skins of Electron main, in the order of the blocks of the header page: the light block is the default. */
export const SKIN_NAMES: readonly SkinName[] = ['light', 'dark']

/**
 * The colours of the surfaces of Electron main in one skin. Each one is the value of one skin token, the token that
 * the token map of `berberine/shell/page.css` reads for the same role.
 */
export interface SkinValues {
  /** The header and the window fill: the card, `--card` (`dsw-alias-bg-layer-1`). */
  readonly card: string
  /** The menu of the header: the popover, `--popover` (`dsw-alias-bg-layer-2`). */
  readonly popover: string
  /** The text of the menu and of a control on hover: `--foreground` (`dsw-alias-label-primary`). */
  readonly text: string
  /** The title, the controls, and the tips: the secondary text (`dsw-alias-label-secondary`). */
  readonly secondaryText: string
  /** The controls while another window has the focus: the muted text, `--muted-foreground` (`dsw-alias-label-tertiary`). */
  readonly mutedText: string
  /** The border of the menu and of a tip, and the line between menu items: the hairline (`dsw-alias-border-l1`). */
  readonly hairline: string
  /** The listening indicator uses the shell success text color. */
  readonly success: string
  /** The fill of a control or a menu item under the pointer: the hover fill, `--accent` (`dsw-alias-interactive-bg-hover`). */
  readonly hover: string
}

/** The skin token of each value of {@link SkinValues}. */
const TOKENS: Readonly<Record<keyof SkinValues, string>> = {
  card: 'dsw-alias-bg-layer-1',
  popover: 'dsw-alias-bg-layer-2',
  text: 'dsw-alias-label-primary',
  secondaryText: 'dsw-alias-label-secondary',
  mutedText: 'dsw-alias-label-tertiary',
  hairline: 'dsw-alias-border-l1',
  success: 'bb-success-text',
  hover: 'dsw-alias-interactive-bg-hover',
}

/**
 * The values of one skin, from the skin source.
 * @param name - the skin.
 * @throws when the skin source has no value for a token of {@link TOKENS}: the build of the shell writes each token
 * that a skin has, so a missing token is a broken skin source.
 */
export function skinValues(name: SkinName): SkinValues {
  const skin: Readonly<Record<string, string>> = SKIN_SOURCE[name]
  const value = (token: string): string => {
    const found = skin[token]
    if (found === undefined) throw new Error(`berberine-skin: the skin ${name} of skins.json has no value for ${token}`)
    return found
  }
  return {
    card: value(TOKENS.card),
    popover: value(TOKENS.popover),
    text: value(TOKENS.text),
    secondaryText: value(TOKENS.secondaryText),
    mutedText: value(TOKENS.mutedText),
    hairline: value(TOKENS.hairline),
    success: value(TOKENS.success),
    hover: value(TOKENS.hover),
  }
}

/** The custom properties of the header page for one skin, as the body of a CSS rule. */
function barProperties(values: SkinValues): string {
  return `--surface:${values.card};--pop:${values.popover};--fg:${values.text};--secondary:${values.secondaryText};--muted:${values.mutedText};--line:${values.hairline};--hover:${values.hover};--success:${values.success}`
}

/**
 * The skin blocks of the header page: the light values on `:root`, and the dark values on `:root` under
 * `@media (prefers-color-scheme: dark)`, which follows `nativeTheme.themeSource` (`skins.switch`).
 */
export function barSkinSheet(): string {
  return `:root{${barProperties(skinValues('light'))}}\n@media (prefers-color-scheme: dark){:root{${barProperties(skinValues('dark'))}}}`
}

/** The active skin: `dark` while `nativeTheme.shouldUseDarkColors` is true. */
export function activeSkin(): SkinName {
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
}

/** The fill of a window or a page view: the card colour of the active skin. */
export function windowFill(): string {
  return skinValues(activeSkin()).card
}

/** A window or a view whose fill follows the skin. */
interface Filled {
  setBackgroundColor(color: string): void
}

/** The window that owns a fill: its listener goes away when it closes. */
interface FillOwner {
  isDestroyed(): boolean
  once(event: 'closed', listener: () => void): unknown
}

/** The fill of each open window or view that follows the skin. */
const fills = new Set<() => void>()
/** True once the one listener of the event `updated` of `nativeTheme` is on. */
let listening = false

/** The event `updated` of `nativeTheme`: each open target gets the card colour of the active skin again. */
function refill(): void {
  for (const fill of fills) fill()
}

/**
 * Give `target` the card colour of the active skin now, and again at each event `updated` of `nativeTheme`. One
 * listener serves each target, so many windows add no more listeners to `nativeTheme`. The target leaves the set when
 * `owner` closes.
 * @param target - the window or the page view.
 * @param owner - the window that holds `target`, or `target` itself.
 */
export function followSkinFill(target: Filled, owner: FillOwner): void {
  target.setBackgroundColor(windowFill())
  const fill = (): void => {
    if (!owner.isDestroyed()) target.setBackgroundColor(windowFill())
  }
  fills.add(fill)
  if (!listening) {
    nativeTheme.on('updated', refill)
    listening = true
  }
  owner.once('closed', () => { fills.delete(fill) })
}
