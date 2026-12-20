/**
 * The page of the dock (spec `dock`, part `dock.window`): the third entry of the shell build, `dock.html`. Electron main
 * loads it in the dock window from dsh-app://app/widget/dock.html, with the bar preload. The preload gives this page its
 * only bridge, `window.berberineDock`: the state of Electron main, the click on an item, and the right click on an item. The page reads no host
 * route. A right click on an item asks Electron main for the menu of the item (`dock.window.menu`). Each item shows the icon of the widget on its colour, with the same Lucide loader as the tiles of the panel
 * (`LucideIcon` of `look-icon.tsx`). On hover, Electron main makes the dock wide, and each item also shows its title and
 * its chip value. The page draws one soft surface, and no border, badge, or stripe on an item. An item whose widget asked
 * for attention shows a dot, and it jiggles one time for a new attention (`dock.attention`, `attention.ts`).
 * @module @berberine/shell/dock
 */
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { z } from 'zod'
import { LookSchema, type Look } from '../main-widget/schema.ts'
import { defaultGlyph, iconKey, LucideIcon } from '../main-widget/look-icon.tsx'
import { freshAttention, jiggleMarks } from './attention.ts'
import '../scroll-thumb.ts'
import './dock.css'

/** One state message of Electron main, parsed again at this boundary. */
const MessageSchema = z.object({
  items: z.array(z.object({ slug: z.string(), title: z.string(), value: z.string(), look: LookSchema.optional(), attentionAt: z.number().optional() })),
  hover: z.boolean(),
})
type DockMessage = z.infer<typeof MessageSchema>
type DockItem = DockMessage['items'][number]
/** The state of the page: the last message, and the slugs whose item jiggles now. */
type DockState = DockMessage & { readonly jiggles: ReadonlySet<string> }

/** The name of the CSS animation of the jiggle in dock.css. */
const JIGGLE = 'brnd-jiggle'

/** The bridge of the bar preload in the dock page. */
interface DockBridge {
  onState(listener: (message: unknown) => void): () => void
  open(slug: string): void
  menu(slug: string): void
}

declare global {
  interface Window {
    berberineDock?: DockBridge
  }
}

/** The look of an item from an older Host with no look: the default glyph in the text colour on the muted fill of the skin. */
const fallbackLook = (item: DockItem): Look => ({ icon: { glyph: defaultGlyph(item.title, item.slug) }, color: 'var(--dsw-alias-interactive-bg-hover-solid)', foreground: 'var(--dsw-alias-label-primary)' })

/**
 * The icon square of an item: 28 points, the icon 16 points high on the colour of the widget. With an attention, the dot
 * sits at its top-right corner. While `jiggle` is true, the CSS of the mark runs the jiggle one time, and its end calls
 * `settle`.
 */
function DockIcon({ item, jiggle, settle }: { item: DockItem, jiggle: boolean, settle: () => void }) {
  const look = item.look ?? fallbackLook(item)
  const fallback = defaultGlyph(item.title, item.slug)
  return (
    <span className="brnd-icon" data-brnd="icon" data-icon={iconKey(look.icon)} data-color={look.color} data-jiggle={jiggle ? 'true' : undefined}
      style={{ background: look.color, color: look.foreground }} onAnimationEnd={(event) => { if (event.animationName === JIGGLE) settle() }}>
      {'glyph' in look.icon ? look.icon.glyph : <LucideIcon name={look.icon.lucide} size={16} fallback={fallback} />}
      {item.attentionAt === undefined ? null : <span className="brnd-dot" data-brnd="dot" />}
    </span>
  )
}

/**
 * The column of items. A click on an item asks Electron main to open its window. A column that scrolls goes to a new
 * item (`window_manager.one_state.rules`). The first items of a start leave it at the top.
 */
function Dock() {
  const [state, setState] = useState<DockState>({ items: [], hover: false, jiggles: new Set() })
  const seen = useRef(new Map<string, number>())
  const column = useRef<HTMLElement>(null)
  const known = useRef(new Set<string>())
  useEffect(() => {
    const fresh = known.current.size === 0 ? -1 : state.items.findLastIndex((item) => !known.current.has(item.slug))
    if (fresh !== -1) column.current?.children[fresh]?.scrollIntoView({ block: 'nearest' })
    known.current = new Set(state.items.map((item) => item.slug))
  }, [state.items])
  useEffect(() => window.berberineDock?.onState((value) => {
    const parsed = MessageSchema.safeParse(value)
    if (!parsed.success) return
    const { items } = parsed.data
    const fresh = freshAttention(items, seen.current, Date.now(), window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    setState((current) => ({ ...parsed.data, jiggles: jiggleMarks(current.jiggles, items, fresh) }))
  }), [])
  const settle = (slug: string): void => {
    setState((current) => ({ ...current, jiggles: new Set([...current.jiggles].filter((mark) => mark !== slug)) }))
  }
  return (
    <nav ref={column} className="brnd-dock" data-brnd="dock" data-hover={String(state.hover)} aria-label="Minimised widgets">
      {state.items.map((item) => (
        <button key={item.slug} type="button" className="brnd-item" data-brnd="item" data-slug={item.slug}
          aria-label={item.attentionAt === undefined ? `Open ${item.title}` : `Open ${item.title}, it asks for your attention`}
          onClick={() => { window.berberineDock?.open(item.slug) }}
          onContextMenu={(event) => { event.preventDefault(); window.berberineDock?.menu(item.slug) }}>
          <span className="brnd-text">
            <span className="brnd-title" data-brnd="title">{item.title}</span>
            {item.value === '' ? null : <span className="brnd-value" data-brnd="value">{item.value}</span>}
          </span>
          <DockIcon item={item} jiggle={state.jiggles.has(item.slug)} settle={() => { settle(item.slug) }} />
        </button>
      ))}
    </nav>
  )
}

const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<Dock />)
