/**
 * The Widgets tab (`main_widget.widgets`): a tile grid, failed widgets as cards above it, and a detail view.
 * Each tile has an eye (show or hide) and an on/off switch (turn on or turn off). The body of a tile opens the detail,
 * which holds the controls, the window settings, and the facts. Show all and Hide all call show or hide for each window.
 * @module @deepwidgets/shell/main-widget/widget-board
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, Eye, EyeOff, LayoutGrid, RotateCcw } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { Input } from '../ui/input.tsx'
import { Switch } from '../ui/switch.tsx'
import { useCall } from './call.tsx'
import {
  hideAllSlugs,
  matchesQuery,
  partitionWidgets,
  showAllSlugs,
  showsFilter,
  tileFace,
  tileLayout,
  widgetOff,
} from './grid.ts'
import { StatusPill } from './parts.tsx'
import type { Widget } from './schema.ts'
import { BUSY_TEXT, Controls, StatusCallout, useRowControl, WidgetFacts, WindowFields, type RowControl } from './widget-row.tsx'

function faceLabel(widget: Widget): string {
  const face = tileFace(widget)
  if (face === 'off') return 'Off'
  if (face === 'hidden') return 'Hidden'
  return 'On screen'
}

function kindLine(widget: Widget): string {
  const parts = [widget.agent ? 'agent widget' : 'built in']
  if (widget.window === 'shown') parts.push('On screen')
  else if (widget.window === 'hidden') parts.push('Hidden')
  if (widgetOff(widget)) parts.push('Off')
  return parts.join(' · ')
}

function RevMark({ widget }: { widget: Widget }) {
  const rev = widget.state?.rev
  return <span className="sr-only" data-dw="state-rev" data-rev={rev === undefined ? '' : String(rev)}>{rev === undefined ? 'no state' : `rev ${String(rev)}`}</span>
}

function TileFace({ widget, control, onOpen }: { widget: Widget, control: RowControl, onOpen: () => void }) {
  const name = widget.title ?? widget.slug
  const face = tileFace(widget)
  const off = face === 'off'
  const busy = control.busy
  return (
    <>
      {face === 'shown' ? <span className="dwm-tile-strip" aria-hidden="true" /> : null}
      <button type="button" className="dwm-tile-body" onClick={onOpen} data-dw="row-toggle" aria-label={`Open ${name}`}>
        <span className="dwm-tile-title">{name}</span>
        <span className="dwm-tile-sub">
          {busy !== undefined ? <span data-dw="row-busy">{BUSY_TEXT[busy]}</span>
            : control.error !== undefined ? <span className="text-destructive" data-dw="row-refused">{control.error.message}</span>
              : faceLabel(widget)}
        </span>
      </button>
      <span className="dwm-tile-tools">
        {off || widget.window === undefined ? null : (
          <button type="button" className="dwm-eye" disabled={busy !== undefined} aria-label={widget.window === 'shown' ? `Hide ${name}` : `Show ${name}`}
            onClick={() => { void control.run(widget.window === 'shown' ? 'hide' : 'show') }}>
            {widget.window === 'shown' ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
          </button>
        )}
        <Switch checked={!off} disabled={busy !== undefined} className="dwm-switch" aria-label={`${off ? 'Turn on' : 'Turn off'} ${name}`}
          onCheckedChange={(on) => { void control.run(on ? 'turnOn' : 'turnOff') }} data-dw="power" />
      </span>
      <span className="sr-only"><StatusPill status={widget.status} /></span>
      <RevMark widget={widget} />
    </>
  )
}

function FailedFace({ widget, control, onOpen }: { widget: Widget, control: RowControl, onOpen: () => void }) {
  const name = widget.title ?? widget.slug
  const reason = widget.status.kind === 'failed' ? widget.status.reason : widget.status.kind === 'safe-mode' ? widget.status.message : ''
  const busy = control.busy
  return (
    <>
      <button type="button" className="dwm-failed-body" onClick={onOpen} data-dw="row-toggle">
        <CircleAlert aria-hidden="true" />
        <span className="flex min-w-0 flex-col">
          <strong>{name}{widget.status.kind === 'safe-mode' ? ' off in safe mode' : ' failed'}</strong>
          <span>{reason}</span>
          {busy === undefined ? null : <span data-dw="row-busy">{BUSY_TEXT[busy]}</span>}
        </span>
      </button>
      <Button size="xs" className="dwm-teal-button" disabled={busy !== undefined} data-dw="reload"
        onClick={() => { void control.run('reload') }}>
        <RotateCcw />{busy === 'reload' ? BUSY_TEXT.reload : 'Reload'}
      </Button>
      <span className="sr-only"><StatusPill status={widget.status} /></span>
      <RevMark widget={widget} />
      {control.error === undefined ? null : (
        <span className="dwm-failed-error" role="alert" data-dw="control-error">{control.error.message}</span>
      )}
    </>
  )
}

function DetailFace({ widget, control, onBack }: { widget: Widget, control: RowControl, onBack: () => void }) {
  const name = widget.title ?? widget.slug
  const rev = widget.state === undefined ? 'no state' : `rev ${String(widget.state.rev)}`
  return (
    <>
      <button type="button" className="dwm-back" onClick={onBack} data-dw="detail-back">‹ Widgets</button>
      <div className="dwm-detail-head">
        <span className="flex min-w-0 flex-col">
          <h2 className="dwm-detail-title">{name}</h2>
          <span className="dwm-tile-sub">{kindLine(widget)}{control.busy === undefined ? null : <span data-dw="row-busy"> · {BUSY_TEXT[control.busy]}</span>}</span>
        </span>
        <StatusPill status={widget.status} />
      </div>
      <StatusCallout widget={widget} />
      <Controls widget={widget} control={control} />
      <section className="dwm-detail-section">
        <h3 className="dwm-kicker">Window</h3>
        {widget.windowData === undefined ? <span className="text-[12px] text-muted-foreground">No window</span> : <WindowFields windowData={widget.windowData} control={control} />}
      </section>
      <details className="dwm-facts" data-dw="widget-details">
        <summary>
          <span>Details</span>
          <span data-dw="state-rev" data-rev={widget.state === undefined ? '' : String(widget.state.rev)}>{widget.slug} · {rev}</span>
        </summary>
        <WidgetFacts widget={widget} />
      </details>
    </>
  )
}

function WidgetFace({ widget, open, lead, query, onOpen, onBack, onChanged }: {
  widget: Widget
  open: boolean
  lead: boolean
  query: string
  onOpen: () => void
  onBack: () => void
  onChanged: () => void
}) {
  const control = useRowControl(widget.slug, onChanged)
  const pinned = widget.status.kind === 'failed' || widget.status.kind === 'safe-mode'
  const visible = matchesQuery(widget, query)
  return (
    <article
      className={open ? 'dwm-detail dwm-face' : pinned ? 'dwm-failed dwm-face' : 'dwm-tile dwm-face'}
      data-dw="widget-row"
      data-slug={widget.slug}
      data-open={open ? 'true' : 'false'}
      data-face={tileFace(widget)}
      data-lead={lead ? 'true' : 'false'}
      hidden={!open && !visible}
    >
      {open ? <DetailFace widget={widget} control={control} onBack={onBack} />
        : pinned ? <FailedFace widget={widget} control={control} onOpen={onOpen} />
          : <TileFace widget={widget} control={control} onOpen={onOpen} />}
    </article>
  )
}

/**
 * The Widgets tab. `widgets` is the list the page could read. `notices` are rows the page could not read.
 * The detail view replaces the grid until the operator goes back, and a switch of the tab keeps it.
 */
export function WidgetBoard({ widgets, notices, onChanged }: { widgets: Widget[], notices?: ReactNode, onChanged: () => void }) {
  const call = useCall()
  const [openSlug, setOpenSlug] = useState<string | undefined>(undefined)
  const [query, setQuery] = useState('')
  const [batch, setBatch] = useState<'show' | 'hide' | undefined>(undefined)
  const [batchError, setBatchError] = useState<string | undefined>(undefined)
  const batching = useRef(false)
  const slugs = widgets.map((widget) => widget.slug).join('\n')
  useEffect(() => {
    if (openSlug !== undefined && !slugs.split('\n').includes(openSlug)) setOpenSlug(undefined)
  }, [openSlug, slugs])

  const { pinned, tiles } = partitionWidgets(widgets)
  const visibleTiles = tiles.filter((widget) => matchesQuery(widget, query))
  const visiblePinned = pinned.filter((widget) => matchesQuery(widget, query))
  const layout = tileLayout(visibleTiles.length)
  const lead = layout.lead ? visibleTiles[0]?.slug : undefined
  const onScreen = tiles.filter((widget) => widget.window === 'shown').length
  const toShow = showAllSlugs(widgets)
  const toHide = hideAllSlugs(widgets)

  async function runAll(kind: 'show' | 'hide'): Promise<void> {
    const targets = kind === 'show' ? toShow : toHide
    if (targets.length === 0 || batching.current) return
    batching.current = true
    setBatch(kind)
    setBatchError(undefined)
    let failure: string | undefined
    for (const slug of targets) {
      const answer = await call(kind, { slug })
      if (!answer.ok) { failure = answer.message; break }
    }
    batching.current = false
    setBatch(undefined)
    if (failure !== undefined) setBatchError(failure)
    onChanged()
  }

  const open = openSlug !== undefined
  return (
    <div className="dwm-board" data-dw="widget-table" data-open={open ? 'true' : 'false'}>
      <div className="dwm-chrome">
        <header className="dwm-widgets-head">
          <span className="flex min-w-0 items-center gap-2">
            <span className="dwm-mark" aria-hidden="true"><LayoutGrid /></span>
            <strong className="truncate text-sm font-semibold">deepWidgets</strong>
          </span>
          <span className="flex items-center gap-1">
            <Button variant="ghost" size="xs" data-dw="show-all" disabled={batch !== undefined || toShow.length === 0} onClick={() => { void runAll('show') }}>
              <Eye />{batch === 'show' ? BUSY_TEXT.show : 'Show all'}
            </Button>
            <Button variant="ghost" size="xs" data-dw="hide-all" disabled={batch !== undefined || toHide.length === 0} onClick={() => { void runAll('hide') }}>
              <EyeOff />{batch === 'hide' ? BUSY_TEXT.hide : 'Hide all'}
            </Button>
          </span>
        </header>
        {batchError === undefined ? null : <p className="dwm-batch-error" role="alert" data-dw="control-error">{batchError}</p>}
        {notices}
        {widgets.length === 0 ? (
          <div className="flex flex-col items-center gap-1 py-8 text-center" data-dw="widget-table-empty">
            <span className="font-medium">No widgets yet</span>
            <span className="text-muted-foreground">An agent adds one with widget_install.</span>
          </div>
        ) : (
          <>
            {showsFilter(widgets.length) ? (
              <Input value={query} onChange={(event) => { setQuery(event.target.value) }} placeholder={`Filter ${String(widgets.length)} widgets`}
                aria-label="Filter widgets" spellCheck={false} autoComplete="off" className="dwm-filter" data-dw="widget-filter" />
            ) : null}
            {tiles.length === 0 ? null : <p className="dwm-kicker" data-dw="on-screen">On screen · {String(onScreen)} of {String(tiles.length)}</p>}
            {query.trim() !== '' && visibleTiles.length === 0 && visiblePinned.length === 0 ? <p className="dwm-tile-sub">No widgets match this filter.</p> : null}
          </>
        )}
      </div>
      {widgets.length === 0 ? null : (
        <>
          <div className="dwm-pinned">
            {pinned.map((widget) => (
              <WidgetFace key={widget.slug} widget={widget} open={openSlug === widget.slug} lead={false} query={query}
                onOpen={() => { setOpenSlug(widget.slug) }} onBack={() => { setOpenSlug(undefined) }} onChanged={onChanged} />
            ))}
          </div>
          <div className="dwm-grid" data-columns={String(layout.columns)} data-compact={layout.compact ? 'true' : 'false'}>
            {tiles.map((widget) => (
              <WidgetFace key={widget.slug} widget={widget} open={openSlug === widget.slug} lead={widget.slug === lead} query={query}
                onOpen={() => { setOpenSlug(widget.slug) }} onBack={() => { setOpenSlug(undefined) }} onChanged={onChanged} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
