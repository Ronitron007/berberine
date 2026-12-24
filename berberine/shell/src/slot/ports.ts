import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'
import type { CallAction, CallResult } from '@berberine/widget-kit'
import type { Port } from './parts.ts'

export type Value = number | boolean | string | number[]
export type Values = Record<string, Value>

export interface Committed {
  values: Values
  valuesRev: number
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function isCommitted(value: unknown): value is Committed {
  return isRecord(value) && isRecord(value.values) && typeof value.valuesRev === 'number'
}

function pick(from: Values, ids: Iterable<string>): Values {
  const out: Values = {}
  for (const id of ids) {
    const value = from[id]
    if (value !== undefined) out[id] = value
  }
  return out
}

const NO_PORTS = 'Ports: this control has no ports of a page. Give it the ports of useSlotPorts with <PortsContext.Provider value={ports}>.'

export class Ports {
  values: Values = {}
  list = new Map<string, Port>()
  readings: Record<string, string> = {}
  onProblem: (() => void) | undefined
  private snapshot: Committed = { values: {}, valuesRev: -1 }
  private overlay: Values = {}
  private held = new Map<string, number>()
  private peeked: Values | undefined
  private listeners = new Set<() => void>()
  private problems = new Set<string>()
  private portsKey = ''
  private readingTimer: ReturnType<typeof setTimeout> | undefined

  constructor(private call: CallAction | null) {}

  connect(call: CallAction): void { this.call = call }

  get valuesRev(): number { return this.snapshot.valuesRev }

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

  sync(committed: Committed, ports?: Port[]): void {
    const listChanged = ports !== undefined && this.setList(ports)
    if (this.accept(committed) || listChanged) this.settle()
  }

  live(values: Values): void {
    this.overlay = { ...this.overlay, ...values }
    this.settle()
  }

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

  cancel(ids: string[]): void { this.commit(ids) }

  set(values: Values): void {
    const ids = Object.keys(values)
    this.hold(ids)
    this.live(values)
    this.commit(ids)
  }

  peek(values: Values | undefined): void {
    this.peeked = values
    this.settle()
  }

  cancelMeasurement(): void { clearTimeout(this.readingTimer) }

  measure(readings: Record<string, string>): void {
    if (this.call === null) throw new Error(NO_PORTS)
    if (Object.entries(readings).every(([id, value]) => this.readings[id] === value)) return
    this.readings = { ...this.readings, ...readings }
    this.settle()
    clearTimeout(this.readingTimer)
    this.readingTimer = setTimeout(() => { void this.run('measured', { readings: this.readings }) }, 400)
  }

  problem(text: string): void {
    if (this.problems.has(text)) return
    this.problems.add(text)
    this.onProblem?.()
  }

  takeProblems(): string[] { return [...this.problems] }

  clearProblems(): void { this.problems.clear() }
}

export const PortsContext = createContext<Ports>(new Ports(null))

export const usePorts = (): Ports => useContext(PortsContext)

export function usePort(id: string): Value | undefined {
  const ports = usePorts()
  return useSyncExternalStore(ports.subscribe, useCallback(() => ports.values[id], [ports, id]))
}

export function useValues(): Values {
  const ports = usePorts()
  return useSyncExternalStore(ports.subscribe, useCallback(() => ports.values, [ports]))
}
