import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Eye, EyeOff, Power, PowerOff, RotateCcw, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { Switch } from '../ui/switch.tsx'
import { dataHeld, eyeAction, isCardStatus, widgetOff } from './grid.ts'
import { ActionListView, StateView, StatusPill } from './parts.tsx'
import { useCall, useChangeCount } from '@berberine/widget-kit'
import { ProgramTextSchema, WidgetDetailSchema, type Widget, type WidgetDetail } from './schema.ts'
import { WidgetMemories } from './widget-memories.tsx'
import { WidgetName } from './widget-name.tsx'

function Field({ label, children }: { label: string, children: ReactNode }) {
  return (
    <>
      <dt className="pt-px text-muted-foreground">{label}</dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </>
  )
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>
}

function ProgramField({ slug, rev }: { slug: string, rev: number }) {
  const call = useCall()
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState<{ rev: number, text: string } | { error: string } | undefined>(undefined)
  const stale = loaded === undefined || ('rev' in loaded && loaded.rev !== rev)
  useEffect(() => {
    if (!open || !stale) return
    let live = true
    void call('program', { slug }).then((answer) => {
      if (!live) return
      if (!answer.ok) { setLoaded({ error: answer.message }); return }
      const parsed = ProgramTextSchema.safeParse(answer.result)
      setLoaded(parsed.success ? { rev: parsed.data.rev, text: parsed.data.text } : { error: 'The host gave a program in a shape that the page can not read.' })
    })
    return () => { live = false }
  }, [call, slug, open, stale])
  function toggle(): void {
    if (open && loaded !== undefined && 'error' in loaded) setLoaded(undefined)
    setOpen(!open)
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-2">
        <span className="tabular-nums">rev {rev}</span>
        <button type="button" className="brnem-link" aria-expanded={open} onClick={toggle} data-brne="program-toggle">
          {open ? 'Hide text' : 'Show text'}
        </button>
      </span>
      {!open ? null : loaded === undefined ? <div className="brne-skeleton" />
        : 'error' in loaded ? <span className="text-destructive-text">{loaded.error}</span>
          : <pre className="brnem-code" data-brne="program-text">{loaded.text}</pre>}
    </div>
  )
}

export type Control = 'open' | 'minimise' | 'setLayer' | 'setLock' | 'resetPosition' | 'turnOff' | 'turnOn' | 'remove' | 'reload' | 'startFresh'

export const BUSY_TEXT: Record<Control, string> = {
  open: 'Opening…',
  minimise: 'Minimising…',
  setLayer: 'Changing the layer…',
  setLock: 'Changing the lock…',
  resetPosition: 'Resetting the position…',
  turnOff: 'Turning off…',
  turnOn: 'Turning on…',
  remove: 'Removing…',
  reload: 'Reloading…',
  startFresh: 'Starting fresh…',
}

export interface RowControl {
  busy: Control | undefined
  error: { message: string, nextStep?: string } | undefined
  run: (control: Control, args?: Record<string, unknown>) => Promise<boolean>
  clearError: () => void
}

export function useRowControl(slug: string, onChanged: () => void): RowControl {
  const call = useCall()
  const [busy, setBusy] = useState<Control | undefined>(undefined)
  const [error, setError] = useState<{ message: string, nextStep?: string } | undefined>(undefined)
  async function run(control: Control, args: Record<string, unknown> = {}): Promise<boolean> {
    setBusy(control)
    setError(undefined)
    const answer = await call(control, { ...args, slug })
    setBusy(undefined)
    if (answer.ok) onChanged()
    else setError({ message: answer.message, ...(answer.nextStep === undefined ? {} : { nextStep: answer.nextStep }) })
    return answer.ok
  }
  return { busy, error, run, clearError: () => { setError(undefined) } }
}

export type Confirm = 'remove' | 'startFresh'

function confirmable(widget: Widget, confirm: Confirm | undefined): Confirm | undefined {
  if (confirm === 'remove') return widget.agent ? confirm : undefined
  return dataHeld(widget) ? confirm : undefined
}

function ConfirmBox({ id, label, action, busy, onRun, onCancel, children }: {
  id: string
  label: string
  action: string
  busy: boolean
  onRun: () => void
  onCancel: () => void
  children: ReactNode
}) {
  return (
    <div className="brnem-confirm" role="alertdialog" aria-label={label} data-brne={`${id}-confirm`}>
      <span className="text-foreground">{children}</span>
      <span className="flex justify-end gap-2">
        <Button variant="outline" size="xs" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button variant="destructive" size="xs" onClick={onRun} disabled={busy} data-brne={`${id}-confirm-button`}>{action}</Button>
      </span>
    </div>
  )
}

export function Controls({ widget, control, confirm, onOwnWindow = false }: { widget: Widget, control: RowControl, confirm?: Confirm | undefined, onOwnWindow?: boolean }) {
  const { busy, error } = control
  const [asked, setAsked] = useState(confirm)
  const confirming = confirmable(widget, asked)
  const name = widget.title ?? widget.slug

  async function run(which: Control): Promise<void> {
    await control.run(which)
    setAsked(undefined)
  }

  const off = widgetOff(widget)
  const eye = onOwnWindow ? undefined : eyeAction(widget)
  return (
    <div className="flex flex-col gap-2" data-brne="controls">
      {confirming === 'remove' ? (
        <ConfirmBox id="remove" label={`Remove ${name}`} action={busy === 'remove' ? BUSY_TEXT.remove : 'Remove'} busy={busy !== undefined}
          onRun={() => { void run('remove') }} onCancel={() => { setAsked(undefined) }}>
          Remove <strong className="font-medium">{name}</strong>? The widget and its window go away. Its state stays in storage.
        </ConfirmBox>
      ) : confirming === 'startFresh' ? (
        <ConfirmBox id="start-fresh" label={`Start ${name} fresh`} action={busy === 'startFresh' ? BUSY_TEXT.startFresh : 'Start fresh'} busy={busy !== undefined}
          onRun={() => { void run('startFresh') }} onCancel={() => { setAsked(undefined) }}>
          Start <strong className="font-medium">{name}</strong> fresh? It begins again as a new widget. The old data stays in the app's storage, but the widget does not use it again.
        </ConfirmBox>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          {eye === undefined ? null : (
            <Button size="xs" onClick={() => { void control.run('open', eye === 'minimise' ? { front: true } : {}) }} disabled={busy !== undefined}
              data-brne={eye === 'minimise' ? 'front' : 'open'}>
              <Eye />{busy === 'open' ? BUSY_TEXT.open : 'Open'}
            </Button>
          )}
          {eye !== 'minimise' ? null : (
            <Button variant="outline" size="xs" onClick={() => { void run('minimise') }} disabled={busy !== undefined} data-brne="minimise">
              <EyeOff />{busy === 'minimise' ? BUSY_TEXT.minimise : 'Minimise'}
            </Button>
          )}
          {off ? (
            <Button variant={eye === undefined ? 'default' : 'outline'} size="xs" onClick={() => { void run('turnOn') }} disabled={busy !== undefined} data-brne="turn-on">
              <Power />{busy === 'turnOn' ? BUSY_TEXT.turnOn : 'Turn on'}
            </Button>
          ) : (
            <Button variant="outline" size="xs" onClick={() => { void run('turnOff') }} disabled={busy !== undefined} data-brne="turn-off">
              <PowerOff />{busy === 'turnOff' ? BUSY_TEXT.turnOff : 'Turn off'}
            </Button>
          )}
          {dataHeld(widget) ? (
            <Button size="xs" onClick={() => { control.clearError(); setAsked('startFresh') }} disabled={busy !== undefined} data-brne="start-fresh">
              <RotateCcw />Start fresh
            </Button>
          ) : isCardStatus(widget.status.kind) || widget.stalePage === true ? (
            <Button variant="outline" size="xs" onClick={() => { void run('reload') }} disabled={busy !== undefined} data-brne="reload">
              <RotateCcw />{busy === 'reload' ? BUSY_TEXT.reload : 'Reload'}
            </Button>
          ) : null}
          {widget.agent ? (
            <Button variant="ghost" size="xs" className="brnem-remove" onClick={() => { control.clearError(); setAsked('remove') }}
              disabled={busy !== undefined} data-brne="remove">
              <Trash2 />Remove
            </Button>
          ) : null}
        </span>
      )}
      <ControlError error={error} />
    </div>
  )
}

export function ControlError({ error }: { error: RowControl['error'] }) {
  if (error === undefined) return null
  return (
    <span className="flex flex-col gap-0.5 text-xs" role="alert" data-brne="control-error">
      <span className="text-destructive-text">{error.message}</span>
      {error.nextStep === undefined ? null : <span className="text-muted-foreground">{error.nextStep}</span>}
    </span>
  )
}

function WindowRow({ dw, label, note, children }: { dw: string, label: string, note: ReactNode, children: ReactNode }) {
  return (
    <div className="brnem-setting-row" data-brne={dw}>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium text-foreground">{label}</span>
        <span className="text-[11px] text-muted-foreground">{note}</span>
      </span>
      <span className="flex flex-none items-center gap-2">{children}</span>
    </div>
  )
}

export function WindowFields({ widget, control }: { widget: Widget, control: RowControl }) {
  const { windowData } = widget
  if (windowData === undefined) {
    return <span className="text-[12px] text-muted-foreground" data-brne="no-window">No window</span>
  }
  const { layer, locked, x, y, chipX, chipY } = windowData
  const busy = control.busy !== undefined
  const position = x === undefined || y === undefined ? undefined : `${String(x)}, ${String(y)}`
  const hasChipPosition = chipX !== undefined && chipY !== undefined
  return (
    <div className="brnem-window">
      <WindowRow dw="window-state" label="Window" note="The floating window of the widget">
        <span className="tabular-nums" data-brne="window" data-window={windowData.minimised === true ? 'minimised' : 'on-screen'}>{windowData.minimised === true ? 'Minimised' : 'On screen'}</span>
      </WindowRow>
      <WindowRow dw="window-layer" label="On top" note={<span data-brne="layer" data-layer={layer}>{layer === 'top' ? 'On top' : 'Normal'}</span>}>
        <Switch checked={layer === 'top'} disabled={busy} aria-label="Keep the window above other windows"
          onCheckedChange={(top) => { void control.run('setLayer', { layer: top ? 'top' : 'normal' }) }} data-brne="layer-switch" />
      </WindowRow>
      <WindowRow dw="window-lock" label="Lock" note={<span data-brne="lock" data-locked={String(locked)}>{locked ? 'Locked' : 'Not locked'}</span>}>
        <Switch checked={locked} disabled={busy} aria-label="Lock the position of the window"
          onCheckedChange={(next) => { void control.run('setLock', { locked: next }) }} data-brne="lock-switch" />
      </WindowRow>
      <WindowRow dw="window-position" label="Position" note={<span className="tabular-nums" data-brne="position" data-position={position ?? 'default'}>{position ?? 'Default'}</span>}>
        <Button variant="outline" size="xs" onClick={() => { void control.run('resetPosition') }} disabled={busy || (position === undefined && !hasChipPosition)}
          title="Move the window to the default position" data-brne="reset-position">
          <RotateCcw />{control.busy === 'resetPosition' ? BUSY_TEXT.resetPosition : 'Reset position'}
        </Button>
      </WindowRow>
    </div>
  )
}

interface DetailRead {
  good: { at: number, detail: WidgetDetail } | undefined
  error: { at: number, message: string } | undefined
}

export interface DetailCache {
  read: DetailRead
  at: number
  fetch: () => void
  invalidate: () => void
}

export function useDetail(slug: string): DetailCache {
  const call = useCall()
  const changes = useChangeCount()
  const [own, setOwn] = useState(0)
  const at = changes + own
  const [read, setRead] = useState<DetailRead>({ good: undefined, error: undefined })
  const started = useRef(-1)
  const failed = useRef(-1)
  const fetch = useCallback(() => {
    if (started.current === at && failed.current !== at) return
    started.current = at
    failed.current = -1
    void call('widget', { slug }).then((answer) => {
      let message = answer.ok ? '' : answer.message
      if (answer.ok) {
        const parsed = WidgetDetailSchema.safeParse(answer.result)
        if (parsed.success) {
          const detail = parsed.data
          setRead((previous) => {
            if (previous.good !== undefined && previous.good.at > at) return previous
            return { good: { at, detail }, error: previous.error !== undefined && previous.error.at > at ? previous.error : undefined }
          })
          return
        }
        message = `The host gave the details in a shape that the page can not read: ${z.prettifyError(parsed.error)}`
      }
      if (started.current === at) failed.current = at
      setRead((previous) => (previous.good !== undefined && previous.good.at >= at) || (previous.error !== undefined && previous.error.at > at)
        ? previous
        : { good: previous.good, error: { at, message } })
    })
  }, [call, slug, at])
  return { read, at, fetch, invalidate: () => { setOwn((value) => value + 1) } }
}

function DetailFields({ slug, agent, detail }: { slug: string, agent: boolean, detail: WidgetDetail }) {
  const { catalog, state, program, actions, source, rows } = detail
  return (
    <>
      <Field label="Catalog">{catalog === undefined ? <Muted>Only a live widget has one</Muted> : <code className="font-mono text-[12px]">{catalog}</code>}</Field>
      <Field label="State">
        {state === undefined ? <Muted>No stored state</Muted> : (
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="tabular-nums">rev {state.rev}</span>
            <StateView data={state.data} />
          </div>
        )}
      </Field>
      <Field label="Program">{program === undefined ? <Muted>No stored program</Muted> : <ProgramField slug={slug} rev={program.rev} />}</Field>
      <Field label="Actions">{actions === undefined ? <Muted>Only a live widget lists them</Muted> : <ActionListView actions={actions} />}</Field>
      <Field label="Source">
        {source !== undefined ? <code className="block break-all font-mono text-[12px]" title={source}>{source}</code>
          : <Muted>{agent ? 'Unknown' : 'Built in'}</Muted>}
      </Field>
      <Field label="Row">
        {rows.length === 0 ? <Muted>No plugin row</Muted> : (
          <ul className="flex flex-col gap-1">
            {rows.map((row) => (
              <li key={row.entryId} className="flex min-w-0 flex-col">
                <span className="flex items-center gap-1.5">
                  <code className="truncate font-mono text-[12px]" title={row.entryId}>{row.id}</code>
                  {row.enabled ? null : <span className="brnem-kind">off</span>}
                </span>
                <code className="truncate font-mono text-[11px] text-muted-foreground">{row.name}</code>
              </li>
            ))}
          </ul>
        )}
      </Field>
    </>
  )
}

export function StatusCallout({ widget }: { widget: Widget }) {
  const { status } = widget
  const stale = widget.stalePage === true ? <div className="brnem-callout" data-tone="warn" data-brne="stale-page">The page comes from an older build of the app. Reload builds it again.</div> : null
  if (status.kind === 'failed') return <><div className="brnem-callout" data-tone="error"><strong>Failed.</strong> {status.reason}</div>{stale}</>
  if (status.kind === 'safe-mode') {
    return (<><div className="brnem-callout" data-tone="warn">
      <strong>Off in safe mode.</strong> {status.message}{widget.turnedOff === true ? ' The operator also turned it off.' : ''}
    </div>{stale}</>)
  }
  return stale
}

function kindLine(widget: Widget): string {
  const parts = [widget.agent ? 'Agent widget' : 'Built in']
  if (widgetOff(widget)) parts.push('Off')
  else if (widget.windowData !== undefined) parts.push(widget.windowData.minimised === true ? 'Minimised' : 'On screen')
  return parts.join(' · ')
}

export function DetailView({ widget, detail, control, onBack, onRenamed, icon, confirm }: { widget: Widget, detail: DetailCache, control: RowControl, onBack?: (() => void) | undefined, onRenamed: () => void, icon?: ReactNode, confirm?: Confirm | undefined }) {
  const { fetch } = detail
  useEffect(() => { fetch() }, [fetch])
  const [openAt] = useState(detail.at)
  const { good, error } = detail.read
  const loaded = good !== undefined && good.at >= openAt ? good.detail : undefined
  const failure = error !== undefined && error.at >= openAt ? error.message : undefined
  const rev = loaded?.state?.rev
  return (
    <div className="brnem-detail" data-brne="widget-details">
      {onBack === undefined ? null : <button type="button" className="brnem-back" onClick={onBack} data-brne="detail-back">‹ Widgets</button>}
      <div className="brnem-detail-head">
        {icon}
        <WidgetName widget={widget} onChanged={onRenamed}>
          {kindLine(widget)}
          {control.busy === undefined ? null : <span data-brne="row-busy"> · {BUSY_TEXT[control.busy]}</span>}
        </WidgetName>
        <StatusPill status={widget.status} />
      </div>
      <StatusCallout widget={widget} />
      <Controls widget={widget} control={control} confirm={confirm} onOwnWindow={onBack === undefined} />
      <section className="brnem-detail-section" aria-label="Window">
        <WindowFields widget={widget} control={control} />
      </section>
      <div className="brnem-detail-section brnem-detail-memories">
        <WidgetMemories widget={widget} memories={loaded?.memories} onChanged={detail.invalidate} />
      </div>
      {failure === undefined ? null : <span className="text-xs text-destructive-text" role="alert" data-brne="detail-error">{failure}</span>}
      <details className="brnem-facts" data-brne="facts">
        <summary>
          <span>Details</span>
          {loaded === undefined ? <span><code className="font-mono">{widget.slug}</code> · loading</span> : (
            <span data-brne="state-rev" data-rev={rev === undefined ? '' : String(rev)}>
              <code className="font-mono">{widget.slug}</code> · {rev === undefined ? 'no state' : `rev ${String(rev)}`}
            </span>
          )}
        </summary>
        <dl className="brnem-fields">
          {loaded === undefined ? <><dt className="sr-only">Details</dt><dd className="m-0"><div className="brne-skeleton" aria-busy="true" data-brne="detail-loading" /></dd></>
            : <DetailFields slug={widget.slug} agent={widget.agent} detail={loaded} />}
        </dl>
      </details>
    </div>
  )
}
