/**
 * The page of the dock (spec `dock`, part `dock.window`): the third entry of the shell build, `dock.html`. Electron main
 * loads it in the dock window from dsh-app://app/widget/dock.html, with the bar preload. The preload gives this page its
 * only bridge, `window.berberineDock`: the state of Electron main, and the click on an item. The page reads no host
 * route. Each item shows the icon of the widget on its colour, with the same Lucide loader as the tiles of the panel
 * (`LucideIcon` of `look-icon.tsx`). On hover, Electron main makes the dock wide, and each item also shows its title and
 * its chip value. The page draws one soft surface, and no border, badge, or stripe on an item.
 * @module @berberine/shell/dock
 */
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { z } from 'zod'
import { LookSchema, type Look } from '../main-widget/schema.ts'
import { defaultGlyph, iconKey, LucideIcon } from '../main-widget/look-icon.tsx'
import './dock.css'

/** One state message of Electron main, parsed again at this boundary. */
const MessageSchema = z.object({
  items: z.array(z.object({ slug: z.string(), title: z.string(), value: z.string(), look: LookSchema.optional() })),
  hover: z.boolean(),
})
type DockState = z.infer<typeof MessageSchema>
type DockItem = DockState['items'][number]

/** The bridge of the bar preload in the dock page. */
interface DockBridge {
  onState(listener: (message: unknown) => void): () => void
  open(slug: string): void
}

declare global {
  interface Window {
    berberineDock?: DockBridge
  }
}

/** The look of an item from an older Host with no look: the default glyph on Bone. */
const fallbackLook = (item: DockItem): Look => ({ icon: { glyph: defaultGlyph(item.title, item.slug) }, color: '#E8E2D2', foreground: '#0A0A0B' })

/** The icon square of an item: 28 points, the icon 16 points high on the colour of the widget. */
function DockIcon({ item }: { item: DockItem }) {
  const look = item.look ?? fallbackLook(item)
  const fallback = defaultGlyph(item.title, item.slug)
  return (
    <span className="brnd-icon" data-brnd="icon" data-icon={iconKey(look.icon)} data-color={look.color} style={{ background: look.color, color: look.foreground }}>
      {'glyph' in look.icon ? look.icon.glyph : <LucideIcon name={look.icon.lucide} size={16} fallback={fallback} />}
    </span>
  )
}

/** The column of items. A click on an item asks Electron main to open its window. */
function Dock() {
  const [state, setState] = useState<DockState>({ items: [], hover: false })
  useEffect(() => window.berberineDock?.onState((value) => {
    const parsed = MessageSchema.safeParse(value)
    if (parsed.success) setState(parsed.data)
  }), [])
  return (
    <nav className="brnd-dock" data-brnd="dock" data-hover={String(state.hover)} aria-label="Minimised widgets">
      {state.items.map((item) => (
        <button key={item.slug} type="button" className="brnd-item" data-brnd="item" data-slug={item.slug} aria-label={`Open ${item.title}`}
          onClick={() => { window.berberineDock?.open(item.slug) }}>
          <span className="brnd-text">
            <span className="brnd-title" data-brnd="title">{item.title}</span>
            {item.value === '' ? null : <span className="brnd-value" data-brnd="value">{item.value}</span>}
          </span>
          <DockIcon item={item} />
        </button>
      ))}
    </nav>
  )
}

const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<Dock />)
