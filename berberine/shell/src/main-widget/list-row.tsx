import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { ChevronRight, Eye, EyeOff, Power, PowerOff, RotateCcw } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { dataHeld, eyeAction, eyeLabel, eyePressed, widgetOff } from './grid.ts'
import type { GroupId } from './groups.ts'
import { defaultGlyph, LookIcon } from './look-icon.tsx'
import { RowMenu, type MenuItem, type MenuPlace } from './row-menu.tsx'
import type { Widget } from './schema.ts'
import { BUSY_TEXT, ControlError, type Confirm, type DetailCache, type RowControl } from './widget-row.tsx'

export type OpenIntent = 'details' | 'look' | Confirm

function rowValue(widget: Widget, control: RowControl): string | undefined {
  if (control.busy !== undefined) return BUSY_TEXT[control.busy]
  if (widget.status.kind === 'failed') return widget.status.reason
  if (widget.status.kind === 'safe-mode' && !widgetOff(widget)) return 'Off in safe mode'
  return widget.chip
}

function menuItems(widget: Widget, control: RowControl, onOpen: (intent: OpenIntent) => void): MenuItem[] {
  const eye = eyeAction(widget)
  const off = widgetOff(widget)
  const items: MenuItem[] = []
  if (eye === 'open') items.push({ id: 'open', label: 'Open', run: () => { void control.run('open') } })
  if (eye === 'minimise') {
    items.push({ id: 'front', label: 'Open', run: () => { void control.run('open', { front: true }) } })
    items.push({ id: 'minimise', label: 'Minimise', run: () => { void control.run('minimise') } })
  }
  items.push({ id: 'details', label: 'Details', run: () => { onOpen('details') } })
  if (widget.look !== undefined) items.push({ id: 'look', label: 'Change look', run: () => { onOpen('look') } })
  items.push(off ? { id: 'turnOn', label: 'Turn on', run: () => { void control.run('turnOn') } } : { id: 'turnOff', label: 'Turn off', run: () => { void control.run('turnOff') } })
  if (widget.agent) items.push({ id: 'remove', label: 'Remove…', danger: true, run: () => { onOpen('remove') } })
  return items
}

function RowTurnOff({ control, name }: { control: RowControl, name: string }) {
  const busy = control.busy !== undefined
  return (
    <button type="button" className="brnem-row-tool" aria-disabled={busy} aria-label={`Turn off ${name}`} title={`Turn off ${name}`}
      onClick={(event) => { if (!busy && event.detail < 2) void control.run('turnOff') }} data-brne="row-turn-off">
      <PowerOff aria-hidden="true" />
    </button>
  )
}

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

export function ListRow({ widget, group, control, detail, onOpen }: {
  widget: Widget
  group: GroupId
  control: RowControl
  detail: DetailCache
  onOpen: (intent: OpenIntent) => void
}) {
  const name = widget.title ?? widget.slug
  const value = rowValue(widget, control)
  const [menu, setMenu] = useState<MenuPlace | undefined>(undefined)
  const row = useRef<HTMLDivElement>(null)
  const closeMenu = useCallback(() => {
    setMenu(undefined)
    row.current?.querySelector<HTMLElement>('[data-brne=row-toggle]')?.focus()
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
  return (
    <div ref={row} className="brnem-row" data-brne="row" data-menu={menu === undefined ? 'false' : 'true'} onContextMenu={openMenu} onKeyDown={menuKey}
      onPointerEnter={detail.fetch}>
      <button type="button" className="brnem-row-body" onClick={() => { onOpen('details') }} onFocus={detail.fetch} aria-label={`Details of ${name}`} data-brne="row-toggle">
        {widget.look === undefined ? <span className="brnem-row-icon" /> : <LookIcon look={widget.look} size={26} fallback={defaultGlyph(name, widget.slug)} />}
        <span className="brnem-row-title">{name}</span>
        {value === undefined ? null : <span className="brnem-row-value" data-brne={control.busy === undefined ? 'row-value' : 'row-busy'}>{value}</span>}
      </button>
      <span className="brnem-row-tools">
        {widget.stalePage === true && group !== 'attention' ? <StaleReload control={control} name={name} /> : null}
        {widgetOff(widget) ? null : <RowTurnOff control={control} name={name} />}
        <RowToggle widget={widget} group={group} control={control} name={name} />
      </span>
      {dataHeld(widget) ? (
        <Button variant="outline" size="xs" className="brnem-row-reload" disabled={control.busy !== undefined} onClick={() => { onOpen('startFresh') }} data-brne="start-fresh">
          <RotateCcw />{control.busy === 'startFresh' ? BUSY_TEXT.startFresh : 'Start fresh'}
        </Button>
      ) : group === 'attention' ? (
        <Button variant="outline" size="xs" className="brnem-row-reload" disabled={control.busy !== undefined} onClick={() => { void control.run('reload') }} data-brne="reload">
          <RotateCcw />{control.busy === 'reload' ? BUSY_TEXT.reload : 'Reload'}
        </Button>
      ) : null}
      <ChevronRight className="brnem-row-chevron" aria-hidden="true" />
      {menu === undefined ? null : <RowMenu label={`Actions of ${name}`} items={menuItems(widget, control, onOpen)} place={menu} onClose={closeMenu} />}
      <span className="brnem-row-error"><ControlError error={control.error} /></span>
    </div>
  )
}
