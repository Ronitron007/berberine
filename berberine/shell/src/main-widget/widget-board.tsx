/**
 * The Widgets tab (`main_widget.widgets`): a grid of tiles, the failed widgets as cards above it, and a detail view.
 * The grid follows the count of tiles (`grid.ts`). Each tile has an eye, a toggle button (Hide, Show, or Open), and an
 * on/off switch (Turn on or Turn off), and its body opens the detail. A card has the failure text and Reload. Show all and Hide all call `show`
 * or `hide` one time for each widget with a window, and show each refusal. The tiles read only the query `widgets`; the detail reads the query
 * `widget` (`widget-row.tsx`).
 * @module @berberine/shell/main-widget/widget-board
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, Eye, EyeOff, RotateCcw } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { Input } from '../ui/input.tsx'
import { Switch } from '../ui/switch.tsx'
import { useCall } from './call.tsx'
import { eyeAction, eyeLabel, eyePressed, hideAllSlugs, isCardStatus, matchesQuery, partitionWidgets, showAllSlugs, showsFilter, tileFace, tileLayout, widgetOff } from './grid.ts'
import { defaultGlyph, LookIcon } from './look-icon.tsx'
import { StatusPill } from './parts.tsx'
import type { Widget } from './schema.ts'
import { BUSY_TEXT, ControlError, DetailView, useDetail, useRowControl, type DetailCache, type RowControl } from './widget-row.tsx'

/** The second line of a tile: a call that waits, a refusal, or the face of the window. The text of a refusal shows under the body. */
function TileLine({ widget, control }: { widget: Widget, control: RowControl }) {
  if (control.busy !== undefined) return <span data-brne="row-busy">{BUSY_TEXT[control.busy]}</span>
  if (control.error !== undefined) return <span className="text-destructive" data-brne="row-refused">Refused</span>
  const face = tileFace(widget)
  if (face === 'off') return <>Off</>
  if (face === 'hidden') return <>Hidden</>
  return <>{widget.windowData?.minimised === true ? 'Minimised' : 'On screen'}</>
}

/**
 * One tile. The eye is a toggle button (`dock.eye.rules`): it is pressed while the window is open on screen, and a click
 * hides that window, or shows a hidden or a minimised window. On a tile that is off it does nothing. The switch turns the widget on or
 * off. The pointer on the body, or the focus, reads the query `widget` before a click opens the detail. A refusal of a
 * control shows its text and its next step under the body, as an alert.
 */
function TileFace({ widget, control, detail, onOpen }: { widget: Widget, control: RowControl, detail: DetailCache, onOpen: () => void }) {
  const name = widget.title ?? widget.slug
  const off = widgetOff(widget)
  const busy = control.busy !== undefined
  const eye = eyeAction(widget)
  const pressed = eyePressed(widget)
  const eyeName = eyeLabel(widget, name)
  // The eye calls its action only when it has one and no call of the tile waits.
  const eyeIdle = eye !== undefined && !busy
  return (
    <>
      {tileFace(widget) === 'shown' ? <span className="brnem-tile-strip" aria-hidden="true" data-brne="tile-strip" /> : null}
      <button type="button" className="brnem-tile-body" onClick={onOpen} onPointerEnter={detail.fetch} onFocus={detail.fetch}
        aria-label={`Open ${name}`} data-brne="row-toggle">
        <span className="brnem-tile-name">{widget.look === undefined ? null : <LookIcon look={widget.look} size={20} fallback={defaultGlyph(name, widget.slug)} />}<span className="brnem-tile-title">{name}</span></span>
        <span className="brnem-tile-sub"><TileLine widget={widget} control={control} /></span>
      </button>
      <span className="brnem-tile-tools">
        {/* The depth utilities of glass.css give the raised look, and the pressed look while the window is open on screen
            and during a press. An eye that does nothing gets no press look. main.css gives the fills. While a call waits,
            the eye is aria-disabled, not disabled: a disabled button can lose the focus, and then Space can not toggle it. */}
        <button type="button" className={eyeIdle ? 'brnem-eye brne-raised aria-pressed:brne-pressed active:brne-pressed' : 'brnem-eye brne-raised aria-pressed:brne-pressed'}
          aria-disabled={!eyeIdle} aria-pressed={pressed} aria-label={eyeName} title={eyeName}
          onClick={() => { if (eye !== undefined && !busy) void control.run(eye) }} data-brne="eye" data-action={eye ?? 'none'}>
          {pressed ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
        </button>
        <Switch checked={!off} disabled={busy} aria-label={`${off ? 'Turn on' : 'Turn off'} ${name}`}
          onCheckedChange={(on) => { void control.run(on ? 'turnOn' : 'turnOff') }} data-brne="power" />
      </span>
      <span className="sr-only"><StatusPill status={widget.status} /></span>
      {/* The refusal sits outside the body, so the aria-label of the body does not hide it. */}
      <span className="brnem-tile-error"><ControlError error={control.error} /></span>
    </>
  )
}

/** One card: a failed widget, or a widget that safe mode keeps off, with its failure text and Reload. */
function CardFace({ widget, control, detail, onOpen }: { widget: Widget, control: RowControl, detail: DetailCache, onOpen: () => void }) {
  const name = widget.title ?? widget.slug
  const reason = widget.status.kind === 'failed' ? widget.status.reason : widget.status.kind === 'safe-mode' ? widget.status.message : ''
  const busy = control.busy
  return (
    <>
      <button type="button" className="brnem-card-body" onClick={onOpen} onPointerEnter={detail.fetch} onFocus={detail.fetch} data-brne="row-toggle">
        <CircleAlert aria-hidden="true" />
        <span className="flex min-w-0 flex-col">
          <strong>{name}{widget.status.kind === 'safe-mode' ? ' is off in safe mode' : ' failed'}</strong>
          <span data-brne="card-reason">{reason}</span>
          {busy === undefined ? null : <span data-brne="row-busy">{BUSY_TEXT[busy]}</span>}
        </span>
      </button>
      <Button size="xs" disabled={busy !== undefined} onClick={() => { void control.run('reload') }} data-brne="reload">
        <RotateCcw />{busy === 'reload' ? BUSY_TEXT.reload : 'Reload'}
      </Button>
      <span className="sr-only"><StatusPill status={widget.status} /></span>
      <span className="brnem-card-error"><ControlError error={control.error} /></span>
    </>
  )
}

/** One widget: its tile, its card, or its detail. The widget keeps its control state and the focus across the three faces. */
function WidgetFace({ widget, open, lead, visible, onOpen, onBack, onChanged }: {
  widget: Widget
  open: boolean
  lead: boolean
  visible: boolean
  onOpen: () => void
  onBack: () => void
  onChanged: () => void
}) {
  const detail = useDetail(widget.slug)
  const control = useRowControl(widget.slug, () => { detail.invalidate(); onChanged() })
  const card = isCardStatus(widget.status.kind)
  // Focus follows the face: an open puts it on Back of the detail, and a close puts it on the body of the tile or card.
  // The first render moves no focus, so a detail that stays open across a tab switch keeps the focus where it is.
  const node = useRef<HTMLElement>(null)
  const wasOpen = useRef(open)
  useEffect(() => {
    if (wasOpen.current === open) return
    wasOpen.current = open
    node.current?.querySelector<HTMLElement>(open ? '[data-brne=detail-back]' : '[data-brne=row-toggle]')?.focus()
  }, [open])
  return (
    <article
      ref={node}
      className={open ? 'brnem-face' : card ? 'brnem-card brnem-face' : 'brnem-tile brnem-face'}
      data-brne="widget-row"
      data-slug={widget.slug}
      data-open={open ? 'true' : 'false'}
      data-face={card ? 'card' : tileFace(widget)}
      data-lead={lead ? 'true' : 'false'}
      hidden={!open && !visible}
    >
      {open ? <DetailView widget={widget} detail={detail} control={control} onBack={onBack} icon={widget.look === undefined ? null : <LookIcon look={widget.look} size={28} fallback={defaultGlyph(widget.title ?? widget.slug, widget.slug)} />} />
        : card ? <CardFace widget={widget} control={control} detail={detail} onOpen={onOpen} />
          : <TileFace widget={widget} control={control} detail={detail} onOpen={onOpen} />}
    </article>
  )
}

/**
 * The Widgets tab. `widgets` are the rows that the page could read, and `notices` tell of the rows that it could not
 * read. The detail takes the place of the grid until the operator goes back. A switch of the tab keeps it.
 */
export function WidgetBoard({ widgets, notices, onChanged }: { widgets: Widget[], notices?: ReactNode, onChanged: () => void }) {
  const call = useCall()
  const [openSlug, setOpenSlug] = useState<string | undefined>(undefined)
  const [query, setQuery] = useState('')
  const [batch, setBatch] = useState<'show' | 'hide' | undefined>(undefined)
  const [batchErrors, setBatchErrors] = useState<string[]>([])
  const batching = useRef(false)
  const slugs = widgets.map((widget) => widget.slug).join('\n')
  // A widget that goes away closes its detail.
  useEffect(() => {
    if (openSlug !== undefined && !slugs.split('\n').includes(openSlug)) setOpenSlug(undefined)
  }, [openSlug, slugs])

  const { cards, tiles } = partitionWidgets(widgets)
  const filtering = showsFilter(widgets.length)
  const shownQuery = filtering ? query : ''
  const visibleTiles = tiles.filter((widget) => matchesQuery(widget, shownQuery))
  const visibleCards = cards.filter((widget) => matchesQuery(widget, shownQuery))
  const layout = tileLayout(visibleTiles.length)
  const lead = layout.lead ? visibleTiles[0]?.slug : undefined
  const toShow = showAllSlugs(widgets)
  const toHide = hideAllSlugs(widgets)
  // The count is the set that Hide all acts on, the cards included, out of each widget of the tab.
  const onScreen = toHide.length

  async function runAll(kind: 'show' | 'hide'): Promise<void> {
    const targets = kind === 'show' ? toShow : toHide
    if (targets.length === 0 || batching.current) return
    batching.current = true
    setBatch(kind)
    setBatchErrors([])
    // Each widget gets its call, and each refusal shows. Show all keeps a minimised window as its chip (dock.eye.rules).
    const failures: string[] = []
    for (const slug of targets) {
      const answer = await call(kind, kind === 'show' ? { slug, keepMinimised: true } : { slug })
      if (!answer.ok) failures.push(`${slug}: ${answer.message}${answer.nextStep === undefined ? '' : ` ${answer.nextStep}`}`)
    }
    batching.current = false
    setBatch(undefined)
    setBatchErrors(failures)
    onChanged()
  }

  const face = (widget: Widget, isLead: boolean) => (
    <WidgetFace key={widget.slug} widget={widget} open={openSlug === widget.slug} lead={isLead} visible={matchesQuery(widget, shownQuery)}
      onOpen={() => { setOpenSlug(widget.slug) }} onBack={() => { setOpenSlug(undefined) }} onChanged={onChanged} />
  )
  return (
    <div className="brnem-board" data-brne="widget-table" data-open={openSlug === undefined ? 'false' : 'true'}>
      <div className="brnem-chrome">
        {notices}
        {widgets.length === 0 ? (
          <div className="flex flex-col items-center gap-1 py-8 text-center" data-brne="widget-table-empty">
            <span className="font-medium">No widgets yet</span>
            <span className="text-muted-foreground">An agent adds one with widget_install.</span>
          </div>
        ) : (
          <>
            <div className="brnem-board-head">
              <span className="brnem-kicker" data-brne="on-screen">On screen · {String(onScreen)} of {String(widgets.length)}</span>
              <span className="flex items-center gap-1">
                <Button variant="ghost" size="xs" data-brne="show-all" disabled={batch !== undefined || toShow.length === 0} onClick={() => { void runAll('show') }}>
                  <Eye />{batch === 'show' ? BUSY_TEXT.show : 'Show all'}
                </Button>
                <Button variant="ghost" size="xs" data-brne="hide-all" disabled={batch !== undefined || toHide.length === 0} onClick={() => { void runAll('hide') }}>
                  <EyeOff />{batch === 'hide' ? BUSY_TEXT.hide : 'Hide all'}
                </Button>
              </span>
            </div>
            {batchErrors.length === 0 ? null : (
              <ul className="brnem-batch-error" role="alert" data-brne="control-error">
                {batchErrors.map((line) => <li key={line}>{line}</li>)}
              </ul>
            )}
            {filtering ? (
              <Input value={query} onChange={(event) => { setQuery(event.target.value) }} placeholder={`Filter ${String(widgets.length)} widgets`}
                aria-label="Filter widgets" spellCheck={false} autoComplete="off" className="brnem-filter" data-brne="widget-filter" />
            ) : null}
            {shownQuery.trim() !== '' && visibleTiles.length === 0 && visibleCards.length === 0 ? <p className="brnem-tile-sub" data-brne="filter-empty">No widget matches the filter.</p> : null}
          </>
        )}
      </div>
      {widgets.length === 0 ? null : (
        <>
          {/* One parent for the cards and the tiles: a widget that moves between them keeps its key in one array, so React
              keeps its control state and its detail cache. The lead is always a tile. Each card spans the row above the tiles. */}
          <div className="brnem-grid" data-brne="grid" data-columns={String(layout.columns)} data-compact={layout.compact ? 'true' : 'false'}>
            {[...cards, ...tiles].map((widget) => face(widget, widget.slug === lead))}
          </div>
        </>
      )}
    </div>
  )
}
