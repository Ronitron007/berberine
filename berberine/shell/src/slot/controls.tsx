/**
 * The controls that an agent draws in a slot (composable slot, unit `slot.page`), moved from the prototype
 * `parts/slot/page/parts.tsx`. Each one names a port by its id, so it needs no action in the program: the engine hears
 * a move at once, and the host gets the value when the user lets go. A gesture ends with one commit at pointerup, at
 * pointercancel, at a lost pointer capture, and at an unmount in the middle of it (S5). Compare ends the same way (S6).
 * Each View is exported, so the fixed part of a page can use it too. `slotControls` binds a View to each part of
 * `parts.ts`, the one definition of its name, description, and props.
 * @module @berberine/shell/slot/controls
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { defineComponent } from '@openuidev/react-lang'
import { Part } from './guard.tsx'
import { slotParts, type Port } from './parts.ts'
import { usePort, usePorts, useValues, type Value, type Values } from './ports.ts'

type NumberPort = Extract<Port, { kind: 'number' }>
interface Range { min: number, max: number, log: boolean }

/** The values from before the open drawing, for Compare. */
export const BeforeContext = createContext<Values>({})
/** The ports of all Look buttons of the open drawing. A Look first takes back what another Look did. */
export const LooksContext = createContext<Map<string, string[]>>(new Map())

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))
const toUnit = (v: number, r: Range): number => clamp(r.max === r.min ? 0 : r.log ? Math.log(v / r.min) / Math.log(r.max / r.min) : (v - r.min) / (r.max - r.min), 0, 1)
const fromUnit = (t: number, r: Range): number => (r.log ? r.min * (r.max / r.min) ** t : r.min + (r.max - r.min) * t)
const rangeOf = (port: NumberPort, min?: number, max?: number): Range => {
  const low = clamp(min ?? port.min, port.min, port.max)
  const high = clamp(max ?? port.max, port.min, port.max)
  return { min: Math.min(low, high), max: Math.max(low, high), log: port.curve === 'log' && Math.min(low, high) > 0 }
}
const stepped = (v: number, port: NumberPort): number => (port.step === undefined ? v : Number((Math.round(v / port.step) * port.step).toFixed(6)))

/** The text of a number value, with its unit. */
export function shown(v: number, port: NumberPort): string {
  const span = port.max - port.min
  const text = port.unit === '%' ? String(Math.round(v * 100)) : span > 100 ? String(Math.round(v)) : span > 10 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2)
  return port.unit === undefined ? text : `${text}${port.unit === '%' ? '' : ' '}${port.unit}`
}

/** A wrong port name shows in the slot, and goes back to the agent in `draw`, `edit`, or `get`. */
export function Missing({ id, want }: { id: string, want: string }) {
  const ports = usePorts()
  const text = `"${id}" is not a ${want} port. ${want} ports: ${[...ports.list.values()].filter((p) => p.kind === want).map((p) => p.id).join(', ')}`
  useEffect(() => { if (ports.list.size > 0) ports.problem(text) }, [ports, text])
  return <span className="sl-missing">No control named {id}</span>
}
function useKind<K extends Port['kind']>(id: string, kind: K): Extract<Port, { kind: K }> | undefined {
  const port = usePorts().list.get(id)
  return port?.kind === kind ? port as Extract<Port, { kind: K }> : undefined
}

/**
 * One gesture on ports: `start` holds them, and `end` commits them once. A second `end`, such as the lost capture after
 * a pointerup, does nothing. An unmount in the middle of a gesture ends it, so its last live value is saved.
 */
function useGesture() {
  const ports = usePorts()
  const held = useRef<{ pointer: number, ids: string[] } | undefined>(undefined)
  const finish = useCallback(() => {
    const gesture = held.current
    if (!gesture) return
    held.current = undefined
    ports.commit(gesture.ids)
  }, [ports])
  useEffect(() => finish, [finish])
  const start = (e: ReactPointerEvent<HTMLElement>, ids: string[], capture = true): boolean => {
    if (held.current) return false
    if (capture) e.currentTarget.setPointerCapture(e.pointerId)
    else e.currentTarget.releasePointerCapture(e.pointerId)
    held.current = { pointer: e.pointerId, ids }
    ports.hold(ids)
    return true
  }
  const active = (e: ReactPointerEvent<HTMLElement>): boolean => held.current?.pointer === e.pointerId
  const end = (e: ReactPointerEvent<HTMLElement>): void => { if (active(e)) finish() }
  return { active, start, end }
}

/** The pointer handlers that end a gesture. */
const ends = (end: (e: ReactPointerEvent<HTMLElement>) => void) => ({ onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end })

/** A drag, the keys, and the wheel of one control with a value from 0 to 1. */
export function useDial(ids: string[], read: () => number, write: (t: number) => void, travel = 150) {
  const ports = usePorts()
  const gesture = useGesture()
  const drag = useRef<{ x: number, y: number, t: number } | undefined>(undefined)
  const nudge = (by: number): void => { ports.hold(ids); write(clamp(read() + by, 0, 1)); ports.commit(ids) }
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (!gesture.start(e, ids)) return
      drag.current = { x: e.clientX, y: e.clientY, t: read() }
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current
      if (d === undefined || !gesture.active(e)) return
      const moved = (d.y - e.clientY) + (e.clientX - d.x)
      write(clamp(d.t + moved / (e.shiftKey ? travel * 5 : travel), 0, 1))
    },
    ...ends(gesture.end),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const by = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 0.02 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -0.02 : e.key === 'PageUp' ? 0.1 : e.key === 'PageDown' ? -0.1 : e.key === 'Home' ? -1 : e.key === 'End' ? 1 : 0
      if (by !== 0) { e.preventDefault(); nudge(by) }
    },
  }
}

const SWEEP = 270
/** The ring of a knob at `t`, from 0 to 1. */
export function Dial({ t, big = false }: { t: number, big?: boolean }) {
  const r = 42
  const length = 2 * Math.PI * r * (SWEEP / 360)
  return (
    <span className={big ? 'sl-dial sl-dial-big' : 'sl-dial'}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="sl-arc" cx="50" cy="50" r={r} strokeDasharray={`${String(length)} 999`} transform="rotate(135 50 50)" />
        <circle className="sl-arc sl-arc-on" cx="50" cy="50" r={r} strokeDasharray={`${String(length * t)} 999`} transform="rotate(135 50 50)" style={t < 0.004 ? { opacity: 0 } : undefined} />
      </svg>
      <span className="sl-cap" style={{ transform: `rotate(${String(-135 + SWEEP * t)}deg)` }}><i /></span>
    </span>
  )
}

interface NumberProps { port: string, label?: string | undefined, min?: number | undefined, max?: number | undefined }

/** The round knob of a number port. */
export function KnobView({ port, label, min, max }: NumberProps) {
  const ports = usePorts()
  const value = usePort(port)
  const def = useKind(port, 'number')
  const range = def === undefined ? { min: 0, max: 1, log: false } : rangeOf(def, min, max)
  const read = (): number => { const v = ports.values[port]; return typeof v === 'number' ? toUnit(v, range) : 0 }
  const dial = useDial([port], read, (t) => { if (def !== undefined) ports.live({ [port]: stepped(fromUnit(t, range), def) }) })
  if (def === undefined) return <Missing id={port} want="number" />
  const v = typeof value === 'number' ? value : def.start
  const name = label ?? def.label
  return (
    <div className="sl-knob" role="slider" tabIndex={0} aria-label={name} aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={v} aria-valuetext={shown(v, def)}
      title="Drag up or down. Double click for the first value." onDoubleClick={() => { ports.set({ [port]: def.start }) }} {...dial}>
      <Dial t={toUnit(v, range)} />
      <span className="sl-name">{name}</span>
      <span className="sl-value">{shown(v, def)}</span>
    </div>
  )
}

/** The wide slider of a number port. */
export function FaderView({ port, label, min, max }: NumberProps) {
  const ports = usePorts()
  const value = usePort(port)
  const def = useKind(port, 'number')
  const track = useRef<HTMLDivElement>(null)
  const gesture = useGesture()
  const range = def === undefined ? { min: 0, max: 1, log: false } : rangeOf(def, min, max)
  const read = (): number => { const v = ports.values[port]; return typeof v === 'number' ? toUnit(v, range) : 0 }
  const keys = useDial([port], read, (t) => { if (def !== undefined) ports.live({ [port]: stepped(fromUnit(t, range), def) }) })
  if (def === undefined) return <Missing id={port} want="number" />
  const v = typeof value === 'number' ? value : def.start
  const at = (e: ReactPointerEvent): void => {
    const box = track.current?.getBoundingClientRect()
    if (box !== undefined) ports.live({ [port]: stepped(fromUnit(clamp((e.clientX - box.left) / box.width, 0, 1), range), def) })
  }
  const name = label ?? def.label
  return (
    <div className="sl-fader">
      <span className="sl-fader-top"><span className="sl-name">{name}</span><span className="sl-value">{shown(v, def)}</span></span>
      <div className="sl-track" ref={track} role="slider" tabIndex={0} aria-label={name} aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={v} aria-valuetext={shown(v, def)}
        onKeyDown={keys.onKeyDown} onDoubleClick={() => { ports.set({ [port]: def.start }) }}
        onPointerDown={(e) => { if (gesture.start(e, [port])) at(e) }}
        onPointerMove={(e) => { if (gesture.active(e)) at(e) }} {...ends(gesture.end)}>
        <span className="sl-fill" style={{ width: `${String(toUnit(v, range) * 100)}%` }} />
        <span className="sl-thumb" style={{ left: `${String(toUnit(v, range) * 100)}%` }} />
      </div>
    </div>
  )
}

/** One pad for two number ports: left to right, and bottom to top. */
export function PadView({ x, y, edges }: { x: string, y: string, edges: string[] }) {
  const ports = usePorts()
  const vx = usePort(x)
  const vy = usePort(y)
  const px = useKind(x, 'number')
  const py = useKind(y, 'number')
  const gesture = useGesture()
  if (px === undefined) return <Missing id={x} want="number" />
  if (py === undefined) return <Missing id={y} want="number" />
  const rx = rangeOf(px)
  const ry = rangeOf(py)
  const tx = toUnit(typeof vx === 'number' ? vx : px.start, rx)
  const ty = toUnit(typeof vy === 'number' ? vy : py.start, ry)
  const write = (a: number, b: number): void => { ports.live({ [x]: stepped(fromUnit(clamp(a, 0, 1), rx), px), [y]: stepped(fromUnit(clamp(b, 0, 1), ry), py) }) }
  const at = (e: ReactPointerEvent<HTMLElement>): void => {
    const box = e.currentTarget.getBoundingClientRect()
    write((e.clientX - box.left) / box.width, 1 - (e.clientY - box.top) / box.height)
  }
  const [left = '', right = px.label, bottom = '', top = py.label] = edges
  return (
    <div className="sl-pad" role="application" tabIndex={0} aria-label={`${px.label} and ${py.label}. Use the arrow keys.`}
      onKeyDown={(e) => {
        const dx = e.key === 'ArrowRight' ? 0.03 : e.key === 'ArrowLeft' ? -0.03 : 0
        const dy = e.key === 'ArrowUp' ? 0.03 : e.key === 'ArrowDown' ? -0.03 : 0
        if (dx !== 0 || dy !== 0) { e.preventDefault(); ports.hold([x, y]); write(tx + dx, ty + dy); ports.commit([x, y]) }
      }}
      onPointerDown={(e) => { if (gesture.start(e, [x, y])) at(e) }}
      onPointerMove={(e) => { if (gesture.active(e)) at(e) }} {...ends(gesture.end)}>
      <span className="sl-edge sl-left">{left}</span><span className="sl-edge sl-right">{right}</span>
      <span className="sl-edge sl-bottom">{bottom}</span><span className="sl-edge sl-top">{top}</span>
      <i className="sl-line-x" style={{ left: `${String(tx * 100)}%` }} /><i className="sl-line-y" style={{ top: `${String((1 - ty) * 100)}%` }} />
      <i className="sl-dot" style={{ left: `${String(tx * 100)}%`, top: `${String((1 - ty) * 100)}%` }} />
    </div>
  )
}

/** On and off, for a switch port. The `Toggle` of the prototype (plan delta D1). */
export function OnOffView({ port, label }: { port: string, label?: string | undefined }) {
  const ports = usePorts()
  const on = usePort(port) === true
  const def = useKind(port, 'switch')
  if (def === undefined) return <Missing id={port} want="switch" />
  return <button type="button" className="sl-onoff" aria-pressed={on} onClick={() => { ports.set({ [port]: !on }) }}><i />{label ?? def.label}</button>
}

/** The options of a choice port, next to each other. */
export function ChoiceView({ port, label }: { port: string, label?: string | undefined }) {
  const ports = usePorts()
  const value = usePort(port)
  const def = useKind(port, 'choice')
  if (def === undefined) return <Missing id={port} want="choice" />
  const name = label ?? def.label
  return (
    <div className="sl-choice" role="radiogroup" aria-label={name}>
      <span className="sl-name">{name}</span>
      <span className="sl-options">
        {def.options.map((option) => <button key={option} type="button" role="radio" aria-checked={option === value} onClick={() => { ports.set({ [port]: option }) }}>{option}</button>)}
      </span>
    </div>
  )
}

interface Move { port: string, from: number, to: number }
/** One big knob with a name that the agent invents. It moves many number ports together. */
export function MacroView({ label, moves, hint }: { label: string, moves: Move[], hint?: string | undefined }) {
  const ports = usePorts()
  const values = useValues()
  const good = moves.flatMap((move) => { const port = ports.list.get(move.port); return port?.kind === 'number' ? [{ ...move, def: port }] : [] })
  const bad = moves.find((move) => ports.list.get(move.port)?.kind !== 'number')
  const lead = good.find((move) => move.from !== move.to)
  const unit = (from: Values): number => {
    const v = lead === undefined ? undefined : from[lead.port]
    if (lead === undefined || typeof v !== 'number') return 0
    const log = lead.def.curve === 'log' && lead.from > 0 && lead.to > 0
    return clamp(log ? Math.log(v / lead.from) / Math.log(lead.to / lead.from) : (v - lead.from) / (lead.to - lead.from), 0, 1)
  }
  const dial = useDial(good.map((move) => move.port), () => unit(ports.values), (t) => {
    ports.live(Object.fromEntries(good.map(({ port, from, to, def }) => {
      const log = def.curve === 'log' && from > 0 && to > 0
      return [port, clamp(log ? from * (to / from) ** t : from + (to - from) * t, def.min, def.max)]
    })))
  }, 190)
  if (bad !== undefined && ports.list.size > 0) return <Missing id={bad.port} want="number" />
  const t = unit(values)
  return (
    <div className="sl-macro" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(t * 100)} title="Drag up or down" {...dial}>
      <Dial t={t} big />
      <span className="sl-macro-text">
        <span className="sl-macro-name">{label}</span>
        {hint === undefined ? null : <span className="sl-value">{hint}</span>}
        <span className="sl-moves">{good.map(({ port, from, to, def }) => <span key={port}>{to > from ? '↑' : to < from ? '↓' : '·'} {def.label}</span>)}</span>
      </span>
    </div>
  )
}

const same = (a: Value | undefined, b: unknown): boolean => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((v, i) => v === b[i]) : typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b)
/** A small picture of a steps value, so ideas for a tune do not look the same. */
function Contour({ steps, min, max }: { steps: number[], min: number, max: number }) {
  return (
    <svg className="sl-contour" viewBox={`0 0 ${String(steps.length * 4)} 24`} preserveAspectRatio="none" aria-hidden="true">
      {steps.map((v, i) => (v <= Math.min(0, min) && (min < 0 || v === 0) && v !== 0 ? null : min === 0 && v === 0 ? null
        : <rect key={i} x={i * 4 + 0.4} width={3.2} height={4} rx={1} y={20 - ((v - Math.max(0, min)) / Math.max(1, max - Math.max(0, min))) * 20} />))}
    </svg>
  )
}
/** A button that sets many ports at once: an idea to try. */
export function LookView({ label, values, hint }: { label: string, values: Values, hint?: string | undefined }) {
  const ports = usePorts()
  const now = useValues()
  const before = useContext(BeforeContext)
  const looks = useContext(LooksContext)
  const ids = Object.keys(values)
  const list = ids.join()
  useEffect(() => { looks.set(label, list.split(',')); return () => { looks.delete(label) } }, [looks, label, list])
  const press = (): void => {
    const others = [...looks.values()].flat().flatMap((id) => { const v = before[id]; return v === undefined ? [] : [[id, v] as const] })
    ports.set({ ...Object.fromEntries(others), ...values })
  }
  const bad = ids.find((id) => !ports.list.has(id))
  if (bad !== undefined && ports.list.size > 0) return <Missing id={bad} want="number" />
  const on = ids.length > 0 && ids.every((id) => same(now[id], values[id]))
  const tune = ids.map((id) => ports.list.get(id)).find((port) => port?.kind === 'steps')
  const steps = tune === undefined ? undefined : values[tune.id]
  return (
    <button type="button" className="sl-look" aria-pressed={on} onClick={press}>
      {tune?.kind === 'steps' && Array.isArray(steps) ? <Contour steps={steps} min={tune.min} max={tune.max} /> : null}
      <span className="sl-look-name">{label}</span>
      {hint === undefined ? null : <span className="sl-value">{hint}</span>}
    </button>
  )
}

/** The grid of a steps port. A port that goes below 0 uses its lowest value for "no note". */
export function RollView({ port, label, playing }: { port: string, label?: string | undefined, playing?: number | undefined }) {
  const ports = usePorts()
  const value = usePort(port)
  const def = useKind(port, 'steps')
  const gesture = useGesture()
  const paint = useRef<number | undefined>(undefined)
  const steps = Array.isArray(value) ? value : def?.start ?? []
  const rows = useMemo(() => (def === undefined ? [] : Array.from({ length: def.max - Math.max(def.min < 0 ? 0 : 1, def.min) + 1 }, (_, i) => def.max - i)), [def])
  if (def === undefined) return <Missing id={port} want="steps" />
  const put = (column: number, next: number): void => { const now = ports.values[port]; if (Array.isArray(now)) ports.live({ [port]: now.map((v, i) => (i === column ? next : v)) }) }
  // The cells give the pointer back at pointerdown, so a drag paints across them: the roll ends at up, leave, and cancel.
  return (
    <div className="sl-roll" onPointerUp={gesture.end} onPointerLeave={gesture.end} onPointerCancel={gesture.end}>
      <span className="sl-name">{label ?? def.label}</span>
      <div className="sl-grid" style={{ gridTemplateColumns: `repeat(${String(def.length)}, minmax(0, 1fr))` }}>
        {rows.flatMap((row) => steps.map((v, column) => (
          <button key={`${String(row)}-${String(column)}`} type="button" aria-label={`step ${String(column + 1)}, ${String(row)}`} aria-pressed={v === row}
            className={column === playing ? 'sl-now' : undefined} data-beat={column % 4 === 0 ? '' : undefined}
            onPointerDown={(e) => { if (!gesture.start(e, [port], false)) return; const next = v === row ? def.min : row; paint.current = next; put(column, next) }}
            onPointerEnter={(e) => { if (gesture.active(e) && paint.current !== undefined) put(column, paint.current === def.min ? def.min : row) }} />
        )))}
      </div>
    </div>
  )
}

/** Hold this button to hear and see the values from before the drawing. Nothing is saved. */
export function CompareView({ label }: { label: string }) {
  const ports = usePorts()
  const before = useContext(BeforeContext)
  const end = (): void => { ports.peek(undefined) }
  useEffect(() => () => { ports.peek(undefined) }, [ports])
  return (
    <button type="button" className="sl-compare" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); ports.peek(before) }} {...ends(end)}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); ports.peek(before) } }} onKeyUp={end} onBlur={end}>{label}</button>
  )
}

/** A task for the user. It gets a check mark when the reading has the value `is`. */
export function GoalView({ label, reading, is }: { label: string, reading: string, is: string }) {
  const ports = usePorts()
  useValues()
  const known = reading in ports.readings
  useEffect(() => { if (!known && Object.keys(ports.readings).length > 0) ports.problem(`"${reading}" is not a reading. The readings are: ${Object.keys(ports.readings).join(', ')}`) }, [ports, known, reading])
  // A goal that was met one time keeps its mark. A goal that is true at the start counts only after the user left it.
  const left = useRef(false)
  const [met, setMet] = useState(false)
  const now = ports.readings[reading] === is
  useEffect(() => { if (!now && known) left.current = true; if (now && left.current) setMet(true) }, [now, known])
  return <span className="sl-goal" role="status" data-met={met ? '' : undefined}><i>{met ? '✓' : ''}</i>{label}</span>
}

/** The slot parts with their Views, by name. Each part has its own guard (S7a). */
export const slotControls = {
  Knob: defineComponent({ ...slotParts.Knob, component: ({ props }) => <Part><KnobView port={props.port} label={props.label} min={props.min} max={props.max} /></Part> }),
  Fader: defineComponent({ ...slotParts.Fader, component: ({ props }) => <Part><FaderView port={props.port} label={props.label} min={props.min} max={props.max} /></Part> }),
  Pad: defineComponent({ ...slotParts.Pad, component: ({ props }) => <Part><PadView x={props.x} y={props.y} edges={props.edges ?? []} /></Part> }),
  OnOff: defineComponent({ ...slotParts.OnOff, component: ({ props }) => <Part><OnOffView port={props.port} label={props.label} /></Part> }),
  Choice: defineComponent({ ...slotParts.Choice, component: ({ props }) => <Part><ChoiceView port={props.port} label={props.label} /></Part> }),
  Macro: defineComponent({ ...slotParts.Macro, component: ({ props }) => <Part><MacroView label={props.label} moves={props.moves} hint={props.hint} /></Part> }),
  Look: defineComponent({ ...slotParts.Look, component: ({ props }) => <Part><LookView label={props.label} values={props.values} hint={props.hint} /></Part> }),
  Roll: defineComponent({ ...slotParts.Roll, component: ({ props }) => <Part><RollView port={props.port} label={props.label} /></Part> }),
  Compare: defineComponent({ ...slotParts.Compare, component: ({ props }) => <Part><CompareView label={props.label ?? 'Hold for before'} /></Part> }),
  Goal: defineComponent({ ...slotParts.Goal, component: ({ props }) => <Part><GoalView label={props.label} reading={props.reading} is={props.is} /></Part> }),
}
