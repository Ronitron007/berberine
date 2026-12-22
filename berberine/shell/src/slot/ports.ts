/**
 * The ports on a slot page (composable slot, unit `slot.page`, S5 and S6). A control that the user holds changes a port
 * at once (`live`), so the engine hears it with no trip to the host. When the user lets go, `commit` saves it with one
 * `set`. The values have two layers:
 * - the snapshot: the whole values of the host with their `valuesRev`. A pair with a higher `valuesRev` replaces it
 *   whole, from a `get` or from the answer of a `set` or `reset`. A pair with a lower one never does.
 * - the overlay: the live values of the ports under a gesture. When the last hold of a port ends, its overlay goes, and
 *   the port shows the snapshot.
 * The calls go through the `CallAction` of `useCall` of the widget kit.
 * @module @berberine/shell/slot/ports
 */
import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'
import type { CallAction, CallResult } from '@berberine/widget-kit'
import type { Port } from './parts.ts'

/** The value of one port. */
export type Value = number | boolean | string | number[]
/** The values of the ports, by port id. */
export type Values = Record<string, Value>

/** The whole values of the host and their revision: what `get` carries, and what `set` and `reset` answer. */
export interface Committed {
  values: Values
  valuesRev: number
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** True when `value` is a whole committed pair, such as the answer of `set` or `reset`. */
export function isCommitted(value: unknown): value is Committed {
  return isRecord(value) && isRecord(value.values) && typeof value.valuesRev === 'number'
}

/** The values of `from` for the ids, without the ids that it does not have. */
function pick(from: Values, ids: Iterable<string>): Values {
  const out: Values = {}
  for (const id of ids) {
    const value = from[id]
    if (value !== undefined) out[id] = value
  }
  return out
}

const NO_PORTS = 'Ports: this control has no ports of a page. Give it the ports of useSlotPorts with <PortsContext.Provider value={ports}>.'

/** The ports of one page. `useSlotPorts` makes one for the life of the page. */
export class Ports {
  /** What the engine uses now: the snapshot, the overlay over it, and the values of Compare over both. */
  values: Values = {}
  /** The ports of the widget, by id. */
  list = new Map<string, Port>()
  /** What the engine measures, such as the shape of an orbit. A Goal compares with it, and the agent reads it in `get`. */
  readings: Record<string, string> = {}
  /** Called when a part finds a new problem, such as a wrong port name. */
  onProblem: (() => void) | undefined
  private snapshot: Committed = { values: {}, valuesRev: -1 }
  private overlay: Values = {}
  private held = new Map<string, number>()
  private peeked: Values | undefined
  private listeners = new Set<() => void>()
  private problems = new Set<string>()
  private portsKey = ''
  private readingTimer: ReturnType<typeof setTimeout> | undefined

  /** `call` runs an action of the widget. With null, each call throws, so a control outside a page fails loudly. */
  constructor(private call: CallAction | null) {}

  /** Use `call` for the next calls. The page gives the call of its `CallProvider`. */
  connect(call: CallAction): void { this.call = call }

  /** The `valuesRev` of the snapshot. */
  get valuesRev(): number { return this.snapshot.valuesRev }

  /** Follow each change of `values` and `readings`. The result stops it. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private settle(): void {
    this.values = { ...this.snapshot.values, ...this.overlay, ...this.peeked }
    for (const listener of this.listeners) listener()
  }

  private run(name: string, args: Record<string, unknown>): Promise<CallResult> {
    if (this.call === null) throw new Error(NO_PORTS)
    return this.call(name, args)
  }

  /** Take `committed` as the snapshot when its `valuesRev` is higher. The overlay keeps only the held ports. */
  private accept(committed: Committed): boolean {
    if (committed.valuesRev <= this.snapshot.valuesRev) return false
    this.snapshot = { values: { ...committed.values }, valuesRev: committed.valuesRev }
    this.overlay = pick(this.overlay, this.held.keys())
    return true
  }

  private setList(ports: Port[]): boolean {
    const key = JSON.stringify(ports)
    if (key === this.portsKey) return false
    this.portsKey = key
    this.list = new Map(ports.map((port) => [port.id, port]))
    return true
  }

  /**
   * The values of the host, from a `get` or from the answer of a `set` or `reset`. A pair with a higher `valuesRev`
   * replaces the snapshot whole. A port that the user holds keeps the value of the user until the hold ends.
   */
  sync(committed: Committed, ports?: Port[]): void {
    const listChanged = ports !== undefined && this.setList(ports)
    if (this.accept(committed) || listChanged) this.settle()
  }

  /** The live values of a gesture. The engine hears them at once. Nothing goes to the host. */
  live(values: Values): void {
    this.overlay = { ...this.overlay, ...values }
    this.settle()
  }

  /** Take the ports for a gesture. Two gestures on one port share the hold, and it ends with the last release. */
  hold(ids: string[]): void {
    for (const id of ids) this.held.set(id, (this.held.get(id) ?? 0) + 1)
  }

  private release(ids: string[]): void {
    const ended = new Set<string>()
    for (const id of ids) {
      const left = (this.held.get(id) ?? 1) - 1
      if (left > 0) { this.held.set(id, left); continue }
      this.held.delete(id)
      ended.add(id)
    }
    this.overlay = Object.fromEntries(Object.entries(this.overlay).filter(([id]) => !ended.has(id)))
    this.settle()
  }

  /**
   * Save the ports of a gesture with exactly one `set` of their values now, and release them when the host answers.
   * The answer `{values, valuesRev}` is the new snapshot when it is newer. A refusal (`ok: false`) and a rejected call
   * release the ports too, and read the values of the host again with one `get`.
   */
  commit(ids: string[]): void {
    const values = pick({ ...this.snapshot.values, ...this.overlay }, ids)
    let answer: Promise<CallResult>
    try {
      answer = this.run('set', { values })
    } catch (error) {
      this.release(ids)
      throw error
    }
    void answer.then((result) => { this.answered(ids, result) }, () => { this.answered(ids, undefined) })
  }

  private answered(ids: string[], result: CallResult | undefined): void {
    if (result?.ok === true && isCommitted(result.result)) {
      this.accept(result.result)
      this.release(ids)
      return
    }
    this.release(ids)
    void this.run('get', {}).then((reread) => {
      if (reread.ok && isCommitted(reread.result)) this.sync(reread.result)
    }, () => undefined) // ignore-error: the next data refresh of the page brings the values of the host
  }

  /** End a gesture that the pointer lost (`pointercancel`, `lostpointercapture`): its last live value is still saved. */
  cancel(ids: string[]): void { this.commit(ids) }

  /** Set ports at once and save them, as a press of a button does. */
  set(values: Values): void {
    const ids = Object.keys(values)
    this.hold(ids)
    this.live(values)
    this.commit(ids)
  }

  /** Use other values while the user holds Compare, or the values again with `undefined`. Nothing is saved. */
  peek(values: Values | undefined): void {
    this.peeked = values
    this.settle()
  }

  /** The page no longer owns the pending measurement. */
  cancelMeasurement(): void { clearTimeout(this.readingTimer) }

  /** New readings of the engine. The host gets them 400 ms after the last change. */
  measure(readings: Record<string, string>): void {
    if (this.call === null) throw new Error(NO_PORTS)
    if (Object.entries(readings).every(([id, value]) => this.readings[id] === value)) return
    this.readings = { ...this.readings, ...readings }
    this.settle()
    clearTimeout(this.readingTimer)
    this.readingTimer = setTimeout(() => { void this.run('measured', { readings: this.readings }) }, 400)
  }

  /** A problem of a part, such as a wrong port name. It goes to the host with `seen`. */
  problem(text: string): void {
    if (this.problems.has(text)) return
    this.problems.add(text)
    this.onProblem?.()
  }

  /** The problems so far. */
  takeProblems(): string[] { return [...this.problems] }

  /** Forget the problems, at a new drawing. */
  clearProblems(): void { this.problems.clear() }
}

/** The ports of the page. The default has no host: a call through it throws. */
export const PortsContext = createContext<Ports>(new Ports(null))

/** The ports of the page. */
export const usePorts = (): Ports => useContext(PortsContext)

/** The value of one port, live during a gesture. */
export function usePort(id: string): Value | undefined {
  const ports = usePorts()
  return useSyncExternalStore(ports.subscribe, useCallback(() => ports.values[id], [ports, id]))
}

/** All values of the ports, live during a gesture. */
export function useValues(): Values {
  const ports = usePorts()
  return useSyncExternalStore(ports.subscribe, useCallback(() => ports.values, [ports]))
}
