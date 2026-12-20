/**
 * The live slot (composable slot, unit `slot.page`, S1, S3, S7a): a second, small OpenUI renderer inside the fixed part
 * of a page. An agent changes its text, and nothing around it draws again. The slot reads the tools of the page with
 * `useToolProvider()` and the change count with `useChangeCount()`, so it needs no outer `Renderer.Root`. Its controls
 * use the `Ports` of `PortsContext`, the one instance of the page. `open`, `drop`, and `seen` go through `useCall()` with
 * the id of the slot. The errors of the open drawing go back to the host with `seen`, so the agent gets them in the answer of `draw` or
 * `edit`, and a new rev starts with none. A drawing that failed the rules of the host (`validated: false`) is never
 * mounted: mounting would run its queries. The slot shows its errors and makes no call.
 * @module @berberine/shell/slot/frame
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ACTION_STEPS, Renderer, useTriggerAction, type OpenUIError } from '@openuidev/react-lang'
import { useCall, useChangeCount, useToolProvider } from '@berberine/widget-kit'
import { widgetLibrary } from '../library.tsx'
import { BeforeContext, LooksContext, slotControls } from './controls.tsx'
import { Guard, SlotRunContext } from './guard.tsx'
import { SLOT_PARENTS } from './library.ts'
import { usePorts } from './ports.ts'
import type { Drawing, SlotData } from './use-slot.ts'
import './slot.css'

/** The library of the slot: the entries of `shadcn-widgets@1` and the slot parts with their controls. */
const slotLibrary = widgetLibrary.extend({ components: { add: Object.values(slotControls).map((component) => ({ component, slots: SLOT_PARENTS })) } })

/** OpenUI dims the content to 0.7 while a query loads. A refresh of the page must not dim the slot. */
const NO_FADE = { opacity: 1 }
const HINT = 'Ask the agent for controls. They come here.'

/** Runs the queries of the drawing again when the page reads its data again. */
function Refresh({ ids }: { ids: RefObject<string[]> }) {
  const changes = useChangeCount()
  const trigger = useTriggerAction()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (ids.current.length > 0) void trigger('', undefined, { steps: ids.current.map((statementId) => ({ type: ACTION_STEPS.Run, refType: 'query' as const, statementId })) })
  }, [changes, trigger, ids])
  return null
}

/** The renderer of one drawing. A new revision ends gestures before the replacement controls take input. */
function Drawn({ drawing, onError }: { drawing: Drawing, onError: (found: OpenUIError[]) => void }) {
  const tools = useToolProvider()
  const [looks] = useState(() => new Map<string, string[]>())
  const ids = useRef<string[]>([])
  return (
    <BeforeContext.Provider value={drawing.before}>
      <LooksContext.Provider value={looks}>
        <div className="sl-body">
          <Renderer.Root response={drawing.text} library={slotLibrary} toolProvider={tools} queryLoader={null} onError={onError}
            onParseResult={(result) => { ids.current = (result?.queryStatements ?? []).map((statement) => statement.statementId) }}>
            <Renderer.Content style={NO_FADE} />
            <Refresh ids={ids} />
          </Renderer.Root>
        </div>
      </LooksContext.Provider>
    </BeforeContext.Provider>
  )
}

/** The errors of one rev of the drawing: what the renderer found, and the parts that broke. */
interface RevErrors { rev: number, renderer: string[], broken: string[] }

/** The open drawing, live, or the hint when the slot has none. It sends `seen` for each rev. */
function Live({ drawing, rev, seenRev, id, hint }: { drawing: Drawing | undefined, rev: number, seenRev: number, id: string, hint: string }) {
  const call = useCall()
  const ports = usePorts()
  const errors = useRef<RevErrors>({ rev, renderer: [], broken: [] })
  const sent = useRef('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** The errors of this rev. The errors of another rev are gone. */
  const own = useCallback((): RevErrors => {
    if (errors.current.rev !== rev) errors.current = { rev, renderer: [], broken: [] }
    return errors.current
  }, [rev])
  const report = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const { renderer, broken } = own()
      const all = [...new Set([...renderer, ...broken, ...ports.takeProblems()])].map((text) => text.slice(0, 400)).slice(0, 20)
      const key = JSON.stringify([rev, all])
      if (key === sent.current) return
      sent.current = key
      void call('seen', { rev, errors: all, slot: id })
    }, 60)
  }, [rev, call, ports, id, own])
  const onBreak = useCallback((text: string) => { const now = own(); errors.current = { ...now, broken: [...now.broken, text] }; report() }, [own, report])
  const onError = useCallback((found: OpenUIError[]) => {
    errors.current = { ...own(), renderer: found.filter((error) => error.severity !== 'warning').map((error) => error.message) }
    report()
  }, [own, report])
  useEffect(() => {
    ports.onProblem = report
    if (seenRev !== rev) report()
    return () => { ports.onProblem = undefined }
  }, [ports, report, rev, seenRev])
  useEffect(() => () => { ports.clearProblems() }, [ports, rev])
  useEffect(() => { const pending = timer; return () => { clearTimeout(pending.current) } }, [])
  const run = useMemo(() => ({ rev, onBreak }), [rev, onBreak])
  if (drawing === undefined) return <p className="sl-empty">{hint}</p>
  return (
    <SlotRunContext.Provider value={run}>
      <Guard key={rev} rev={rev} onBreak={onBreak}>
        <Drawn drawing={drawing} onError={onError} />
      </Guard>
    </SlotRunContext.Provider>
  )
}

/** A drawing that failed the rules of the host: its name and errors, and no renderer, so it makes no call. */
function Repair({ drawing }: { drawing: Drawing }) {
  return (
    <div className="sl-repair" role="status">
      <span className="sl-name">{drawing.name}</span>
      <ul>{drawing.validationErrors.map((error, at) => <li key={`${String(at)} ${error}`}>{error}</li>)}</ul>
      <p>Ask the agent to draw it again.</p>
    </div>
  )
}

/** The props of {@link SlotFrame}. */
export interface SlotFrameProps {
  /** The answer of `get` of the widget. */
  data: SlotData
  /** The id of the slot in `data.slots`. */
  id?: string
  /** What the slot shows before the first drawing. */
  hint?: string
  className?: string
}

/** The frame of a slot: its drawings as tabs, and the open one, live. Put it under `PortsContext` of `useSlotPorts`. */
export function SlotFrame({ data, id = 'main', hint = HINT, className }: SlotFrameProps) {
  const call = useCall()
  const view = data.slots[id]
  const drawings = view?.drawings ?? []
  const open = view?.open ?? ''
  const drawing = drawings.find((one) => one.name === open)
  const rev = view?.rev ?? 0
  return (
    <section className={`sl-frame ${className ?? ''}`} aria-label="Controls for this moment">
      {drawings.length === 0 ? null : (
        <div className="sl-tabs" role="tablist">
          {drawings.map((one) => (
            <span key={one.name} className="sl-tab" data-on={one.name === open ? '' : undefined}>
              <button type="button" role="tab" aria-selected={one.name === open} onClick={() => { void call('open', { name: one.name, slot: id }) }}>{one.name}</button>
              <button type="button" className="sl-x" aria-label={`Take ${one.name} away`} onClick={() => { void call('drop', { name: one.name, slot: id }) }}>×</button>
            </span>
          ))}
        </div>
      )}
      {drawing !== undefined && drawing.validated !== true
        ? <Repair drawing={drawing} />
        : <Live drawing={drawing} rev={rev} seenRev={view?.seen.rev ?? rev} id={id} hint={hint} />}
    </section>
  )
}
