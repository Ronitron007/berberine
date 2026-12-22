/**
 * The controls and the fields of one widget (`main_widget.widgets`). The rows and the detail view of the Widgets tab
 * (`widget-board.tsx`, `list-row.tsx`) use them. The detail view reads the query `widget` of main. A row reads it when
 * the pointer enters it or its body gets focus, so the detail usually shows at once. On a change frame, only an open
 * detail reads `widget` again (`main_widget.refresh.prefetch`). The controls are Open and Minimise for a widget with a window
 * (`main_widget.window_state`), Turn off or Turn on, Reload for a failed widget, and Remove for an agent widget. A widget
 * with a window also shows its layer, its lock, and its position, with a switch for the layer, a switch for the lock,
 * and Reset position (`window_manager.panel`).
 * @module @berberine/shell/main-widget/widget-row
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Eye, EyeOff, Power, PowerOff, RotateCcw, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { Switch } from '../ui/switch.tsx'
import { eyeAction, isCardStatus, widgetOff } from './grid.ts'
import { ActionListView, StateView, StatusPill } from './parts.tsx'
import { useCall, useChangeCount } from '@berberine/widget-kit'
import { ProgramTextSchema, WidgetDetailSchema, type Widget, type WidgetDetail } from './schema.ts'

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

/** The program rev, and its text when the operator opens it. The text loads again when the rev changes. */
function ProgramField({ slug, rev }: { slug: string, rev: number }) {
  const call = useCall()
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState<{ rev: number, text: string } | { error: string } | undefined>(undefined)
  // A refusal stays until the operator closes the text. A text of another rev loads again.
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

export type Control = 'open' | 'minimise' | 'setLayer' | 'setLock' | 'resetPosition' | 'turnOff' | 'turnOn' | 'remove' | 'reload'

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
}

/**
 * The wait and the refusal of the controls of one widget. The widget keeps them, not its face: a move from the tile to
 * the detail, or a switch of the tab, does not lose a call that still waits, and the buttons stay off until it ends.
 */
export interface RowControl {
  busy: Control | undefined
  error: { message: string, nextStep?: string } | undefined
  /** Call the action `control` of main with the slug of the widget and `args`. */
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

/**
 * Open for a widget with a window: it opens a minimised window, and brings a window on screen to the front. Minimise for
 * a window on screen, Turn off or Turn on, Reload for a failed widget, a widget that safe mode keeps off, or a stale page
 * (`skins.old_pages`), and Remove for an agent widget. Remove asks first, or at once with `confirmRemove`. A refusal
 * shows below.
 */
export function Controls({ widget, control, confirmRemove = false }: { widget: Widget, control: RowControl, confirmRemove?: boolean }) {
  const { busy, error } = control
  const [confirming, setConfirming] = useState(confirmRemove && widget.agent)
  const name = widget.title ?? widget.slug

  async function run(which: Control): Promise<void> {
    await control.run(which)
    setConfirming(false)
  }

  // In safe mode the status stays safe-mode; `turnedOff` tells that the operator turned the widget off.
  const off = widgetOff(widget)
  const eye = eyeAction(widget)
  return (
    <div className="flex flex-col gap-2" data-brne="controls">
      {confirming ? (
        <div className="brnem-confirm" role="alertdialog" aria-label={`Remove ${name}`} data-brne="remove-confirm">
          <span className="text-foreground">
            Remove <strong className="font-medium">{name}</strong>? The widget and its window go away. Its state stays in storage.
          </span>
          <span className="flex justify-end gap-2">
            <Button variant="outline" size="xs" onClick={() => { setConfirming(false) }} disabled={busy !== undefined}>Cancel</Button>
            <Button variant="destructive" size="xs" onClick={() => { void run('remove') }} disabled={busy !== undefined} data-brne="remove-confirm-button">
              {busy === 'remove' ? BUSY_TEXT.remove : 'Remove'}
            </Button>
          </span>
        </div>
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
          {isCardStatus(widget.status.kind) || widget.stalePage === true ? (
            <Button variant="outline" size="xs" onClick={() => { void run('reload') }} disabled={busy !== undefined} data-brne="reload">
              <RotateCcw />{busy === 'reload' ? BUSY_TEXT.reload : 'Reload'}
            </Button>
          ) : null}
          {widget.agent ? (
            <Button variant="ghost" size="xs" className="brnem-remove" onClick={() => { control.clearError(); setConfirming(true) }}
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

/** The refusal of the last control, with its next step. */
export function ControlError({ error }: { error: RowControl['error'] }) {
  if (error === undefined) return null
  return (
    <span className="flex flex-col gap-0.5 text-xs" role="alert" data-brne="control-error">
      <span className="text-destructive-text">{error.message}</span>
      {error.nextStep === undefined ? null : <span className="text-muted-foreground">{error.nextStep}</span>}
    </span>
  )
}

/** One setting row of the window: a label, a note, and its control. */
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

/**
 * window_manager.panel: the state, the layer, the lock, and the position of the widget window, each with its
 * control. A switch or the reset calls one action of main. The values come from the last query `widgets`, so a change on
 * the pill of the window shows here when the change frame of the host runs the query again. The field Window shows
 * On screen or Minimised.
 */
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

/**
 * main_widget.refresh.prefetch: the answer of the query `widget` for one widget. `at` is the change count of the core when
 * the read started. An answer of an older count than the current one is stale.
 */
interface DetailRead {
  /**
   * The newest details. Details replace them only when their read started at the same or a newer count, also while a
   * later read runs, so frames that come faster than a read answers still bring each new answer. An error keeps them.
   */
  good: { at: number, detail: WidgetDetail } | undefined
  /** The error of a read newer than `good`. The next details of the same or a newer count clear it. */
  error: { at: number, message: string } | undefined
}

export interface DetailCache {
  read: DetailRead
  /** The current change count. */
  at: number
  /** Read `widget` of the widget, unless a read of the current count runs or gave the details. After an error, it reads again. */
  fetch: () => void
  /** Mark the answer as stale, after a control changed the widget. */
  invalidate: () => void
}

export function useDetail(slug: string): DetailCache {
  const call = useCall()
  const changes = useChangeCount()
  // A control changes the widget with no change frame for it. A local count makes the answer stale.
  const [own, setOwn] = useState(0)
  const at = changes + own
  const [read, setRead] = useState<DetailRead>({ good: undefined, error: undefined })
  // The count of the last read that started, and the count of the last read that gave an error.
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
          // Details of an older read than the details on screen are dropped. A read again after an error has the same
          // count, and its details replace the error.
          setRead((previous) => {
            if (previous.good !== undefined && previous.good.at > at) return previous
            return { good: { at, detail }, error: previous.error !== undefined && previous.error.at > at ? previous.error : undefined }
          })
          return
        }
        message = `The host gave the details in a shape that the page can not read: ${z.prettifyError(parsed.error)}`
      }
      if (started.current === at) failed.current = at
      // An error that is older than the details or the error on screen is dropped. Else it shows beside the details, which
      // stay.
      setRead((previous) => (previous.good !== undefined && previous.good.at >= at) || (previous.error !== undefined && previous.error.at > at)
        ? previous
        : { good: previous.good, error: { at, message } })
    })
  }, [call, slug, at])
  return { read, at, fetch, invalidate: () => { setOwn((value) => value + 1) } }
}

/** The fields of the query `widget`: the catalog, the state, the program, the actions, the source, and the rows. */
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

/** The failure text of a failed widget, or the text of safe mode, then the line of a stale page (`skins.old_pages`). */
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

/** The kind line of the detail: built in or agent widget, and the face of the window. */
function kindLine(widget: Widget): string {
  const parts = [widget.agent ? 'Agent widget' : 'Built in']
  if (widgetOff(widget)) parts.push('Off')
  else if (widget.windowData !== undefined) parts.push(widget.windowData.minimised === true ? 'Minimised' : 'On screen')
  return parts.join(' · ')
}

/**
 * The detail view of one widget (`main_widget.widgets.list`): the icon button of the look (`dock.look.panel`), the title,
 * the kind, and the status, then the controls, then the window, then the fields of the query `widget` under one closed
 * line, Details. That line shows the slug and the state rev.
 */
export function DetailView({ widget, detail, control, onBack, icon, confirmRemove }: { widget: Widget, detail: DetailCache, control: RowControl, onBack: () => void, icon?: ReactNode, confirmRemove?: boolean }) {
  const { fetch } = detail
  // An open detail reads `widget` at the open, and again at each change frame and after each control.
  useEffect(() => { fetch() }, [fetch])
  // At the open, an answer of a count before the open is stale: the detail shows the loading state until a newer answer
  // lands. After that, it keeps its fields on screen while it reads again, and each newer answer replaces them. A
  // failed read again keeps the fields, and its error shows beside them.
  const [openAt] = useState(detail.at)
  const { good, error } = detail.read
  const loaded = good !== undefined && good.at >= openAt ? good.detail : undefined
  const failure = error !== undefined && error.at >= openAt ? error.message : undefined
  const rev = loaded?.state?.rev
  return (
    <div className="brnem-detail" data-brne="widget-details">
      <button type="button" className="brnem-back" onClick={onBack} data-brne="detail-back">‹ Widgets</button>
      <div className="brnem-detail-head">
        {icon}
        <span className="flex min-w-0 flex-1 flex-col">
          <h2 className="brnem-detail-title">{widget.title ?? widget.slug}</h2>
          <span className="brnem-detail-sub">
            {kindLine(widget)}
            {control.busy === undefined ? null : <span data-brne="row-busy"> · {BUSY_TEXT[control.busy]}</span>}
          </span>
        </span>
        <StatusPill status={widget.status} />
      </div>
      <StatusCallout widget={widget} />
      <Controls widget={widget} control={control} confirmRemove={confirmRemove ?? false} />
      <section className="brnem-detail-section" aria-label="Window">
        <WindowFields widget={widget} control={control} />
      </section>
      {failure === undefined ? null : <span className="text-xs text-destructive-text" role="alert" data-brne="detail-error">{failure}</span>}
      <details className="brnem-facts" data-brne="facts">
        <summary>
          <span>Details</span>
          {/* The rev mark shows only with the fields of the query widget: no mark while they load. */}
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
