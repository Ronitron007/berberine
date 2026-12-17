/**
 * One row of the Widgets tab (`main_widget.widgets.list`): the icon on its colour at 26 points, the title, and the chip
 * value in muted text. At rest the row shows nothing else. On hover or keyboard focus it shows Turn off, the eye
 * (`dock.eye.rules`), and Details at its end; in the group Off, Turn on takes the place of Turn off and the eye. A row of
 * the group Needs attention shows the reason and Reload. A row of a widget with a stale page (`skins.old_pages`) keeps its
 * group, and on hover it shows Reload before Turn off, the eye, and Details. A click on the body does the main job of the
 * group (`groups.ts`, `rowJob`). A right click, Shift+F10, or the context menu key opens the menu of the row (`row-menu.tsx`).
 * @module @berberine/shell/main-widget/list-row
 */
import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { ChevronRight, Eye, EyeOff, Power, PowerOff, RotateCcw } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { eyeAction, eyeLabel, eyePressed, widgetOff } from './grid.ts'
import { rowJob, type GroupId } from './groups.ts'
import { defaultGlyph, LookIcon } from './look-icon.tsx'
import { RowMenu, type MenuItem, type MenuPlace } from './row-menu.tsx'
import type { Widget } from './schema.ts'
import { BUSY_TEXT, ControlError, type DetailCache, type RowControl } from './widget-row.tsx'

/** What the detail does when it opens from a row: nothing more, or open the look popover, or ask to confirm Remove. */
export type OpenIntent = 'details' | 'look' | 'remove'

/** The muted text after the title: a call that waits, the reason of a failure, or the chip value. */
function rowValue(widget: Widget, control: RowControl): string | undefined {
  if (control.busy !== undefined) return BUSY_TEXT[control.busy]
  if (widget.status.kind === 'failed') return widget.status.reason
  if (widget.status.kind === 'safe-mode' && !widgetOff(widget)) return 'Off in safe mode'
  return widget.chip
}

/** The items of the menu of a row. Remove is only for an agent widget. */
function menuItems(widget: Widget, control: RowControl, onOpen: (intent: OpenIntent) => void): MenuItem[] {
  const eye = eyeAction(widget)
  const off = widgetOff(widget)
  const items: MenuItem[] = []
  if (eye !== undefined) items.push({ id: eye, label: eye === 'minimise' ? 'Minimise' : 'Open', run: () => { void control.run(eye) } })
  items.push({ id: 'details', label: 'Details', run: () => { onOpen('details') } })
  if (widget.look !== undefined) items.push({ id: 'look', label: 'Change look', run: () => { onOpen('look') } })
  items.push(off ? { id: 'turnOn', label: 'Turn on', run: () => { void control.run('turnOn') } } : { id: 'turnOff', label: 'Turn off', run: () => { void control.run('turnOff') } })
  if (widget.agent) items.push({ id: 'remove', label: 'Remove…', danger: true, run: () => { onOpen('remove') } })
  return items
}

/**
 * Turn off of a row that is not off. While a call of the row waits, it is aria-disabled and calls nothing. The row moves
 * to the group Off after the call, so the second click of a double click lands on the next row: it calls nothing.
 */
function RowTurnOff({ control, name }: { control: RowControl, name: string }) {
  const busy = control.busy !== undefined
  return (
    <button type="button" className="brnem-row-tool" aria-disabled={busy} aria-label={`Turn off ${name}`} title={`Turn off ${name}`}
      onClick={(event) => { if (!busy && event.detail < 2) void control.run('turnOff') }} data-brne="row-turn-off">
      <PowerOff aria-hidden="true" />
    </button>
  )
}

/** The eye of a row, or Turn on in the group Off. While a call of the row waits, it is aria-disabled and calls nothing. */
function RowToggle({ widget, group, control, name }: { widget: Widget, group: GroupId, control: RowControl, name: string }) {
  const busy = control.busy !== undefined
  if (group === 'off') {
    return (
      <button type="button" className="brnem-row-tool" aria-disabled={busy} aria-label={`Turn on ${name}`} title={`Turn on ${name}`}
        onClick={() => { if (!busy) void control.run('turnOn') }} data-brne="turn-on">
        <Power aria-hidden="true" />
      </button>
    )
  }
  const eye = eyeAction(widget)
  if (eye === undefined) return null
  const pressed = eyePressed(widget)
  const label = eyeLabel(widget, name)
  return (
    <button type="button" className={busy ? 'brnem-eye brne-raised aria-pressed:brne-pressed' : 'brnem-eye brne-raised aria-pressed:brne-pressed active:brne-pressed'}
      aria-disabled={busy} aria-pressed={pressed} aria-label={label} title={label}
      onClick={() => { if (!busy) void control.run(eye) }} data-brne="eye" data-action={eye}>
      {pressed ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
    </button>
  )
}

/** skins.old_pages: Reload of a widget with a stale page, which builds its page again. While a call of the row waits, it calls nothing. */
function StaleReload({ control, name }: { control: RowControl, name: string }) {
  const busy = control.busy !== undefined
  const label = `Reload ${name}: its page comes from an older build of the app`
  return (
    <button type="button" className="brnem-row-tool" aria-disabled={busy} aria-label={label} title={label}
      onClick={() => { if (!busy) void control.run('reload') }} data-brne="stale-reload">
      <RotateCcw aria-hidden="true" />
    </button>
  )
}

/**
 * One row. `onOpen` opens the detail. The pointer on the row, or the focus, reads the query `widget` before a click opens
 * the detail (`main_widget.refresh.prefetch`).
 */
export function ListRow({ widget, group, control, detail, onOpen }: {
  widget: Widget
  group: GroupId
  control: RowControl
  detail: DetailCache
  onOpen: (intent: OpenIntent) => void
}) {
  const name = widget.title ?? widget.slug
  const job = rowJob(widget)
  const value = rowValue(widget, control)
  const [menu, setMenu] = useState<MenuPlace | undefined>(undefined)
  const row = useRef<HTMLDivElement>(null)
  const closeMenu = useCallback(() => {
    setMenu(undefined)
    row.current?.querySelector<HTMLElement>('[data-brne=row-toggle], [data-brne=details]')?.focus()
  }, [])
  function openMenu(event: MouseEvent<HTMLDivElement>): void {
    event.preventDefault()
    detail.fetch()
    setMenu({ x: event.clientX, y: event.clientY })
  }
  function menuKey(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
    event.preventDefault()
    const box = row.current?.getBoundingClientRect()
    setMenu({ x: (box?.left ?? 0) + 40, y: box?.bottom ?? 0 })
  }
  function runJob(): void {
    if (job === 'details') onOpen('details')
    else if (job !== undefined && control.busy === undefined) void control.run('open', job === 'front' ? { front: true } : {})
  }
  const body = (
    <>
      {widget.look === undefined ? <span className="brnem-row-icon" /> : <LookIcon look={widget.look} size={26} fallback={defaultGlyph(name, widget.slug)} />}
      <span className="brnem-row-title">{name}</span>
      {value === undefined ? null : <span className="brnem-row-value" data-brne={control.busy === undefined ? 'row-value' : 'row-busy'}>{value}</span>}
    </>
  )
  return (
    <div ref={row} className="brnem-row" data-brne="row" data-menu={menu === undefined ? 'false' : 'true'} onContextMenu={openMenu} onKeyDown={menuKey}
      onPointerEnter={detail.fetch}>
      {job === undefined
        ? <div className="brnem-row-body" data-brne="row-body">{body}</div>
        : (
          <button type="button" className="brnem-row-body" onClick={runJob} onFocus={detail.fetch}
            aria-label={job === 'details' ? `Details of ${name}` : job === 'front' ? `Bring ${name} to the front` : `Open ${name}`} data-brne="row-toggle" data-job={job}>
            {body}
          </button>
        )}
      <span className="brnem-row-tools">
        {widget.stalePage === true && group !== 'attention' ? <StaleReload control={control} name={name} /> : null}
        {widgetOff(widget) ? null : <RowTurnOff control={control} name={name} />}
        <RowToggle widget={widget} group={group} control={control} name={name} />
        <button type="button" className="brnem-row-tool" aria-label={`Details of ${name}`} title="Details" onClick={() => { onOpen('details') }}
          onFocus={detail.fetch} data-brne="details">
          <ChevronRight aria-hidden="true" />
        </button>
      </span>
      {group === 'attention' ? (
        <Button variant="outline" size="xs" className="brnem-row-reload" disabled={control.busy !== undefined} onClick={() => { void control.run('reload') }} data-brne="reload">
          <RotateCcw />{control.busy === 'reload' ? BUSY_TEXT.reload : 'Reload'}
        </Button>
      ) : null}
      {menu === undefined ? null : <RowMenu label={`Actions of ${name}`} items={menuItems(widget, control, onOpen)} place={menu} onClose={closeMenu} />}
      <span className="brnem-row-error"><ControlError error={control.error} /></span>
    </div>
  )
}
