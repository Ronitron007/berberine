/**
 * The page of the widget switcher (spec `switcher`, part `switcher.window`): the fifth entry of the shell build,
 * `switcher.html`. Electron main loads it in the switcher window from dsh-app://app/widget/switcher.html, with the bar
 * preload. The preload gives this page its only bridge, `window.berberineSwitcher`: the state of Electron main and the
 * commands of the page. The page reads no host route. Electron main owns the list and the selection. The page draws them
 * and sends each key of `switcher.flow` as a command: the arrow keys → and ← move the selection, the release of the
 * modifiers and Return pick it, a click picks an item, and Escape closes the switcher. Each item shows the icon of the
 * widget on its colour, as an item of the dock does, with the same Lucide loader (`LucideIcon` of `look-icon.tsx`). The
 * title and the chip value of the selection show under the tiles (`switcher.provisional`).
 * @module @berberine/shell/switcher
 */
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { z } from 'zod'
import { LookSchema, type Look } from '../main-widget/schema.ts'
import { defaultGlyph, iconKey, LucideIcon } from '../main-widget/look-icon.tsx'
import '../scroll-thumb.ts'
import './switcher.css'

/** One state message of Electron main, parsed again at this boundary. */
const MessageSchema = z.object({
  session: z.number(),
  items: z.array(z.object({ slug: z.string(), title: z.string(), value: z.string(), look: LookSchema.optional(), docked: z.boolean() })),
  selected: z.number(),
})
type SwitcherMessage = z.infer<typeof MessageSchema>
type SwitcherItem = SwitcherMessage['items'][number]

/** The bridge of the bar preload in the switcher page. */
interface SwitcherBridge {
  onState(listener: (message: unknown) => void): () => void
  step(session: number, step: 1 | -1): void
  pick(session: number, slug?: string): void
  close(session: number): void
}

declare global {
  interface Window {
    berberineSwitcher?: SwitcherBridge
  }
}

/** The look of an item from an older Host with no look: the default glyph in the text colour on the muted fill of the skin, as in the dock. */
const fallbackLook = (item: SwitcherItem): Look => ({ icon: { glyph: defaultGlyph(item.title, item.slug) }, color: 'var(--dsw-alias-interactive-bg-hover-solid)', foreground: 'var(--dsw-alias-label-primary)' })

/** The modifiers that the next key can have (`switcher.settings`). The release of the last one picks the selection. */
const MODIFIERS: readonly string[] = ['Control', 'Alt', 'Shift', 'Meta']

/** One tile: the icon on the colour of the widget, and a dot for a widget in the dock. */
function Tile({ item, selected, session }: { item: SwitcherItem, selected: boolean, session: number }) {
  const look = item.look ?? fallbackLook(item)
  const fallback = defaultGlyph(item.title, item.slug)
  const name = item.docked ? `${item.title}, in the dock` : item.title
  return (
    <div role="option" className="brns-tile" data-brns="item" data-slug={item.slug} data-selected={String(selected)} data-docked={String(item.docked)}
      data-icon={iconKey(look.icon)} data-color={look.color} aria-label={name} aria-selected={selected}
      style={{ background: look.color, color: look.foreground }}
      onClick={() => { window.berberineSwitcher?.pick(session, item.slug) }}>
      {'glyph' in look.icon ? look.icon.glyph : <LucideIcon name={look.icon.lucide} size={32} fallback={fallback} />}
      {item.docked ? <span className="brns-docked" data-brns="docked" /> : null}
    </div>
  )
}

/** The tiles and the caption of the selection. Each key goes to Electron main as a command of the open that it shows. */
function Switcher() {
  const [state, setState] = useState<SwitcherMessage>({ session: 0, items: [], selected: 0 })
  const current = useRef(state)
  useEffect(() => window.berberineSwitcher?.onState((value) => {
    const parsed = MessageSchema.safeParse(value)
    if (!parsed.success) return
    current.current = parsed.data
    setState(parsed.data)
  }), [])
  useEffect(() => {
    const bridge = window.berberineSwitcher
    if (bridge === undefined) return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      const { session, items } = current.current
      if (items.length === 0) return
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
      if (step !== 0) bridge.step(session, step)
      else if (event.key === 'Enter') bridge.pick(session)
      else if (event.key === 'Escape') bridge.close(session)
      else return
      event.preventDefault()
    }
    // The release: the key-up of the last held modifier.
    const onKeyUp = (event: KeyboardEvent): void => {
      const { session, items } = current.current
      if (items.length === 0 || !MODIFIERS.includes(event.key)) return
      if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return
      bridge.pick(session)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])
  const selection = state.items[state.selected]
  return (
    <main className="brns-switcher" data-brns="switcher" data-session={state.session} aria-label="Switch widgets">
      <div className="brns-tiles" role="listbox" aria-label="Widgets">
        {state.items.map((item, index) => <Tile key={item.slug} item={item} selected={index === state.selected} session={state.session} />)}
      </div>
      <p className="brns-caption" data-brns="caption">
        {selection === undefined ? null : <>
          <span className="brns-title" data-brns="title">{selection.title}</span>
          {selection.value === '' ? null : <span className="brns-value" data-brns="value">{selection.value}</span>}
        </>}
      </p>
    </main>
  )
}

const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<Switcher />)
