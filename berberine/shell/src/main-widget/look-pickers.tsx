import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { iconNames } from 'lucide-react/dynamic'
import { HexColorInput, HexColorPicker } from 'react-colorful'
import { Button } from '../ui/button.tsx'
import { Input } from '../ui/input.tsx'
import { LucideIcon } from './look-icon.tsx'
import type { Look } from './schema.ts'

const GRID_LIMIT = 48
const TITLE_LIMIT = 16
export const STARTER_ICONS = [
  'bell', 'calendar', 'clock', 'timer', 'music', 'message-square', 'notebook', 'pen-tool', 'chart-line', 'list-checks',
  'inbox', 'star', 'heart', 'home', 'sun', 'moon', 'cloud', 'zap', 'flame', 'coffee', 'book', 'camera', 'map', 'globe',
  'folder', 'file-text', 'terminal', 'code', 'cpu', 'shield', 'lock', 'key', 'user', 'users', 'mail', 'phone',
  'gamepad-2', 'trophy', 'target', 'rocket',
] as const
const COLOR_SETTLE_MS = 250
const FULL_HEX = /^#[0-9a-f]{6}$/iu

export function matchIcons(query: string, names: readonly string[] = iconNames): string[] {
  const words = query.trim().toLowerCase().split(/[\s-]+/u).filter((word) => word !== '')
  return names.filter((name) => words.every((word) => name.includes(word)))
}

export function suggestIcons(title: string, names: readonly string[] = iconNames): string[] {
  const words = title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '')
  const fits = (part: string): boolean => words.some((word) => part === word || (word.length >= 3 && part.startsWith(word)))
  const known = new Set(names)
  const fromTitle = words.length === 0 ? [] : names.filter((name) => name.split('-').some(fits)).slice(0, TITLE_LIMIT)
  return [...new Set([...fromTitle, ...STARTER_ICONS.filter((name) => known.has(name))])]
}

export function IconPicker({ name, current, onPick }: { name: string, current: Look['icon'] | undefined, onPick: (icon: Look['icon']) => void }) {
  const [query, setQuery] = useState('')
  const [glyph, setGlyph] = useState(current !== undefined && 'glyph' in current ? current.glyph : '')
  const matches = query.trim() === '' ? suggestIcons(name) : matchIcons(query).slice(0, GRID_LIMIT)
  const chosen = current !== undefined && 'lucide' in current ? current.lucide : undefined
  function submitGlyph(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (glyph.trim() !== '') onPick({ glyph: glyph.trim() })
  }
  return (
    <div className="brnem-picker" data-brne="icon-picker">
      <Input value={query} onChange={(event) => { setQuery(event.target.value) }} placeholder="Search icons"
        aria-label={`Search the icons for ${name}`} spellCheck={false} autoComplete="off" autoFocus data-brne="icon-search" />
      <div className="brnem-icon-grid" role="group" aria-label={`Icons for ${name}`}>
        {matches.map((icon) => (
          <button key={icon} type="button" className="brnem-icon-choice" title={icon} aria-label={icon} aria-pressed={icon === chosen}
            onClick={() => { onPick({ lucide: icon }) }} data-brne="icon-choice" data-icon={icon}>
            <LucideIcon name={icon} size={16} />
          </button>
        ))}
      </div>
      {matches.length === 0 ? <span className="brnem-section-note" data-brne="icon-count">No icon matches the search.</span> : null}
      <form className="brnem-glyph-row" onSubmit={submitGlyph}>
        <Input value={glyph} onChange={(event) => { setGlyph(event.target.value) }} placeholder="1 or 2 letters"
          aria-label={`A glyph for ${name}: one or two characters`} spellCheck={false} autoComplete="off" data-brne="glyph-field" />
        <Button type="submit" size="sm" variant="outline" disabled={glyph.trim() === ''} data-brne="glyph-use">Use glyph</Button>
      </form>
    </div>
  )
}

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
