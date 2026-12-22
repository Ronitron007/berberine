/**
 * The Widgets tab (`main_widget.widgets`, `main_widget.widgets.list`): one calm list of rows in groups, and the detail
 * view in place of the list. The groups are Needs attention, On screen, Minimised, and Off (`groups.ts`). Each
 * group sits on one plate, and the line above it gives the name, the count, and Open all or Minimise all. The group Off
 * starts closed, and its line gives the count and the titles. With more than ten widgets, a filter field shows above
 * the list. The rows read only the query `widgets`; the detail reads the query `widget` (`widget-row.tsx`).
 * @module @berberine/shell/main-widget/widget-board
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { Input } from '../ui/input.tsx'
import { useCall } from '@berberine/widget-kit'
import { showsFilter } from './grid.ts'
import { groupBatch, listItems, type Group, type GroupId, type PlatePlace } from './groups.ts'
import { ListRow, type OpenIntent } from './list-row.tsx'
import { LookButton } from './look-popover.tsx'
import type { Widget } from './schema.ts'
import { BUSY_TEXT, DetailView, useDetail, useRowControl } from './widget-row.tsx'

/** The detail that is open, and what it does when it opens. */
interface Open { slug: string, intent: OpenIntent }

/**
 * The DOM event of Electron main that opens the detail of one widget, for Settings… of a dock item (`dock.window.menu`).
 * Its `detail` is the slug. Same name as `PANEL_DETAIL_EVENT` of `apps/desktop/src/berberine-panel-detail.ts`. Electron main sends it
 * again until the detail shows, because the board mounts only after the first show of the panel and the first query. The Panel
 * also shows the Widgets tab at this event (`library.tsx`).
 */
export const DETAIL_EVENT = 'berberine-panel-detail'

/**
 * The slug that the last {@link DETAIL_EVENT} asks for, until its row is in the list. The event clears the filter, so
 * the filter can not hide the detail. A Back or an open by the operator ends the wait.
 */
function useDetailRequest(setQuery: (query: string) => void): [string | undefined, (slug: string | undefined) => void] {
  const [wanted, setWanted] = useState<string | undefined>(undefined)
  useEffect(() => {
    const request = (event: Event): void => {
      const slug: unknown = event instanceof CustomEvent ? event.detail : undefined
      if (typeof slug !== 'string' || slug === '') return
      setQuery('')
      setWanted(slug)
    }
    window.addEventListener(DETAIL_EVENT, request)
    return () => { window.removeEventListener(DETAIL_EVENT, request) }
  }, [setQuery])
  return [wanted, setWanted]
}

/**
 * One widget: its row or its detail. The widget keeps its control state, its detail cache, and the focus across the two
 * faces, and while it moves between the groups.
 */
function WidgetFace({ widget, group, place, open, visible, onOpen, onBack, onChanged }: {
  widget: Widget
  group: GroupId
  place: PlatePlace
  open: Open | undefined
  visible: boolean
  onOpen: (intent: OpenIntent) => void
  onBack: () => void
  onChanged: () => void
}) {
  const detail = useDetail(widget.slug)
  const control = useRowControl(widget.slug, () => { detail.invalidate(); onChanged() })
  // Focus follows the face: an open puts it on Back of the detail, and a close puts it on the body of the row. The
  // first render moves no focus, so a detail that stays open across a tab switch keeps the focus where it is.
  const node = useRef<HTMLElement>(null)
  const shown = open !== undefined
  const wasOpen = useRef(shown)
  useEffect(() => {
    if (wasOpen.current === shown) return
    wasOpen.current = shown
    node.current?.querySelector<HTMLElement>(shown ? '[data-brne=detail-back]' : '[data-brne=row-toggle]')?.focus()
  }, [shown])
  // The first click of a double click on a row opens the detail, so the second click lands on a control of the detail.
  // It must not press that control.
  const runBeganOnRow = useRef(false)
  function dropSecondClick(event: MouseEvent): void {
    if (event.detail < 2) runBeganOnRow.current = !shown
    else if (shown && runBeganOnRow.current) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  return (
    <article ref={node} className="brnem-face" onClickCapture={dropSecondClick} data-brne="widget-row" data-slug={widget.slug} data-open={shown ? 'true' : 'false'}
      data-group={group} data-place={place} hidden={!shown && !visible}>
      {open !== undefined
        ? <DetailView widget={widget} detail={detail} control={control} onBack={onBack} confirmRemove={open.intent === 'remove'}
            icon={<LookButton widget={widget} open={open.intent === 'look'} onChanged={onChanged} />} />
        : <ListRow widget={widget} group={group} control={control} detail={detail} onOpen={onOpen} />}
    </article>
  )
}

/** The line above a group. The line of Off is a button that opens and closes the group. */
function GroupHead({ group, closed, batch, onBatch, onToggle }: {
  group: Group<Widget>
  closed: boolean
  batch: GroupId | undefined
  onBatch: () => void
  onToggle: () => void
}) {
  const count = `${group.name} · ${String(group.widgets.length)}`
  if (group.id === 'off') {
    return (
      <button type="button" className="brnem-group-head brnem-off-head" aria-expanded={!closed} onClick={onToggle} data-brne="group-head" data-group="off">
        <ChevronRight aria-hidden="true" className="brnem-off-chevron" />
        <span className="flex-none">{count}</span>
        {closed ? <span className="brnem-off-titles">{group.widgets.map((widget) => widget.title ?? widget.slug).join(', ')}</span> : null}
      </button>
    )
  }
  const action = groupBatch(group.id)
  return (
    <div className="brnem-group-head" data-brne="group-head" data-group={group.id}>
      <span>{count}</span>
      {action === undefined ? null : (
        <Button variant="ghost" size="xs" className="brnem-group-batch" disabled={batch !== undefined} onClick={onBatch}
          data-brne={`${action}-all`}>
          {batch === group.id ? BUSY_TEXT[action] : action === 'minimise' ? 'Minimise all' : 'Open all'}
        </Button>
      )}
    </div>
  )
}

/**
 * Open all or Minimise all of one group: one call of `open` or `minimise` for each widget of the group, one after the
 * other. Each refusal shows above the list.
 */
function useBatch(onChanged: () => void): { running: GroupId | undefined, errors: string[], run: (group: Group<Widget>) => void } {
  const call = useCall()
  const [running, setRunning] = useState<GroupId | undefined>(undefined)
  const [errors, setErrors] = useState<string[]>([])
  const busy = useRef(false)
  async function runAll(group: Group<Widget>): Promise<void> {
    const action = groupBatch(group.id)
    if (action === undefined || busy.current) return
    busy.current = true
    setRunning(group.id)
    setErrors([])
    const failures: string[] = []
    for (const { slug } of group.widgets) {
      const answer = await call(action, { slug })
      if (!answer.ok) failures.push(`${slug}: ${answer.message}${answer.nextStep === undefined ? '' : ` ${answer.nextStep}`}`)
    }
    busy.current = false
    setRunning(undefined)
    setErrors(failures)
    onChanged()
  }
  return { running, errors, run: (group) => { void runAll(group) } }
}

/**
 * The Widgets tab. `widgets` are the rows that the page could read, and `notices` tell of the rows that it could not
 * read. The detail takes the place of the list until the operator goes back. A switch of the tab keeps it.
 */
export function WidgetBoard({ widgets, notices, onChanged }: { widgets: Widget[], notices?: ReactNode, onChanged: () => void }) {
  const [open, setOpen] = useState<Open | undefined>(undefined)
  const [query, setQuery] = useState('')
  const [offOpen, setOffOpen] = useState(false)
  const batch = useBatch(onChanged)
  const [wanted, setWanted] = useDetailRequest(setQuery)
  const slugs = widgets.map((widget) => widget.slug).join('\n')
  // A widget that goes away closes its detail.
  useEffect(() => {
    if (open !== undefined && !slugs.split('\n').includes(open.slug)) setOpen(undefined)
  }, [open, slugs])
  // Settings… of a dock item: the detail opens once its row is in the list.
  useEffect(() => {
    if (wanted === undefined || !slugs.split('\n').includes(wanted)) return
    setOpen({ slug: wanted, intent: 'details' })
    setWanted(undefined)
  }, [wanted, slugs, setWanted])
  const filtering = showsFilter(widgets.length)
  const shownQuery = filtering ? query : ''
  // One parent for the lines and the rows: a widget that moves between the groups keeps its key in one array, so React
  // keeps its control state and its detail cache.
  const items = listItems(widgets, shownQuery, offOpen)
  return (
    <div className="brnem-board" data-brne="widget-table" data-open={open === undefined ? 'false' : 'true'}>
      <div className="brnem-chrome">
        {notices}
        {widgets.length === 0 ? (
          <div className="flex flex-col items-center gap-1 py-8 text-center" data-brne="widget-table-empty">
            <span className="font-medium">No widgets yet</span>
            <span className="text-muted-foreground">An agent adds one with widget_install.</span>
          </div>
        ) : null}
        {filtering ? (
          <label className="brnem-filter">
            <Search aria-hidden="true" />
            <Input value={query} onChange={(event) => { setQuery(event.target.value) }} placeholder="Find a widget"
              aria-label="Filter widgets" spellCheck={false} autoComplete="off" data-brne="widget-filter" />
          </label>
        ) : null}
        {batch.errors.length === 0 ? null : (
          <ul className="brnem-batch-error" role="alert" data-brne="control-error">{batch.errors.map((line) => <li key={line}>{line}</li>)}</ul>
        )}
        {shownQuery.trim() !== '' && !items.some((item) => item.kind === 'head') ? <p className="brnem-section-note" data-brne="filter-empty">No widget matches the filter.</p> : null}
      </div>
      <div className="brnem-list" data-brne="widget-list" tabIndex={0} role="region" aria-label="Widgets">
        {items.map((item) => item.kind === 'head'
          ? <GroupHead key={`head:${item.group.id}`} group={item.group} closed={item.closed} batch={batch.running}
              onBatch={() => { batch.run(item.group) }} onToggle={() => { setOffOpen(!offOpen) }} />
          : <WidgetFace key={item.widget.slug} widget={item.widget} group={item.group} place={item.place} visible={item.visible}
              open={open?.slug === item.widget.slug ? open : undefined}
              onOpen={(intent) => { setWanted(undefined); setOpen({ slug: item.widget.slug, intent }) }}
              onBack={() => { setWanted(undefined); setOpen(undefined) }} onChanged={onChanged} />)}
      </div>
    </div>
  )
}
