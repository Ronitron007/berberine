import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { z } from 'zod'
import { LookSchema, type Look } from '../main-widget/schema.ts'
import { defaultGlyph, iconKey, LucideIcon } from '../main-widget/look-icon.tsx'
import { freshAttention, jiggleMarks } from './attention.ts'
import '../scroll-thumb.ts'
import './dock.css'

const MessageSchema = z.object({
  items: z.array(z.object({ slug: z.string(), title: z.string(), value: z.string(), look: LookSchema.optional(), attentionAt: z.number().optional() })),
  hover: z.boolean(),
  shown: z.boolean(),
})
type DockMessage = z.infer<typeof MessageSchema>
type DockItem = DockMessage['items'][number]
type DockState = DockMessage & { readonly jiggles: ReadonlySet<string> }

const JIGGLE = 'brnd-jiggle'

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

const fallbackLook = (item: DockItem): Look => ({ icon: { glyph: defaultGlyph(item.title, item.slug) }, color: 'var(--dsw-alias-interactive-bg-hover-solid)', foreground: 'var(--dsw-alias-label-primary)' })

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

function Dock() {
  const [state, setState] = useState<DockState>({ items: [], hover: false, shown: false, jiggles: new Set() })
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
    const { items, shown } = parsed.data
    const fresh = freshAttention(items, seen.current, Date.now(), !shown || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    setState((current) => ({ ...parsed.data, jiggles: shown ? jiggleMarks(current.jiggles, items, fresh) : new Set() }))
  }), [])
  const settle = (slug: string): void => {
    setState((current) => ({ ...current, jiggles: new Set([...current.jiggles].filter((mark) => mark !== slug)) }))
  }
  if (state.items.length === 0) return null
  return (
    <nav ref={column} className="brnd-dock" data-brnd="dock" data-hover={String(state.hover)} data-shown={String(state.shown)} aria-label="Minimised widgets">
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
