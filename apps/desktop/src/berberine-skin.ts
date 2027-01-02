import { nativeTheme } from 'electron'
import skinSource from '../../../berberine/shell/src/skin/default.json' with { type: 'json' }

export type SkinName = 'light' | 'dark'

export const SKIN_SOURCE = skinSource

export const SKIN_NAMES: readonly SkinName[] = ['light', 'dark']

export interface SkinValues {
  readonly card: string
  readonly popover: string
  readonly text: string
  readonly inverted: string
  readonly secondaryText: string
  readonly mutedText: string
  readonly hairline: string
  readonly success: string
  readonly hover: string
}

const TOKENS: Readonly<Record<keyof SkinValues, string>> = {
  card: 'dsw-alias-bg-layer-1',
  popover: 'dsw-alias-bg-layer-2',
  text: 'dsw-alias-label-primary',
  inverted: 'dsw-alias-label-primary-inverted',
  secondaryText: 'dsw-alias-label-secondary',
  mutedText: 'dsw-alias-label-tertiary',
  hairline: 'dsw-alias-border-l1',
  success: 'bb-success-text',
  hover: 'dsw-alias-interactive-bg-hover',
}

export function skinValues(name: SkinName): SkinValues {
  const skin: Readonly<Record<string, string>> = SKIN_SOURCE[name]
  const value = (token: string): string => {
    const found = skin[token]
    if (found === undefined) throw new Error(`berberine-skin: the skin ${name} has no value for ${token}`)
    return found
  }
  return {
    card: value(TOKENS.card),
    popover: value(TOKENS.popover),
    text: value(TOKENS.text),
    inverted: value(TOKENS.inverted),
    secondaryText: value(TOKENS.secondaryText),
    mutedText: value(TOKENS.mutedText),
    hairline: value(TOKENS.hairline),
    success: value(TOKENS.success),
    hover: value(TOKENS.hover),
  }
}

function barProperties(values: SkinValues): string {
  return `--surface:${values.card};--pop:${values.popover};--fg:${values.text};--inverted:${values.inverted};--secondary:${values.secondaryText};--muted:${values.mutedText};--line:${values.hairline};--hover:${values.hover};--success:${values.success}`
}

export function barSkinSheet(): string {
  return `:root{${barProperties(skinValues('light'))}}\n@media (prefers-color-scheme: dark){:root{${barProperties(skinValues('dark'))}}}`
}

export function activeSkin(): SkinName {
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
}

export function windowFill(): string {
  return skinValues(activeSkin()).card
}

interface Filled {
  setBackgroundColor(color: string): void
}

interface FillOwner {
  isDestroyed(): boolean
  once(event: 'closed', listener: () => void): unknown
}

const fills = new Set<() => void>()
let listening = false

function refill(): void {
  for (const fill of fills) fill()
}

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
