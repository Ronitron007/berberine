/**
 * The pickers of the section "Icons and colours" (spec `dock`, part `dock.look.panel`). The section loads this module in
 * a lazy chunk when the operator opens a picker, so the start load of the panel holds neither the names of the icon set
 * nor `react-colorful`.
 * - The icon picker: a search field that matches the name of a Lucide icon, a grid of the matches, and a glyph field.
 * - The colour picker: the hex picker of `react-colorful`, with a colour area, a hue slider, and a hex field. It is not
 *   the native colour field: on macOS that field opens a separate window, and the panel closes on a loss of focus.
 * @module @berberine/shell/main-widget/look-pickers
 */
import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { iconNames } from 'lucide-react/dynamic'
import { HexColorInput, HexColorPicker } from 'react-colorful'
import { Button } from '../ui/button.tsx'
import { Input } from '../ui/input.tsx'
import { LucideIcon } from './look-icon.tsx'
import type { Look } from './schema.ts'

/** The most icons that the grid shows at one time. Each icon loads in a chunk of its own, so the grid stays small. */
const GRID_LIMIT = 48
/** The wait after the last move of the colour picker before the page stores the colour. */
const COLOR_SETTLE_MS = 250
/** A complete hex colour. The hex field of `react-colorful` also gives the short form `#RGB` while the operator types. */
const FULL_HEX = /^#[0-9a-f]{6}$/iu

/** The Lucide names that match `query`: each word of the query is in the name. An empty query gives the first names. */
export function matchIcons(query: string, names: readonly string[] = iconNames): string[] {
  const words = query.trim().toLowerCase().split(/[\s-]+/u).filter((word) => word !== '')
  return names.filter((name) => words.every((word) => name.includes(word)))
}

/** The icon picker. `onPick` gets the chosen icon: a Lucide name from the grid, or the text of the glyph field. */
export function IconPicker({ name, current, onPick }: { name: string, current: Look['icon'] | undefined, onPick: (icon: Look['icon']) => void }) {
  const [query, setQuery] = useState('')
  const [glyph, setGlyph] = useState(current !== undefined && 'glyph' in current ? current.glyph : '')
  const matches = matchIcons(query)
  const chosen = current !== undefined && 'lucide' in current ? current.lucide : undefined
  function submitGlyph(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (glyph.trim() !== '') onPick({ glyph: glyph.trim() })
  }
  return (
    <div className="brnem-picker" data-brne="icon-picker">
      <Input value={query} onChange={(event) => { setQuery(event.target.value) }} placeholder={`Search ${String(iconNames.length)} icons`}
        aria-label={`Search the icons for ${name}`} spellCheck={false} autoComplete="off" autoFocus data-brne="icon-search" />
      <div className="brnem-icon-grid" role="group" aria-label={`Icons for ${name}`}>
        {matches.slice(0, GRID_LIMIT).map((icon) => (
          <button key={icon} type="button" className="brnem-icon-choice" title={icon} aria-label={icon} aria-pressed={icon === chosen}
            onClick={() => { onPick({ lucide: icon }) }} data-brne="icon-choice" data-icon={icon}>
            <LucideIcon name={icon} size={16} />
          </button>
        ))}
      </div>
      <span className="brnem-section-note" data-brne="icon-count">
        {matches.length === 0 ? 'No icon matches the search.' : matches.length > GRID_LIMIT ? `${String(GRID_LIMIT)} of ${String(matches.length)} icons. Type to narrow the search.` : `${String(matches.length)} icons.`}
      </span>
      <form className="brnem-glyph-row" onSubmit={submitGlyph}>
        <Input value={glyph} onChange={(event) => { setGlyph(event.target.value) }} placeholder="1 or 2 letters" maxLength={2}
          aria-label={`A glyph for ${name}: one or two letters or digits`} spellCheck={false} autoComplete="off" data-brne="glyph-field" />
        <Button type="submit" size="sm" variant="outline" disabled={glyph.trim() === ''} data-brne="glyph-use">Use glyph</Button>
      </form>
    </div>
  )
}

/**
 * The colour picker. A move of the area or the hue slider changes the colour on screen at once, and `onPick` gets the
 * colour after {@link COLOR_SETTLE_MS} with no move. The picker sends only a complete `#RRGGBB` colour, so a pause in
 * the typing of a hex colour sends nothing. When the picker closes before the wait ends, it sends the waiting colour.
 */
export function ColorPicker({ name, color, onPick }: { name: string, color: string, onPick: (color: string) => void }) {
  const [shown, setShown] = useState(color)
  const waiting = useRef<{ color: string, timer: ReturnType<typeof setTimeout> } | undefined>(undefined)
  const pick = useRef(onPick)
  useEffect(() => { pick.current = onPick })
  useEffect(() => () => {
    const last = waiting.current
    if (last === undefined) return
    clearTimeout(last.timer)
    pick.current(last.color)
  }, [])
  function change(next: string): void {
    if (!FULL_HEX.test(next)) return
    setShown(next)
    if (waiting.current !== undefined) clearTimeout(waiting.current.timer)
    waiting.current = { color: next, timer: setTimeout(() => { waiting.current = undefined; pick.current(next) }, COLOR_SETTLE_MS) }
  }
  return (
    <div className="brnem-picker" data-brne="color-picker">
      <HexColorPicker color={shown} onChange={change} aria-label={`The colour of ${name}`} />
      <label className="brnem-hex-row">
        <span>Hex</span>
        <HexColorInput color={shown} onChange={change} prefixed className="brnem-hex-field" aria-label={`The hex colour of ${name}`} data-brne="hex-field" />
      </label>
    </div>
  )
}
