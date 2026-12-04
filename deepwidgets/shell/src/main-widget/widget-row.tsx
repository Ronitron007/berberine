/**
 * One row of the Widgets tab (`main_widget.widgets`). The head shows the title, the slug, and the status. A click opens
 * the details: the fields of the query `widget` of main, the window, and the controls Show or Hide for a widget with a
 * window (`main_widget.window_state`), Turn off or Turn on, and Remove. The row reads `widget` when the pointer enters
 * its head or the head gets focus, so the details usually show at once. On a change frame, only a row with open details
 * reads `widget` again; another row reads it again at the next pointer enter, focus, or open (`main_widget.refresh.prefetch`). A widget with a window also shows its layer,
 * its lock, and its position, with a switch for the layer, a switch for the lock, and Reset position
 * (`window_manager.panel`).
 * @module @deepwidgets/shell/main-widget/widget-row
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Eye, EyeOff, Power, PowerOff, RotateCcw, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { Switch } from '../ui/switch.tsx'
import { useCall } from './call.tsx'
import { ActionListView, StateView, StatusPill } from './parts.tsx'
import { useChangeCount } from '@deepwidgets/widget-kit'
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
        <button type="button" className="dwm-link" aria-expanded={open} onClick={toggle} data-dw="program-toggle">
          {open ? 'Hide text' : 'Show text'}
        </button>
      </span>
      {!open ? null : loaded === undefined ? <div className="dw-skeleton" />
        : 'error' in loaded ? <span className="text-destructive">{loaded.error}</span>
          : <pre className="dwm-code" data-dw="program-text">{loaded.text}</pre>}
    </div>
  )
}

type Control = 'show' | 'hide' | 'setLayer' | 'setLock' | 'resetPosition' | 'turnOff' | 'turnOn' | 'remove'

const BUSY_TEXT: Record<Control, string> = {
  show: 'Showing…',
  hide: 'Hiding…',
  setLayer: 'Changing the layer…',
  setLock: 'Changing the lock…',
  resetPosition: 'Resetting the position…',
  turnOff: 'Turning off…',
  turnOn: 'Turning on…',
  remove: 'Removing…',
}

/**
 * The wait and the refusal of the controls of one row. The row keeps them, not the details: a close of the row or a
 * switch of the tab does not lose a call that still waits, and the buttons stay off until it ends.
 */
interface RowControl {
  busy: Control | undefined
  error: { message: string, nextStep?: string } | undefined
  /** Call the action `control` of main with the slug of the row and `args`. */
  run: (control: Control, args?: Record<string, unknown>) => Promise<boolean>
  clearError: () => void
}

function useRowControl(slug: string, onChanged: () => void): RowControl {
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
 * Show or Hide for a widget with a window, Turn off or Turn on, and Remove for an agent widget. Remove asks first. A
 * refusal shows under the buttons.
 */
function Controls({ widget, control }: { widget: Widget, control: RowControl }) {
  const { busy, error } = control
  const [confirming, setConfirming] = useState(false)
  const name = widget.title ?? widget.slug

  async function run(which: Control): Promise<void> {
    await control.run(which)
    setConfirming(false)
  }

  // In safe mode the status stays safe-mode; `turnedOff` tells that the operator turned the widget off.
  const off = widget.turnedOff === true || widget.status.kind === 'turned-off'
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2.5" data-dw="controls">
      {confirming ? (
        <div className="dwm-confirm" role="alertdialog" aria-label={`Remove ${name}`} data-dw="remove-confirm">
          <span className="text-foreground">
            Remove <strong className="font-medium">{name}</strong>? The widget and its window go away. Its state stays in storage.
          </span>
          <span className="flex justify-end gap-2">
            <Button variant="outline" size="xs" onClick={() => { setConfirming(false) }} disabled={busy !== undefined}>Cancel</Button>
            <Button variant="destructive" size="xs" onClick={() => { void run('remove') }} disabled={busy !== undefined} data-dw="remove-confirm-button">
              {busy === 'remove' ? BUSY_TEXT.remove : 'Remove'}
            </Button>
          </span>
        </div>
      ) : (
        <span className="flex items-center gap-2">
          {widget.window === 'shown' ? (
            <Button variant="outline" size="xs" onClick={() => { void run('hide') }} disabled={busy !== undefined} data-dw="hide">
              <EyeOff />{busy === 'hide' ? BUSY_TEXT.hide : 'Hide'}
            </Button>
          ) : widget.window === 'hidden' ? (
            <Button variant="outline" size="xs" onClick={() => { void run('show') }} disabled={busy !== undefined} data-dw="show">
              <Eye />{busy === 'show' ? BUSY_TEXT.show : 'Show'}
            </Button>
          ) : null}
          {off ? (
            <Button size="xs" onClick={() => { void run('turnOn') }} disabled={busy !== undefined} data-dw="turn-on">
              <Power />{busy === 'turnOn' ? BUSY_TEXT.turnOn : 'Turn on'}
            </Button>
          ) : (
            <Button variant="outline" size="xs" onClick={() => { void run('turnOff') }} disabled={busy !== undefined} data-dw="turn-off">
              <PowerOff />{busy === 'turnOff' ? BUSY_TEXT.turnOff : 'Turn off'}
            </Button>
          )}
          {widget.agent ? (
            <Button variant="ghost" size="xs" className="dwm-remove" onClick={() => { control.clearError(); setConfirming(true) }}
              disabled={busy !== undefined} data-dw="remove">
              <Trash2 />Remove
            </Button>
          ) : null}
        </span>
      )}
      {error === undefined ? null : (
        <span className="flex flex-col gap-0.5" role="alert" data-dw="control-error">
          <span className="text-destructive">{error.message}</span>
          {error.nextStep === undefined ? null : <span className="text-muted-foreground">{error.nextStep}</span>}
        </span>
      )}
    </div>
  )
}

/**
 * window_manager.panel: the layer, the lock, and the position of the widget window, each with its control. A switch or
 * the reset calls one action of main. The value shows the window data of the last query, so a change on the bar of the
 * window shows here when the change frame of the host runs the query again.
 */
function WindowFields({ windowData, control }: { windowData: NonNullable<Widget['windowData']>, control: RowControl }) {
  const { layer, locked, x, y, chipX, chipY } = windowData
  const busy = control.busy !== undefined
  const position = x === undefined || y === undefined ? undefined : `${String(x)}, ${String(y)}`
  const hasChipPosition = chipX !== undefined && chipY !== undefined
  return (
    <>
      <Field label="Layer">
        <span className="flex items-center gap-2" data-dw="window-layer">
          <Switch checked={layer === 'top'} disabled={busy} aria-label="Keep the window above other windows"
            onCheckedChange={(top) => { void control.run('setLayer', { layer: top ? 'top' : 'normal' }) }} data-dw="layer-switch" />
          <span data-dw="layer" data-layer={layer}>{layer === 'top' ? 'On top' : 'Normal'}</span>
        </span>
      </Field>
      <Field label="Lock">
        <span className="flex items-center gap-2" data-dw="window-lock">
          <Switch checked={locked} disabled={busy} aria-label="Lock the position of the window"
            onCheckedChange={(next) => { void control.run('setLock', { locked: next }) }} data-dw="lock-switch" />
          <span data-dw="lock" data-locked={String(locked)}>{locked ? 'Locked' : 'Not locked'}</span>
        </span>
      </Field>
      <Field label="Position">
        <span className="flex items-center gap-2" data-dw="window-position">
          <span className="tabular-nums" data-dw="position" data-position={position ?? 'default'}>
            {position ?? <Muted>Default</Muted>}
          </span>
          <Button variant="outline" size="xs" onClick={() => { void control.run('resetPosition') }} disabled={busy || (position === undefined && !hasChipPosition)}
            title="Move the window to the default position" data-dw="reset-position">
            <RotateCcw />{control.busy === 'resetPosition' ? BUSY_TEXT.resetPosition : 'Reset position'}
          </Button>
        </span>
      </Field>
    </>
  )
}

/**
 * main_widget.refresh.prefetch: the answer of the query `widget` for one row. `at` is the change count of the core when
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

interface DetailCache {
  read: DetailRead
  /** The current change count. */
  at: number
  /** Read `widget` of the row, unless a read of the current count runs or gave the details. After an error, it reads again. */
  fetch: () => void
  /** Mark the answer as stale, after a control of the row changed the widget. */
  invalidate: () => void
}

function useDetail(slug: string): DetailCache {
  const call = useCall()
  const changes = useChangeCount()
  // A control of the row changes the widget with no change frame for the row. A local count makes the answer stale.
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
        {state === undefined ? <Muted><span data-dw="state-rev" data-rev="">No stored state</span></Muted> : (
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="tabular-nums" data-dw="state-rev" data-rev={String(state.rev)}>rev {state.rev}</span>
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
                  {row.enabled ? null : <span className="dwm-kind">off</span>}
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

function Details({ id, widget, detail, control }: { id: string, widget: Widget, detail: DetailCache, control: RowControl }) {
  const { status } = widget
  const { fetch } = detail
  // An open row reads `widget` at the open, and again at each change frame and after each control.
  useEffect(() => { fetch() }, [fetch])
  // At the open, an answer of a count before the open is stale: the row shows the loading state until a newer answer
  // lands. After that, the row keeps its details on screen while it reads again, and each newer answer replaces them. A
  // failed read again keeps the details, and its error shows beside them.
  const [openAt] = useState(detail.at)
  const { good, error } = detail.read
  const loaded = good !== undefined && good.at >= openAt ? good.detail : undefined
  const failure = error !== undefined && error.at >= openAt ? error.message : undefined
  const windowState = widget.window === 'shown' && widget.windowData?.minimised === true ? 'minimised' : widget.window
  const windowLabel = windowState === 'minimised' ? 'Minimised' : windowState === 'shown' ? 'Shown' : 'Hidden'
  return (
    <div id={id} className="flex flex-col gap-3 px-3 pb-3" data-dw="widget-details">
      {status.kind === 'failed' ? <div className="dwm-callout" data-tone="error"><strong>Failed.</strong> {status.reason}</div> : null}
      {status.kind === 'safe-mode' ? (
        <div className="dwm-callout" data-tone="warn">
          <strong>Off in safe mode.</strong> {status.message}{widget.turnedOff === true ? ' The operator also turned it off.' : ''}
        </div>
      ) : null}
      {failure === undefined ? null : <span className="text-destructive" role="alert" data-dw="detail-error">{failure}</span>}
      <dl className="dwm-fields">
        {loaded === undefined ? <><dt className="sr-only">Details</dt><dd className="m-0"><div className="dw-skeleton" aria-busy="true" data-dw="detail-loading" /></dd></>
          : <DetailFields slug={widget.slug} agent={widget.agent} detail={loaded} />}
        <Field label="Window">
          {windowState === undefined ? <Muted>No window</Muted>
            : <span data-dw="window" data-window={windowState}>{windowLabel}</span>}
        </Field>
        {widget.windowData === undefined ? null : <WindowFields windowData={widget.windowData} control={control} />}
      </dl>
      <Controls widget={widget} control={control} />
    </div>
  )
}

/** One widget: a head that opens and closes the details. */
export function WidgetRow({ widget, onChanged }: { widget: Widget, onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const detailsId = useId()
  const { slug, title, status, agent } = widget
  const detail = useDetail(slug)
  const control = useRowControl(slug, () => { detail.invalidate(); onChanged() })
  return (
    <li className="dwm-row" data-dw="widget-row" data-slug={slug} data-open={open ? 'true' : 'false'}>
      <button type="button" className="dwm-row-head" aria-expanded={open} aria-controls={detailsId} onClick={() => { setOpen(!open) }}
        onPointerEnter={detail.fetch} onFocus={detail.fetch} data-dw="row-toggle">
        <ChevronRight className="dwm-chevron" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium text-foreground">{title ?? slug}</span>
          <span className="truncate text-[11px] text-muted-foreground">
            {title === undefined ? null : <><code className="font-mono">{slug}</code> · </>}{agent ? 'agent widget' : 'built in'}
            {/* A closed row still shows a call that waits, and a refusal that came. */}
            {control.busy === undefined ? null : <span data-dw="row-busy"> · {BUSY_TEXT[control.busy]}</span>}
            {control.busy !== undefined || control.error === undefined ? null : <span className="text-destructive" data-dw="row-refused"> · refused</span>}
          </span>
        </span>
        <StatusPill status={status} />
      </button>
      {open ? <Details id={detailsId} widget={widget} detail={detail} control={control} /> : null}
    </li>
  )
}
