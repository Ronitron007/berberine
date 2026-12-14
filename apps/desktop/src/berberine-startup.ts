/**
 * berberine startup timeline: the marks of one start of the app, the load samples, and the record in `startup.jsonl`.
 * The spec is `startup_telemetry.timeline` and `startup_telemetry.record` in `docs/specs/startup-telemetry.md`.
 * Each part stays on the machine.
 * @module berberine-startup
 */
import { appendFileSync, mkdirSync } from 'node:fs'
import { freemem, loadavg, totalmem } from 'node:os'
import { dirname } from 'node:path'

/** The marks of the host (`startup_telemetry.timeline.host`). */
export const HOST_MARK_NAMES = ['widgets-ready', 'widget-start', 'widget-ready', 'kit-start', 'kit-end', 'seed-start', 'seed-end'] as const
/** The marks of Electron main. */
export const MAIN_MARK_NAMES = [
  'app-ready', 'host-spawn', 'host-ready', 'stream-open', 'stream-fail', 'stream-retry', 'hello',
  'window-created', 'load-start', 'load-end', 'load-fail', 'window-show', 'window-held', 'sample',
] as const
export type HostMarkName = typeof HOST_MARK_NAMES[number]
export type StartupMarkName = typeof MAIN_MARK_NAMES[number] | HostMarkName
/** The IPC message type of a host mark. */
export const STARTUP_MESSAGE = 'berberine-startup'

/** A field of a mark. */
type MarkField = string | number | boolean | null
/** One mark: its name, its wall time, its time since the start of the process, and its fields. */
export interface StartupMark {
  readonly name: StartupMarkName
  readonly at: number
  readonly ms: number
  readonly [field: string]: MarkField
}

/** Why a window that the host lists is not visible (`startup_telemetry.timeline`). */
export type HeldReason = 'host-hidden' | 'minimised' | 'not-loaded'
/** The state of a window: visible, or held with a reason. */
export type WindowState = 'visible' | HeldReason

/** The marks that the widget windows give (`apps/desktop/src/berberine-windows.ts`). */
export interface WindowMarks {
  /** Record one mark of Electron main. */
  mark(name: StartupMarkName, fields?: Readonly<Record<string, MarkField>>): void
  /** A `hello` frame came. `expected` is true for a window that is shown and not minimised. */
  hello(items: readonly { readonly slug: string, readonly expected: boolean }[]): void
  /** The window of a slug is visible, or held with a reason. */
  windowState(slug: string, state: WindowState): void
  /** The host removed the slug, or its window closed. */
  windowGone(slug: string): void
}

/** The marks of a window set with no timeline: each call records nothing. */
export const NO_WINDOW_MARKS: WindowMarks = { mark: () => {}, hello: () => {}, windowState: () => {}, windowGone: () => {} }

/** The facts of the app for the record. */
export interface StartupAbout {
  readonly pid: number
  readonly version: string
  readonly packaged: boolean
}

/** One load sample (`startup_telemetry.timeline.sample`). */
export interface LoadSample {
  readonly load1: number
  readonly load5: number
  readonly load15: number
  readonly freeMiB: number
  readonly totalMiB: number
}

export interface StartupTimelineOptions {
  /** The start of the process of Electron main, in ms since the epoch: `performance.timeOrigin`. */
  readonly origin: number
  readonly about: StartupAbout
  /** Write one mark to the log file. */
  readonly log: (mark: StartupMark) => void
  /** Write one warning to the log file. */
  readonly warn: (text: string) => void
  /** The path of `startup.jsonl`. It is read at the write, after the migration of the data home. */
  readonly recordFile: () => string
  readonly now?: () => number
  readonly sample?: () => LoadSample
  readonly sampleEveryMs?: number
  readonly sampleForMs?: number
  readonly deadlineMs?: number
}

const MIB = 1024 * 1024
const round = (value: number): number => Math.round(value * 100) / 100

/** A sample of `os`. On macOS, `freemem()` counts only free pages, not the file cache. */
export function osSample(): LoadSample {
  const [load1 = 0, load5 = 0, load15 = 0] = loadavg()
  return { load1: round(load1), load5: round(load5), load15: round(load15), freeMiB: Math.round(freemem() / MIB), totalMiB: Math.round(totalmem() / MIB) }
}

/** A field value of a host mark, or undefined for a value that a mark may not hold. */
function fieldOf(value: unknown): MarkField | undefined {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return typeof value === 'string' ? value.slice(0, 200) : value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return undefined
}

/**
 * Parse a host mark at the IPC boundary. It gives undefined for a message that does not parse.
 * @param value - the `mark` of a `berberine-startup` message.
 */
export function parseHostMark(value: unknown): { name: HostMarkName, at: number, fields: Record<string, MarkField> } | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const entries = Object.entries(value)
  const name = entries.find(([key]) => key === 'name')?.[1]
  const at = entries.find(([key]) => key === 'at')?.[1]
  const known = HOST_MARK_NAMES.find(item => item === name)
  if (known === undefined || typeof at !== 'number' || !Number.isFinite(at)) return undefined
  const fields: Record<string, MarkField> = {}
  for (const [key, field] of entries.filter(([key]) => key !== 'name' && key !== 'at' && key !== 'ms').slice(0, 8)) {
    const parsed = fieldOf(field)
    if (parsed !== undefined) fields[key] = parsed
  }
  return { name: known, at, fields }
}

/**
 * The timeline of one start. Each mark goes to the log file at once. One record goes to `startup.jsonl` when each
 * expected window showed and the host ended its kit start and its seed install, or at the deadline, or at the quit.
 */
export class StartupTimeline implements WindowMarks {
  private readonly marks: StartupMark[] = []
  private readonly now: () => number
  private expected: Set<string> | undefined
  private readonly firstShown = new Map<string, number>()
  private readonly held = new Map<string, WindowState>()
  private firstHelloMs: number | undefined
  private allShownMs: number | undefined
  private kitEnded = false
  private seedEnded = false
  private written = false
  private readonly timers: ReturnType<typeof setTimeout>[] = []
  private deadline: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly options: StartupTimelineOptions) {
    this.now = options.now ?? Date.now
  }

  /** Record `app-ready`, take the first sample, and start the sample timer and the deadline. */
  start(): void {
    this.mark('app-ready')
    const every = this.options.sampleEveryMs ?? 10_000
    const span = this.options.sampleForMs ?? 120_000
    this.takeSample()
    for (let after = every; after <= span; after += every) this.timers.push(setTimeout(() => { this.takeSample() }, after))
    this.deadline = setTimeout(() => { this.write(false) }, this.options.deadlineMs ?? 10 * 60_000)
    for (const timer of [...this.timers, this.deadline]) timer.unref?.()
  }

  mark(name: StartupMarkName, fields: Readonly<Record<string, MarkField>> = {}, at = this.now()): void {
    const mark: StartupMark = { ...fields, name, at, ms: Math.round(at - this.options.origin) }
    if (!this.written) this.marks.push(mark)
    this.options.log(mark)
    if (name === 'kit-end') this.kitEnded = true
    if (name === 'seed-end') this.seedEnded = true
    if (name === 'kit-end' || name === 'seed-end') this.check()
  }

  /**
   * Record one mark of the host. A mark that does not parse is dropped.
   * @param value - the `mark` of a `berberine-startup` message.
   */
  hostMark(value: unknown): void {
    const parsed = parseHostMark(value)
    if (parsed !== undefined) this.mark(parsed.name, parsed.fields, parsed.at)
  }

  hello(items: readonly { readonly slug: string, readonly expected: boolean }[]): void {
    this.mark('hello', { slugs: items.length })
    if (this.expected !== undefined) return
    this.expected = new Set(items.filter(item => item.expected).map(item => item.slug))
    this.firstHelloMs = this.marks.at(-1)?.ms
    this.check()
  }

  windowState(slug: string, state: WindowState): void {
    if (this.held.get(slug) === state) return
    this.held.set(slug, state)
    if (state === 'visible') {
      if (!this.firstShown.has(slug)) {
        this.mark('window-show', { slug })
        this.firstShown.set(slug, this.marks.at(-1)?.ms ?? 0)
      }
    } else {
      this.mark('window-held', { slug, reason: state })
      // A slug that the host hides or minimises after the first hello leaves the expected windows.
      if (state !== 'not-loaded') this.expected?.delete(slug)
    }
    this.check()
  }

  windowGone(slug: string): void {
    this.held.delete(slug)
    this.expected?.delete(slug)
    this.check()
  }

  /** At `will-quit`: write the record when it is not written yet, and stop the samples. */
  quit(): void {
    this.write(false)
    for (const timer of this.timers.splice(0)) clearTimeout(timer)
  }

  private takeSample(): void {
    this.mark('sample', { ...(this.options.sample ?? osSample)() })
  }

  /** Set `allShownMs` when each expected window showed, and write the record when the host start marks are in too. */
  private check(): void {
    const expected = this.expected
    if (expected === undefined || this.written) return
    if (this.allShownMs === undefined && [...expected].every(slug => this.firstShown.has(slug))) {
      const times = [...expected].map(slug => this.firstShown.get(slug) ?? 0)
      this.allShownMs = times.length === 0 ? this.firstHelloMs : Math.max(...times)
    }
    if (this.allShownMs !== undefined && this.kitEnded && this.seedEnded) this.write(true)
  }

  private write(complete: boolean): void {
    if (this.written) return
    this.written = true
    // The samples go on until 120 s after app-ready, also after the record. They go only to the log file.
    clearTimeout(this.deadline)
    const writtenAtMs = Math.round(this.now() - this.options.origin)
    const marks = [...this.marks].sort((a, b) => a.ms - b.ms)
    const shown = [...this.firstShown.values()]
    const record = {
      start: new Date(this.options.origin).toISOString(),
      pid: this.options.about.pid,
      version: this.options.about.version,
      packaged: this.options.about.packaged,
      complete,
      writtenAtMs,
      firstShownMs: shown.length === 0 ? null : Math.min(...shown),
      allShownMs: this.allShownMs ?? null,
      expected: [...this.expected ?? []],
      held: [...this.expected ?? []].filter(slug => !this.firstShown.has(slug)).map(slug => ({ slug, reason: this.held.get(slug) ?? null })),
      slowest: slowestStep(marks, this.allShownMs ?? writtenAtMs),
      marks,
    }
    try {
      const file = this.options.recordFile()
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
      appendFileSync(file, `${JSON.stringify(record)}\n`, { mode: 0o600 })
    } catch (error) {
      this.options.warn(`berberine-startup: the startup record was not written: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

/**
 * The longest gap between two marks that follow each other, from `app-ready` to `endMs`. `sample` marks do not count.
 * @param marks - the marks in the order of `ms`.
 * @param endMs - the end of the span.
 */
export function slowestStep(marks: readonly StartupMark[], endMs: number): { from: string, to: string, ms: number } | null {
  const start = marks.findIndex(mark => mark.name === 'app-ready')
  if (start < 0) return null
  const span = marks.slice(start).filter(mark => mark.name !== 'sample' && mark.ms <= endMs)
  let slowest: { from: string, to: string, ms: number } | null = null
  for (let n = 1; n < span.length; n += 1) {
    const before = span[n - 1]
    const after = span[n]
    if (before === undefined || after === undefined) continue
    const gap = after.ms - before.ms
    if (slowest === null || gap > slowest.ms) slowest = { from: label(before), to: label(after), ms: gap }
  }
  return slowest
}

/** The name of a mark, with its slug when it has one. */
function label(mark: StartupMark): string {
  return typeof mark.slug === 'string' ? `${mark.name} ${mark.slug}` : mark.name
}
