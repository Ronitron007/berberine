/**
 * The section "Icons and colours" of the Settings tab (spec `dock`, part `dock.look.panel`), after the section MCP modes.
 * It has one row for each widget of the query `widgets`: the icon square, the title, an icon button, a colour button,
 * and Reset. The query does not list `main`. A button opens its picker under the row (`look-pickers.tsx`, a lazy
 * chunk). Each pick calls the action `setLook` of main with the slug and the changed field, and Reset calls
 * `resetLook`, which deletes both choices, so the look of the definition comes back. The runtime stores each pick as an
 * operator choice. The answer shows at once, and the next answer of the query replaces it. A refusal of the runtime,
 * such as `bad-look` for a glyph of three letters, shows under the rows. The calls of the section run one after the
 * other. Reset first closes the picker, so a colour that waits in the colour picker goes first, and Reset wins.
 * @module @berberine/shell/main-widget/looks-section
 */
import { lazy, Suspense, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Palette, RotateCcw, Shapes } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { useCall } from './call.tsx'
import { defaultGlyph, LookIcon } from './look-icon.tsx'
import { LookSchema, WidgetSchema, type Look, type Widget } from './schema.ts'
import { CallError, Loading, Section, SectionProblem, useAnswerUntilRefresh } from './settings.tsx'

const IconPicker = lazy(() => import('./look-pickers.tsx').then((module) => ({ default: module.IconPicker })))
const ColorPicker = lazy(() => import('./look-pickers.tsx').then((module) => ({ default: module.ColorPicker })))

/** The picker that is open: at most one in the section. */
type Open = { slug: string, kind: 'icon' | 'color' } | undefined

/** The answer of `setLook` and `resetLook` of main: the look after the write. */
const LookAnswerSchema = z.object({ slug: z.string(), look: LookSchema })

/** One row: the icon square, the title, the two picker buttons, Reset, and the open picker under them. */
function LookRow({ widget, look, open, busy, onOpen, onPick, onReset }: {
  widget: Widget
  look: Look
  open: Open
  busy: boolean
  onOpen: (kind: 'icon' | 'color' | undefined) => void
  onPick: (change: { icon: Look['icon'] } | { color: string }) => void
  onReset: () => void
}) {
  const name = widget.title ?? widget.slug
  const kind = open?.slug === widget.slug ? open.kind : undefined
  const buttons = useRef<HTMLDivElement>(null)
  const panel = `look-picker-${widget.slug}`
  function close(): void {
    onOpen(undefined)
    buttons.current?.querySelector<HTMLElement>(`[data-picker=${kind ?? 'icon'}]`)?.focus()
  }
  return (
    <li className="brnem-look-row" data-brne="look-row" data-slug={widget.slug} data-busy={busy ? 'true' : 'false'}
      onKeyDown={(event) => { if (event.key === 'Escape' && kind !== undefined) { event.stopPropagation(); close() } }}>
      <div className="brnem-setting-row">
        <span className="flex min-w-0 items-center gap-2">
          <LookIcon look={look} size={24} fallback={defaultGlyph(name, widget.slug)} />
          <span className="truncate font-medium text-foreground">{name}</span>
        </span>
        <div className="flex items-center gap-1" ref={buttons}>
          {(['icon', 'color'] as const).map((which) => (
            <Button key={which} variant="ghost" size="icon-sm" aria-expanded={kind === which} aria-controls={kind === which ? panel : undefined}
              aria-label={`${which === 'icon' ? 'Change the icon of' : 'Change the colour of'} ${name}`} title={which === 'icon' ? 'Icon' : 'Colour'}
              disabled={busy} onClick={() => { onOpen(kind === which ? undefined : which) }} data-brne="look-open" data-picker={which}>
              {which === 'icon' ? <Shapes /> : <Palette />}
            </Button>
          ))}
          <Button variant="ghost" size="icon-sm" aria-label={`Reset the icon and the colour of ${name}`} title="Reset" disabled={busy}
            onClick={onReset} data-brne="look-reset">
            <RotateCcw />
          </Button>
        </div>
      </div>
      {kind === undefined ? null : (
        <div id={panel} className="brnem-look-panel">
          <Suspense fallback={<Loading />}>
            {kind === 'icon'
              ? <IconPicker name={name} current={look.icon} onPick={(icon) => { onPick({ icon }) }} />
              : <ColorPicker name={name} color={look.color} onPick={(color) => { onPick({ color }) }} />}
          </Suspense>
        </div>
      )}
    </li>
  )
}

/** The section "Icons and colours". `widgets` is the answer of the query `widgets`, or null while it loads. */
export function LooksView({ widgets, refresh }: { widgets: unknown, refresh: () => void }) {
  const call = useCall()
  const [open, setOpen] = useState<Open>(undefined)
  const [busy, setBusy] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [kept, keep] = useAnswerUntilRefresh<{ slug: string, look: Look }>(widgets)
  const queue = useRef<Promise<void>>(Promise.resolve())
  if (widgets === null || widgets === undefined) return <Section title="Icons and colours" dw="settings-looks"><Loading /></Section>
  const parsed = z.array(WidgetSchema).safeParse(widgets)
  if (!parsed.success) return <Section title="Icons and colours" dw="settings-looks"><SectionProblem text={`The host gave the widgets in a shape that the page can not read: ${z.prettifyError(parsed.error)}`} /></Section>

  async function change(slug: string, name: 'setLook' | 'resetLook', args: Record<string, unknown>): Promise<void> {
    setBusy(slug)
    setError(undefined)
    const answer = await call(name, { slug, ...args })
    setBusy(undefined)
    if (!answer.ok) { setError(answer.message); return }
    const look = LookAnswerSchema.safeParse(answer.result)
    if (look.success) keep(look.data)
    if (name === 'resetLook') setOpen(undefined)
    refresh()
  }
  function run(slug: string, name: 'setLook' | 'resetLook', args: Record<string, unknown>): void {
    const next = (): Promise<void> => change(slug, name, args)
    queue.current = queue.current.then(next, next)
  }
  function reset(slug: string): void {
    flushSync(() => { setOpen(undefined) })
    run(slug, 'resetLook', {})
  }
  const rows = parsed.data.flatMap((widget) => widget.look === undefined ? [] : [{ widget, look: widget.look }])
  return (
    <Section title="Icons and colours" dw="settings-looks">
      <p className="brnem-section-note">The icon and the colour of each widget show on its tile and in the dock. Reset gives back the look of the widget.</p>
      {rows.length === 0 ? <p className="brnem-section-note" data-brne="looks-empty">No widgets yet.</p> : (
        <ul className="brnem-settings-list">
          {rows.map(({ widget, look }) => (
            <LookRow key={widget.slug} widget={widget} look={kept?.slug === widget.slug ? kept.look : look} open={open} busy={busy === widget.slug}
              onOpen={(kind) => { setOpen(kind === undefined ? undefined : { slug: widget.slug, kind }) }}
              onPick={(pick) => { run(widget.slug, 'setLook', pick) }} onReset={() => { reset(widget.slug) }} />
          ))}
        </ul>
      )}
      <CallError message={error} />
    </Section>
  )
}
