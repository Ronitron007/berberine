import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Service } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type { Context, Fiber, Plugin } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'
import type { Domain, KvTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { agentRow, callerRoot, createIsolation, expiredFiber, hostCrashing, isAgentRow, outsideRow, rowId, runAs, runningRow, slugOfRow, widgetRow } from './isolation.ts'
import { runtimeEnding } from './host-stop.ts'
import { argsJsonSchema, ignoredFields } from './action-args.ts'
import type { WidgetDescription } from './description.ts'
import { readOutput, type ResultWarning, type WidgetOutput } from './returns.ts'
import { readJson, writeJsonSync } from './records.ts'
import { NAME_RECORD_FIELDS, nameRecord, parseName, resetNameRecord, widgetTitles, type WidgetTitles } from './widget-name.ts'
import { definitionLook, LOOK_RECORD_FIELDS, lookRecord, parseLookChange, resetLookRecord, type LookFields, type WidgetIcon, type WidgetLook } from './look.ts'
import { asideOf, asideSchema, dropOldRequests, heldReason, releaseAside } from './aside.ts'
import { changedRecord, chipOfState, windowDataOf, windowDids } from './window-data.ts'
import { ATTENTION_RECORD_FIELDS, createAttention, type AttentionFields, type AttentionRun, type AttentionRuntime, type AttentionScope } from './attention.ts'
import { WindowError } from './window-error.ts'
import { createMemories, type MemoriesRuntime, type MemoryChanged, type MemoryList, type PersonalMemories } from './memories.ts'
import { createNotes, NOTE_KINDS, notesSchema, type NoteChange, type NoteKindName, type NotesRuntime, type WidgetNote } from './notes.ts'
import { currentRecord, LEGACY_WINDOW_FIELDS, legacyWrites, storedRecord } from './window-legacy.ts'
import { checkCycles, subscribe } from './subscriptions.ts'
import { serviceObject } from './service-object.ts'
import { WidgetRowsService } from './widget-rows.ts'
import { assertStorable, checkSubscriptions, contractGaps, contractLine, type Subscription, createSlot, loadCatalog, slotCatalogFile, storableResult, type Slot as SlotHelpers } from './composable/index.ts'
const startupMark = (name: string, fields: Readonly<Record<string, string | number | boolean>> = {}): void => { if (process.connected) process.send?.({ type: 'berberine-startup', mark: { ...fields, name, at: Date.now() } }, () => {}) }
declare module '@deepseek-ai/cordis' {
  interface Context {
    widgets: WidgetsService
    widgetRecords: WidgetRecordsService
    slot: SlotHelpers
  }
  interface Events {
    'widgets/window-changed'(change: WindowChanged): void
  }
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/
const ACTION = /^[A-Za-z][A-Za-z0-9_]{0,62}$/
const DEFAULT_TIMEOUT_MS = 5_000
const CHANGE_LOG_SIZE = 1_000
const DEFAULT_REQUEST_TTL_MS = 10 * 60_000
const TEST_AS_HOST_STALL_ENV = 'BERBERINE_TEST_AS_HOST_STALL_MS'

export const SAFE_MODE_ENV = 'BERBERINE_SAFE_MODE'

export const BUILT_IN_WIDGET_FOLDERS: readonly string[] = ['widget-sample', 'widget-main']

export const DEFAULT_CATALOG = 'shadcn-widgets@1'

export const MAIN_SLUG = 'main'

const BUILT_IN_ROOTS = BUILT_IN_WIDGET_FOLDERS.map((folder) => join(realpathSync(fileURLToPath(new URL('../..', import.meta.url))), folder) + sep)

interface LoaderEntryView {
  readonly options: { readonly name?: unknown, readonly id?: unknown }
  readonly disabled?: boolean
  readonly moduleNamespace?: unknown
  readonly parent?: { readonly tree?: { readonly ctx?: { readonly baseUrl?: string }, import?(name: string): Promise<unknown> } }
}

interface LoaderView {
  readonly internal?: {
    readonly loadCache: {
      keys(): Iterable<string>
      get(url: string): { readonly module?: { getNamespace(): unknown } } | undefined
    }
    resolve?(specifier: string, parentURL: string, importAttributes: Record<string, string>): Promise<{ url: string }>
  }
  entries?(): Iterable<LoaderEntryView>
  unwrapExports(exports: unknown): unknown
}

function isBuiltInFile(url: string): boolean {
  if (!url.startsWith('file:')) return false
  let path: string
  try {
    path = realpathSync(fileURLToPath(url))
  } catch {
    return false
  }
  return BUILT_IN_ROOTS.some((root) => path.startsWith(root))
}

function isBuiltInRow(ctx: Context, fiber: Fiber): boolean {
  const callback = fiber.runtime?.callback
  const loader = ctx.get('loader') as LoaderView | undefined
  const cache = loader?.internal?.loadCache
  if ((fiber as { entry?: unknown }).entry === undefined || callback === undefined || loader === undefined || cache === undefined) return false
  let found = false
  for (const url of cache.keys()) {
    let plugin: unknown
    try {
      plugin = loader.unwrapExports(cache.get(url)?.module?.getNamespace())
    } catch {
      continue
    }
    if (plugin === undefined || plugin === null || ctx.registry.resolve(plugin as Plugin) !== callback) continue
    if (!isBuiltInFile(url)) return false
    found = true
  }
  return found
}
async function builtInSlugs(ctx: Context): Promise<Set<string>> {
  const slugs = new Set<string>()
  const loader = ctx.get('loader') as LoaderView | undefined
  const internal = loader?.internal
  if (loader?.entries === undefined || internal?.resolve === undefined) return slugs
  for (const entry of loader.entries()) {
    const name = entry.options.name
    const tree = entry.parent?.tree
    const baseUrl = tree?.ctx?.baseUrl
    if (typeof name !== 'string' || name.startsWith('cordis:') || baseUrl === undefined) continue
    let url: string
    try {
      url = (await internal.resolve(name, baseUrl, {})).url
    } catch {
      continue
    }
    if (!isBuiltInFile(url)) continue
    const namespace = entry.moduleNamespace ?? await tree?.import?.(name)
    const declared = (loader.unwrapExports(namespace) as { widgetSlugs?: unknown } | undefined)?.widgetSlugs
    if (Array.isArray(declared)) for (const slug of declared) if (typeof slug === 'string') slugs.add(slug)
  }
  return slugs
}

const PING_MS = 15_000
const MAIN_FRAME_MS = 250
const encoder = new TextEncoder()

export const WIDGET_ERROR_STATUS = {
  'unknown-widget': 404,
  'unknown-action': 404,
  'invalid-args': 422,
  'handler-error': 500,
  'timeout': 504,
  'timeout-after-write': 504,
  'busy': 503,
  'idempotency-conflict': 409,
  'conflict': 409,
  'bad-request': 400,
  'safe-mode': 503,
  'widget-failed': 503,
  'data-held': 503,
} as const

export type WidgetErrorCode = keyof typeof WIDGET_ERROR_STATUS

export class WidgetError extends Error {
  readonly code: WidgetErrorCode
  readonly status: number
  wrote = false
  rev: number | undefined

  constructor(code: WidgetErrorCode, message: string, rev?: number) {
    super(message)
    this.name = 'WidgetError'
    this.code = code
    this.status = WIDGET_ERROR_STATUS[code]
    this.rev = rev
  }
}

export interface WidgetScope<S> extends AttentionScope {
  readonly state: S
  update(fn: (state: S) => S): Promise<S>
  readonly signal: AbortSignal
}

export interface WidgetAction<S, A = unknown> {
  name: string
  description?: string
  kind: 'query' | 'mutation'
  shared?: boolean
  args?: z.ZodType<A>
  timeoutMs?: number
  handler(args: A, w: WidgetScope<S>): unknown
}

export type WindowLayer = 'top' | 'normal'

export const WINDOW_CHOICES = ['layer', 'locked', 'x', 'y', 'width', 'height', 'minimised', 'icon', 'color'] as const

export type WindowChoice = typeof WINDOW_CHOICES[number]

export const WINDOW_SIZE_MIN = 80
export const WINDOW_SIZE_MAX = 4096

export interface WidgetWindowDefaults {
  layer?: WindowLayer
  width?: number
  height?: number
  resizable?: boolean
  chip?: string
  icon?: WidgetIcon
  color?: string
}

export type WindowAgentDefaults = Readonly<Required<Omit<WidgetWindowDefaults, 'chip' | 'icon' | 'color'>>>

export const WINDOW_DEFAULTS: WindowAgentDefaults = { layer: 'top', width: 320, height: 300, resizable: false }

export interface WindowChip {
  title: string
  value?: string
}

export interface WindowData extends AttentionFields {
  layer: WindowLayer
  locked: boolean
  x?: number
  y?: number
  width: number
  height: number
  resizable: boolean
  minimised: boolean
  minimisedAt?: number
  chosen: WindowChoice[]
  look: WidgetLook
}

export interface WindowChange {
  layer?: WindowLayer
  locked?: boolean
  x?: number
  y?: number
  width?: number
  height?: number
  minimised?: boolean
  reset?: true
}

export type WindowCaller = 'operator' | 'agent'

export type WindowDid = 'open' | 'minimise' | 'move' | 'resize' | 'layer' | 'lock' | 'reset'

export interface WindowAuthor {
  by?: WindowCaller
  agent?: string
  agentId?: string
}

export interface WindowChanged extends WindowAuthor {
  slug: string
  did: WindowDid[]
}

export interface WidgetDef<S, T extends readonly unknown[] = readonly unknown[]> {
  slug: string
  title: string
  about?: string
  program: string
  catalog?: string
  window?: WidgetWindowDefaults
  initialState: S
  timeoutMs?: number
  subscriptions?: readonly Subscription[]
  actions: { readonly [K in keyof T]: WidgetAction<S, T[K]> }
}

export type { WidgetActionDescription, WidgetDescription } from './description.ts'

export interface WidgetSummary extends WidgetTitles {
  slug: string
  rev: number
  programRev: number
  off?: { reason: 'safe-mode', message: string }
  failed?: string
  dataHeld?: true
}

export interface CallOutcome {
  result: unknown
  rev: number
  replayed?: true
  resultLost?: true
  warning?: ResultWarning
}

export interface CallOptions {
  caller: string
  requestId?: string
}

export interface WidgetChange {
  seq: number
  at: number
  slug: string
  kind: 'state' | 'program' | 'added' | 'removed' | 'call'
  by: string
  action?: string
  rev?: number
  outcome?: 'ok' | WidgetErrorCode
}

const writeMarkSchema = z.object({ hash: z.string(), at: z.number(), rev: z.number() }).strict()
const stateSchema = z.object({
  rev: z.number().int().nonnegative(),
  data: z.unknown(),
  requests: z.record(z.string(), writeMarkSchema).optional(),
}).strict()
const programSchema = z.object({
  rev: z.number().int().nonnegative(),
  text: z.string(),
  updatedAt: z.number(),
  seed: z.string().optional(),
}).strict()
const windowSchema = z.object({
  updatedAt: z.number(),
  layer: z.enum(['top', 'normal']).optional(),
  locked: z.boolean().optional(),
  x: z.number().int().optional(),
  y: z.number().int().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  resizable: z.boolean().optional(),
  minimised: z.boolean().optional(),
  minimisedAt: z.number().optional(),
  chosen: z.array(z.enum(WINDOW_CHOICES)).optional(),
  ...LOOK_RECORD_FIELDS, ...ATTENTION_RECORD_FIELDS, ...NAME_RECORD_FIELDS,
}).strict()
const storedWindowSchema = windowSchema.extend({
  ...LEGACY_WINDOW_FIELDS,
  chosen: z.array(z.enum([...WINDOW_CHOICES, 'chipX', 'chipY'])).optional(),
}).strict()
const requestSchema = z.object({
  hash: z.string(),
  at: z.number(),
  outcome: z.union([
    z.object({ ok: z.literal(true), result: z.unknown(), rev: z.number() }).strict(),
    z.object({ ok: z.literal(false), code: z.enum(Object.keys(WIDGET_ERROR_STATUS) as [WidgetErrorCode, ...WidgetErrorCode[]]), message: z.string(), rev: z.number().optional() }).strict(),
  ]),
}).strict()

export const widgetsDomain = defineDomain({
  name: 'widgets',
  version: 1,
  tables: {
    state: domainTable(stateSchema),
    program: domainTable(programSchema),
    requests: domainTable(requestSchema),
    windows: domainTable(storedWindowSchema),
    notes: domainTable(notesSchema),
    memories: domainTable(notesSchema),
    aside: domainTable(asideSchema),
  },
})

type WidgetsDomain = Domain<typeof widgetsDomain>
export type ProgramRecord = z.infer<typeof programSchema>
type StoredRequest = z.infer<typeof requestSchema>
type WriteMark = z.infer<typeof writeMarkSchema>
export type WindowRecord = z.infer<typeof windowSchema>
export type StoredWindowRecord = z.infer<typeof storedWindowSchema>

interface Registration {
  subscriptions: Subscription[]
  slug: string
  title: string
  about: string | null
  program: string
  catalog: string
  window: WindowAgentDefaults & { readonly chip?: string } & LookFields
  initialState: unknown
  timeoutMs: number | undefined
  actions: Map<string, WidgetAction<unknown>>
  output?: WidgetOutput | undefined
  row?: string
  agent?: boolean
  replaceable?: boolean
  builtIn?: boolean
}

export const seedHash = (text: string): string => createHash('sha256').update(text).digest('hex')

export interface RegisteredRows {
  live?: string
  failed?: string
  standby?: string
  fallback?: string
}

interface Runtime extends AttentionRuntime, Pick<NotesRuntime, 'notes'>, MemoriesRuntime {
  changeNotes(slug: string, change: NoteChange, by: string): Promise<WidgetNote>
  forgetNotes(slug: string, kind: NoteKindName): Promise<void>
  add(registration: Registration, bundle: string | undefined, builtIn: () => boolean): () => Promise<void>
  track(row: string, root: string | undefined, slug: string): void
  list(): WidgetSummary[]
  describe(slug: string): WidgetDescription
  actionKind(slug: string, action: string): 'query' | 'mutation' | undefined
  get(slug: string): { rev: number, data: unknown }
  call(slug: string, action: string, args: unknown, options: CallOptions): Promise<CallOutcome>
  ignoredArgs(slug: string, action: string, args: unknown): string[]
  update(slug: string, fn: (state: unknown) => unknown, by: string): Promise<unknown>
  setProgram(slug: string, text: string, by: string): Promise<{ rev: number }>
  programRecord(slug: string): Promise<ProgramRecord | undefined>
  stateRecord(slug: string): Promise<{ rev: number, data: unknown } | undefined>
  asHost<T>(fn: () => T): T
  builtInRow(row: string): boolean
  restoreProgram(slug: string, record: ProgramRecord | undefined, by: string): Promise<void>
  adoptSeed(slug: string, seed: string): Promise<void>
  heldReason(slug: string): Promise<string | undefined>
  releaseHeld(slug: string): Promise<boolean>
  clearOff(slug: string): void
  builtInSlug(slug: string): Promise<boolean>
  holdLift(slug: string): void
  settleLift(slug: string, ok: boolean): void
  rowsOf(slug: string): RegisteredRows
  windowData(slug: string): WindowData
  windowChip(slug: string): WindowChip
  windowKnown(slug: string): boolean
  setWindow(slug: string, change: unknown, author: WindowAuthor): Promise<WindowData>
  setLook(slug: string, change: unknown): Promise<WidgetLook>
  titles(slug: string, codeTitle?: string): WidgetTitles
  setName(slug: string, name: string | null): Promise<WidgetTitles>
  startMinimised(slug: string): Promise<void>
  forgetWindow(slug: string): Promise<void>
  commit(slug: string, name: string | undefined): void
  committed(slug: string): string | undefined
  changes(since: string | undefined): { cursor: string, changes: WidgetChange[], reset?: true }
  cursor(): string
  listen(fn: (change: WidgetChange) => unknown): () => void
  listening(): number
}

const isWindowSize = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= WINDOW_SIZE_MIN && value <= WINDOW_SIZE_MAX

function windowDefaults(slug: string, value: unknown): Registration['window'] {
  if (value === undefined) return WINDOW_DEFAULTS
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`widgets: ${slug}: window must be an object`)
  const { layer, width, height, resizable, chip, icon, color, ...rest } = value as Record<string, unknown>
  const unknown = Object.keys(rest)
  if (unknown.length > 0) throw new TypeError(`widgets: ${slug}: window has the unknown field ${JSON.stringify(unknown[0])}; it takes layer, width, height, resizable, chip, icon, and color`)
  if (layer !== undefined && layer !== 'top' && layer !== 'normal') throw new TypeError(`widgets: ${slug}: window.layer must be "top" or "normal"`)
  const size = (field: 'width' | 'height', given: unknown): number => {
    if (given === undefined) return WINDOW_DEFAULTS[field]
    if (!isWindowSize(given)) throw new TypeError(`widgets: ${slug}: window.${field} must be a whole number of points from ${String(WINDOW_SIZE_MIN)} to ${String(WINDOW_SIZE_MAX)}`)
    return given
  }
  if (resizable !== undefined && typeof resizable !== 'boolean') throw new TypeError(`widgets: ${slug}: window.resizable must be true or false`)
  if (chip !== undefined && (typeof chip !== 'string' || chip === '')) throw new TypeError(`widgets: ${slug}: window.chip must be the name of one key of the state, a non-empty string`)
  return {
    layer: layer ?? WINDOW_DEFAULTS.layer,
    width: size('width', width),
    height: size('height', height),
    resizable: resizable ?? WINDOW_DEFAULTS.resizable,
    ...(chip === undefined ? {} : { chip }),
    ...definitionLook(slug, icon, color),
  }
}

function parseWindowChange(body: unknown): WindowChange {
  const refuse = (message: string): never => { throw new WindowError('bad-request', message) }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) refuse('the body must be a JSON object')
  const { layer, locked, x, y, width, height, minimised, reset, ...rest } = body as Record<string, unknown>
  const unknown = Object.keys(rest)
  if (unknown.length > 0) refuse(`the body has the unknown field ${JSON.stringify(unknown[0])}; it takes layer, locked, x and y, width and height, minimised, or reset`)
  const change: WindowChange = {}
  if (minimised !== undefined) change.minimised = typeof minimised === 'boolean' ? minimised : refuse('minimised must be true or false')
  if (layer !== undefined) change.layer = layer === 'top' || layer === 'normal' ? layer : refuse('layer must be "top" or "normal"')
  if (locked !== undefined) change.locked = typeof locked === 'boolean' ? locked : refuse('locked must be true or false')
  if (x !== undefined || y !== undefined) {
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) refuse('x and y must come together, as whole numbers of screen points')
    change.x = x as number
    change.y = y as number
  }
  if (width !== undefined || height !== undefined) {
    if (width === undefined || height === undefined) refuse('width and height must come together')
    if (!isWindowSize(width) || !isWindowSize(height)) refuse(`width and height must be whole numbers of points from ${String(WINDOW_SIZE_MIN)} to ${String(WINDOW_SIZE_MAX)}`)
    change.width = width as number
    change.height = height as number
  }
  if (reset !== undefined) {
    if (reset !== true) refuse('reset must be true')
    if (change.x !== undefined) refuse('reset deletes the position, so it does not come with x and y')
    change.reset = true
  }
  if (Object.keys(change).length === 0) refuse('the body names no field of the window data')
  return change
}

function buildRegistration(def: WidgetDef<unknown>): Registration {
  if (typeof def.slug !== 'string' || !SLUG.test(def.slug)) throw new TypeError(`widgets: bad slug ${JSON.stringify(def.slug)}`)
  if (typeof def.title !== 'string' || def.title === '') throw new TypeError(`widgets: ${def.slug}: title is required`)
  if (typeof def.program !== 'string') throw new TypeError(`widgets: ${def.slug}: program text is required`)
  if (def.catalog !== undefined && (typeof def.catalog !== 'string' || def.catalog === '')) throw new TypeError(`widgets: ${def.slug}: catalog must be a non-empty string`)
  if (!Array.isArray(def.actions)) throw new TypeError(`widgets: ${def.slug}: actions must be an array`)
  if (def.timeoutMs !== undefined && !(Number.isFinite(def.timeoutMs) && def.timeoutMs > 0)) throw new TypeError(`widgets: ${def.slug}: timeoutMs must be positive`)
  const actions = new Map<string, WidgetAction<unknown>>()
  for (const action of def.actions as readonly WidgetAction<unknown>[]) {
    if (typeof action.name !== 'string' || !ACTION.test(action.name)) throw new TypeError(`widgets: ${def.slug}: bad action name ${JSON.stringify(action.name)}`)
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- register is the boundary for untyped widget code.
    if (action.kind !== 'query' && action.kind !== 'mutation') throw new TypeError(`widgets: ${def.slug}.${action.name}: kind must be query or mutation`)
    if (typeof action.handler !== 'function') throw new TypeError(`widgets: ${def.slug}.${action.name}: handler must be a function`)
    if (action.args !== undefined && typeof action.args.safeParse !== 'function') throw new TypeError(`widgets: ${def.slug}.${action.name}: args must be a zod schema`)
    if (action.timeoutMs !== undefined && !(Number.isFinite(action.timeoutMs) && action.timeoutMs > 0)) throw new TypeError(`widgets: ${def.slug}.${action.name}: timeoutMs must be positive`)
    if (actions.has(action.name)) throw new TypeError(`widgets: ${def.slug}: action ${action.name} repeats`)
    actions.set(action.name, action)
  }
  const subscriptions = checkSubscriptions(def.slug, def.actions, def.subscriptions)
  const window = windowDefaults(def.slug, def.window)
  if (def.initialState !== undefined) assertStorable(def.initialState)
  return { subscriptions, slug: def.slug, title: def.title, about: contractLine(def.about), program: def.program, catalog: def.catalog ?? DEFAULT_CATALOG, window, initialState: def.initialState, timeoutMs: def.timeoutMs, actions }
}

const hashOf = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

const runtimes = new WeakMap<object, Runtime>()
function runtimeOf(service: object): Runtime {
  const runtime = runtimes.get(serviceObject(service))
  if (runtime === undefined) throw new Error('widgets: the service has no runtime')
  return runtime
}

export class WidgetsService extends Service {
  declare readonly slot: SlotHelpers

  constructor(ctx: Context, runtime: Runtime, slot: SlotHelpers) {
    super(ctx, 'widgets')
    runtimes.set(this, runtime)
    Object.defineProperty(this, 'slot', { value: slot, enumerable: true })
    ctx.mixin('widgets', ['slot'])
  }

  register<S, const T extends readonly unknown[]>(def: WidgetDef<S, T>): () => Promise<void> {
    const registration = buildRegistration(def)
    const runtime = runtimeOf(this)
    const row = widgetRow(this.ctx.fiber)
    if (row !== undefined) {
      registration.row = row
      registration.agent = agentRow(this.ctx.fiber)
      const root = callerRoot()
      registration.output = readOutput(root, ({ action, field, message }) => { this.ctx.logger.warn(`widgets: ${registration.slug}.${action}: ${field} does not match the return type of the handler: ${message}`) })
      runtime.track(row, root, registration.slug)
    }
    const fiber = this.ctx.fiber
    const bundle = (fiber as { entry?: { options: { name?: unknown } } }).entry?.options.name
    const builtIn = (): boolean => isBuiltInRow(this.ctx, fiber)
    return this.ctx.effect(() => runtime.add(registration, typeof bundle === 'string' ? bundle : undefined, builtIn), `widgets: ${registration.slug}`)
  }

  list(): WidgetSummary[] {
    return runtimeOf(this).list()
  }

  describe(slug: string): WidgetDescription {
    return runtimeOf(this).describe(slug)
  }

  actionKind(slug: string, action: string): 'query' | 'mutation' | undefined {
    return runtimeOf(this).actionKind(slug, action)
  }

  get(slug: string): { rev: number, data: unknown } {
    return runtimeOf(this).get(slug)
  }

  call(slug: string, action: string, args: unknown, options: CallOptions): Promise<CallOutcome> {
    const late = lateWrite(this.ctx.fiber, slug)
    if (late !== undefined) return Promise.reject(late)
    return runtimeOf(this).call(slug, action, args, options)
  }

  update<S>(slug: string, fn: (state: S) => S, options: { by?: string } = {}): Promise<S> {
    const late = lateWrite(this.ctx.fiber, slug)
    if (late !== undefined) return Promise.reject(late)
    const by = options.by ?? `plugin:${this.ctx.fiber.name}`
    return runtimeOf(this).update(slug, fn as (state: unknown) => unknown, by) as Promise<S>
  }

  attention(slug: string): Promise<void> {
    return runtimeOf(this).attention(slug, this.ctx.fiber)
  }

  setProgram(slug: string, text: string, options: { by?: string } = {}): Promise<{ rev: number }> {
    const late = lateWrite(this.ctx.fiber, slug)
    if (late !== undefined) return Promise.reject(late)
    return runtimeOf(this).setProgram(slug, text, options.by ?? `plugin:${this.ctx.fiber.name}`)
  }

  changes(since: string | undefined): { cursor: string, changes: WidgetChange[], reset?: true } {
    return runtimeOf(this).changes(since)
  }

  cursor(): string {
    return runtimeOf(this).cursor()
  }

  listen(fn: (change: WidgetChange) => unknown): () => void {
    const runtime = runtimeOf(this)
    const dispose = this.ctx.effect(() => runtime.listen(fn), 'widgets: listen')
    return () => { void dispose() }
  }

  listening(): number {
    return runtimeOf(this).listening()
  }
}

export class WidgetRecordsService extends Service {
  constructor(ctx: Context, runtime: Runtime) {
    super(ctx, 'widgetRecords')
    runtimes.set(this, runtime)
  }

  programRecord(slug: string): Promise<ProgramRecord | undefined> {
    return guard(() => runtimeOf(this).programRecord(slug))
  }

  stateRecord(slug: string): Promise<{ rev: number, data: unknown } | undefined> {
    return guard(() => runtimeOf(this).stateRecord(slug))
  }

  asHost<T>(fn: () => T): T {
    const runtime = runtimeOf(this)
    const row = runningRow()
    if (row !== undefined && !runtime.builtInRow(row)) throw new Error(`widgets: the widget row ${row} is not built in, so it can not run host code`)
    return runtime.asHost(fn)
  }

  restoreProgram(slug: string, record: ProgramRecord | undefined, options: { by?: string } = {}): Promise<void> {
    return guard(() => runtimeOf(this).restoreProgram(slug, record, options.by ?? `plugin:${this.ctx.fiber.name}`))
  }

  adoptSeed(slug: string, seed: string): Promise<void> {
    return guard(() => runtimeOf(this).adoptSeed(slug, seed))
  }

  heldReason(slug: string): Promise<string | undefined> {
    return guard(() => runtimeOf(this).heldReason(slug))
  }

  clearOff(slug: string): void {
    guard(() => { runtimeOf(this).clearOff(slug) })
  }

  builtInSlug(slug: string): Promise<boolean> {
    return guard(() => runtimeOf(this).builtInSlug(slug))
  }

  releaseHeld(slug: string): Promise<boolean> {
    return guard(() => runtimeOf(this).releaseHeld(slug))
  }

  holdLift(slug: string): void {
    guard(() => { runtimeOf(this).holdLift(slug) })
  }

  settleLift(slug: string, ok: boolean): void {
    guard(() => { runtimeOf(this).settleLift(slug, ok) })
  }

  rowsOf(slug: string): RegisteredRows {
    return guard(() => runtimeOf(this).rowsOf(slug))
  }

  windowData(slug: string): WindowData {
    return guard(() => runtimeOf(this).windowData(slug))
  }

  windowChip(slug: string): WindowChip {
    return guard(() => runtimeOf(this).windowChip(slug))
  }

  windowKnown(slug: string): boolean {
    return guard(() => runtimeOf(this).windowKnown(slug))
  }

  setWindow(slug: string, change: WindowChange, author: WindowAuthor = {}): Promise<WindowData> {
    return guard(() => runtimeOf(this).setWindow(slug, change, author))
  }

  setLook(slug: string, change: Readonly<Record<string, unknown>>): Promise<WidgetLook> {
    return guard(() => runtimeOf(this).setLook(slug, change))
  }

  titles(slug: string, codeTitle?: string): WidgetTitles {
    return guard(() => runtimeOf(this).titles(slug, codeTitle))
  }

  setName(slug: string, name: string | null): Promise<WidgetTitles> {
    return guard(() => runtimeOf(this).setName(slug, name))
  }

  startMinimised(slug: string): Promise<void> {
    return guard(() => runtimeOf(this).startMinimised(slug))
  }

  forgetWindow(slug: string): Promise<void> {
    return guard(() => runtimeOf(this).forgetWindow(slug))
  }

  ignoredArgs(slug: string, action: string, args: unknown): string[] {
    return guard(() => runtimeOf(this).ignoredArgs(slug, action, args))
  }

  memories(slug: string): Promise<PersonalMemories> {
    return guard(() => runtimeOf(this).memories(slug))
  }

  memoryList(slug: string): Promise<MemoryList> {
    return guard(() => runtimeOf(this).memoryList(slug))
  }

  changeMemories(slug: string, change: NoteChange, by: string): Promise<MemoryChanged> {
    return guard(() => runtimeOf(this).changeMemories(slug, change, by))
  }

  notes(slug: string): Promise<WidgetNote[]> {
    return guard(() => runtimeOf(this).notes(slug))
  }

  changeNotes(slug: string, change: NoteChange, by: string): Promise<WidgetNote> {
    return guard(() => runtimeOf(this).changeNotes(slug, change, by))
  }

  forgetNotes(slug: string, kind: NoteKindName = 'how'): Promise<void> {
    return guard(() => runtimeOf(this).forgetNotes(slug, kind))
  }

  commit(slug: string, name: string | undefined): void {
    guard(() => { runtimeOf(this).commit(slug, name) })
  }

  committed(slug: string): string | undefined {
    return guard(() => runtimeOf(this).committed(slug))
  }
}

function guard<T>(fn: () => T): T {
  const row = runningRow()
  if (row !== undefined) throw new Error(`widgets: the widget row ${row} can not use the install records`)
  return fn()
}

interface OpenStream {
  send(frame: Uint8Array): void
  close(): void
}

interface Entry {
  readonly slug: string
  registration: Registration
  readonly streams: Set<OpenStream>
  tail: Promise<unknown>
  seeded: Promise<void>
  routes: (() => Promise<void>)[]
  failure?: string
  end?: () => Promise<void>
}

interface Run extends AttentionRun {
  readonly signal: AbortSignal | undefined
  readonly by: string
  readonly action: string | undefined
  readonly query: boolean
  wrote: boolean
  committed: boolean
  readonly writes: Set<Promise<unknown>>
  readonly request?: { readonly key: string, readonly hash: string }
  settled: boolean
  draft?: { data: unknown, changed: boolean }
  ended: boolean
}

interface Slot {
  readonly slug: string
  readonly run: Run
}

const json = (status: number, body: unknown): Response => Response.json(body, { status })
const sseFrame = (message: unknown): Uint8Array => encoder.encode(`data: ${JSON.stringify(message)}\n\n`)

function failure(error: unknown): Response {
  if (error instanceof WidgetError) {
    return json(error.status, { ok: false, error: { code: error.code, message: error.message, ...(error.rev === undefined ? {} : { rev: error.rev }) } })
  }
  if (error instanceof WindowError) return json(error.status, { ok: false, error: { code: error.code, message: error.message } })
  return json(500, { ok: false, error: { code: 'handler-error', message: errorText(error) } })
}

function eventStream(request: Request, streams: Set<OpenStream>, first: () => unknown, after: readonly unknown[] = []): Response {
  let closed = false
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  const open: OpenStream = {
    send(frame) {
      try { controller?.enqueue(frame) } catch { /* the reader is gone; close() follows */ }
    },
    close() {
      if (closed) return
      closed = true
      streams.delete(open)
      clearInterval(timer)
      try { controller?.close() } catch { /* already closed */ }
    },
  }
  const body = new ReadableStream<Uint8Array>({
    start(started) {
      controller = started
      started.enqueue(encoder.encode('retry: 1000\n\n'))
      started.enqueue(sseFrame(first()))
      for (const message of after) started.enqueue(sseFrame(message))
      streams.add(open)
      if (request.signal.aborted) {
        open.close()
        return
      }
      request.signal.addEventListener('abort', () => { open.close() }, { once: true })
      timer = setInterval(() => { open.send(encoder.encode(': ping\n\n')) }, PING_MS)
    },
    cancel() {
      open.close()
    },
  })
  return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' } })
}

async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    throw new WidgetError('bad-request', 'the body is not JSON')
  }
}

function lateWrite(fiber: Fiber, slug: string): WidgetError | undefined {
  if (!expiredFiber(fiber)) return undefined
  return new WidgetError('widget-failed', `${slug}: a disposer of the row of this code did not end in its time limit, so this code can not write`)
}

export const name = 'berberine-widgets'
export const inject = ['connection', 'storageDomain']

export interface Config {
  requestTtlMs: number
}

export const Config: Schema<Config> = Schema.object({
  requestTtlMs: Schema.natural().default(DEFAULT_REQUEST_TTL_MS),
})

export function apply(ctx: Context, config: Config): void {
  const requestTtlMs = config.requestTtlMs
  let testStallMs = Math.max(0, Number(process.env[TEST_AS_HOST_STALL_ENV] ?? 0) || 0)
  function testHostStall(): void {
    const stallMs = testStallMs
    testStallMs = 0
    for (const end = Date.now() + stallMs; Date.now() < end;) {}
  }
  const widgets = new Map<string, Entry>()
  const safeMode = process.env[SAFE_MODE_ENV] === '1'
  const off = new Map<string, { title: string, message: string, agent: boolean }>()
  const events = new Set<OpenStream>()
  const slot = new AsyncLocalStorage<Slot>()
  const attention = createAttention({ current: () => slot.getStore(), liveEntry, lateWrite, changeWindow, fail: (code, message) => new WidgetError(code, message), warn: (message) => { ctx.logger.warn(message) } })
  const catalog = loadCatalog(slotCatalogFile)
  if (!catalog.ok) ctx.logger.warn(`widgets: the slot catalog is unavailable, so slot widgets can not draw: ${catalog.reason}`)
  const slotHelpers = createSlot({ catalog, running: () => { const store = slot.getStore(); return store === undefined ? undefined : widgets.get(store.slug)?.registration.actions } })
  const inflight = new Map<string, { hash: string, promise: Promise<CallOutcome> }>()
  let domain: WidgetsDomain | undefined

  const ready = ctx.storageDomain.open(widgetsDomain).then(async (opened) => {
    for (const [slug, record] of legacyWrites(opened.table('windows').entries(), WINDOW_CHOICES)) await opened.table('windows').put(slug, record)
    domain = opened
    const now = Date.now()
    const expired = [...opened.table('requests').entries()].filter(([, record]) => now - record.at > requestTtlMs).map(([key]) => key)
    if (expired.length > 0) await opened.table('requests').deleteMany(expired)
    await dropOldRequests(opened.table('aside'), now - requestTtlMs)
    return opened
  })
  ready.catch((error: unknown) => { ctx.logger.error('widgets: the storage domain did not open; each widget call fails', error) })
  ready.then(() => { startupMark('widgets-ready') }).catch(() => undefined) // ignore-error: the catch above logs a failed open
  ready.then((opened) => { for (const slug of opened.table('windows').keys()) addWindowRoute(slug) }).catch(() => undefined)

  let stopping = false
  let longestTimeoutMs = DEFAULT_TIMEOUT_MS
  const running = new Set<Promise<unknown>>()
  function admit<T>(work: () => Promise<T>): Promise<T> {
    if (stopping) return Promise.reject(new WidgetError('busy', 'the widget runtime is stopping'))
    const promise = work()
    running.add(promise)
    const forget = (): void => { running.delete(promise) }
    promise.then(forget, forget)
    return promise
  }

  function guarded(handler: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
    return (request) => admit(() => handler(request)).catch(failure)
  }

  ctx.effect(() => async () => {
    stopping = true
    for (const open of [...events]) open.close()
    const bound = 2 * longestTimeoutMs + 1_000
    let timer: ReturnType<typeof setTimeout> | undefined
    const drained = await Promise.race([
      Promise.allSettled([...running]).then(() => true),
      new Promise<false>((resolve) => { timer = setTimeout(() => { resolve(false) }, bound) }),
    ])
    clearTimeout(timer)
    if (!drained) ctx.logger.error(`widgets: ${String(running.size)} calls still ran after ${String(bound)} ms; the domain closes under them, and their writes fail`)
    const opened = await ready.catch(() => undefined)
    await opened?.close()
  }, 'widgets: drain the calls, then close the domain')

  const epoch = randomUUID().slice(0, 8)
  const log: WidgetChange[] = []
  let seq = 0
  const listeners = new Set<(change: WidgetChange) => unknown>()
  const listenerFailed = (error: unknown): void => { ctx.logger.warn('widgets: a change listener threw', error) }
  function logChange(change: Omit<WidgetChange, 'seq' | 'at'>): void {
    seq += 1
    const logged = { seq, at: Date.now(), ...change }
    log.push(logged)
    if (log.length > CHANGE_LOG_SIZE) log.shift()
    if (change.slug !== MAIN_SLUG) signalMain()
    for (const fn of [...listeners]) {
      try {
        const result = slot.exit(() => fn(logged))
        if (typeof (result as PromiseLike<unknown> | undefined)?.then === 'function') Promise.resolve(result).catch(listenerFailed)
      } catch (error) {
        listenerFailed(error)
      }
    }
  }
  function listen(fn: (change: WidgetChange) => unknown): () => void {
    const own = (change: WidgetChange): unknown => fn(change)
    listeners.add(own)
    return () => { listeners.delete(own) }
  }
  let mainFrame: ReturnType<typeof setTimeout> | undefined
  function signalMain(): void {
    if (mainFrame !== undefined) return
    mainFrame = setTimeout(() => {
      mainFrame = undefined
      push(MAIN_SLUG, { type: 'data' })
    }, MAIN_FRAME_MS)
  }
  ctx.effect(() => () => { clearTimeout(mainFrame) }, 'widgets: stop the frame of main')
  const cursor = (): string => `${epoch}:${String(seq)}`
  function changes(since: string | undefined): { cursor: string, changes: WidgetChange[], reset?: true } {
    const now = cursor()
    if (since === undefined || since === '') return { cursor: now, changes: [] }
    const [sinceEpoch, sinceText] = since.split(':')
    const sinceSeq = Number(sinceText)
    const oldest = log[0]?.seq ?? seq + 1
    if (sinceEpoch !== epoch || !Number.isInteger(sinceSeq) || sinceSeq > seq || sinceSeq + 1 < oldest) {
      return { cursor: now, changes: [], reset: true }
    }
    return { cursor: now, changes: log.filter((change) => change.seq > sinceSeq) }
  }

  function push(slug: string, message: unknown): void {
    const entry = widgets.get(slug)
    if (entry === undefined) return
    const frame = sseFrame(message)
    for (const open of [...entry.streams]) open.send(frame)
  }
  const windowed = (slug: string): boolean => slug !== MAIN_SLUG
  let windowReadFailed = false
  function windowRecord(slug: string): WindowRecord | undefined {
    try {
      return currentRecord(domain?.table('windows').get(slug), WINDOW_CHOICES)
    } catch (error) {
      if (!windowReadFailed) ctx.logger.warn(`widgets: the window data of the widget windows can not be read; each window shows with its defaults: ${errorText(error)}`)
      windowReadFailed = true
      return undefined
    }
  }
  const codeTitleOf = (slug: string): string => widgets.get(slug)?.registration.title ?? off.get(slug)?.title ?? slug
  const titles = (slug: string, codeTitle = codeTitleOf(slug)): WidgetTitles => widgetTitles(windowRecord(slug), codeTitle)
  function windowData(slug: string, record: WindowRecord | undefined): WindowData {
    return windowDataOf(slug, record, widgets.get(slug)?.registration.window ?? WINDOW_DEFAULTS, widgetTitles(record, codeTitleOf(slug)).title)
  }
  const windowOf = (slug: string): WindowData => windowData(slug, windowRecord(slug))
  function chipOf(slug: string): WindowChip {
    const registration = widgets.get(slug)?.registration
    return chipOfState(titles(slug).title, held(slug) === undefined ? registration?.window.chip : undefined, () => stateOf(slug)?.data ?? registration?.initialState)
  }

  function sendEvent(message: unknown): void {
    const frame = sseFrame(message)
    for (const open of [...events]) open.send(frame)
  }
  function pushEvent(message: { type: 'added' | 'removed', slug: string }): void {
    if (!windowed(message.slug)) return
    if (message.type === 'removed') {
      sendEvent(message)
      return
    }
    sendEvent({ ...message, window: windowOf(message.slug), chip: chipOf(message.slug) })
  }
  function eventsHello(): { type: 'hello', slugs: string[], windows: Record<string, WindowData>, chips: Record<string, WindowChip> } {
    const slugs = [...widgets.keys()].filter(windowed)
    const windows = Object.fromEntries(slugs.map((slug) => [slug, windowOf(slug)]))
    const chips = Object.fromEntries(slugs.map((slug) => [slug, chipOf(slug)]))
    return { type: 'hello', slugs, windows, chips }
  }
  ctx.on('domain/changed', (change) => {
    if (change.domain !== 'widgets') return
    if (change.table === 'windows') {
      if (!widgets.has(change.key) || !windowed(change.key)) return
      const window = windowData(change.key, change.operation === 'put' ? currentRecord(change.value as StoredWindowRecord, WINDOW_CHOICES) : undefined)
      sendEvent({ type: 'window', slug: change.key, window, chip: chipOf(change.key) })
      signalMain()
      return
    }
    if (change.table === 'memories') {
      signalMain()
      return
    }
    if (change.operation !== 'put') return
    const rev = (change.value as { rev: number }).rev
    if (change.table === 'state') {
      push(change.key, { type: 'data', rev })
      const record = windowed(change.key) && widgets.get(change.key)?.registration.window.chip !== undefined ? windowRecord(change.key) : undefined
      if (record?.minimised === true) sendEvent({ type: 'window', slug: change.key, window: windowData(change.key, record), chip: chipOf(change.key) })
    }
    else if (change.table === 'program') push(change.key, { type: 'program', rev })
  })

  function held(slug: string): string | undefined {
    if (domain === undefined || slug === MAIN_SLUG || stateOf(slug) !== undefined) return undefined
    const record = asideOf(domain.table('aside'), 'state', slug)
    return record === undefined ? undefined : heldReason(record)
  }
  async function releaseHeld(slug: string): Promise<boolean> {
    const store = await ready
    return held(slug) !== undefined && releaseAside(store.table('aside'), 'state', slug, Date.now())
  }
  function refuseHeld(slug: string): void {
    const reason = held(slug)
    if (reason !== undefined) throw new WidgetError('data-held', `${slug}: ${reason}`)
  }

  function liveEntry(slug: string): Entry {
    const entry = widgets.get(slug)
    if (entry === undefined) throw new WidgetError('unknown-widget', `no widget ${JSON.stringify(slug)}`)
    refuseHeld(slug)
    if (entry.failure !== undefined) throw new WidgetError('widget-failed', `${slug} failed: ${entry.failure}`)
    return entry
  }
  function opened(): WidgetsDomain {
    if (domain === undefined) throw new Error('widgets: the storage domain is not open')
    return domain
  }
  const stateOf = (slug: string): { rev: number, data: unknown } | undefined => domain?.table('state').get(slug)
  const timeoutOf = (entry: Entry, action?: WidgetAction<unknown>): number =>
    action?.timeoutMs ?? entry.registration.timeoutMs ?? DEFAULT_TIMEOUT_MS

  function enqueue<T>(entry: Entry, waitMs: number, run: Run, job: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let started = false
      let cancelled = false
      const waitTimer = setTimeout(() => {
        if (started) return
        cancelled = true
        reject(new WidgetError('busy', `${entry.slug}: waited ${String(waitMs)} ms behind other writes; it did not run`))
      }, waitMs)
      const turn = async (): Promise<void> => {
        clearTimeout(waitTimer)
        if (cancelled) return
        started = true
        try {
          resolve(await slot.run({ slug: entry.slug, run }, job))
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)))
        }
      }
      entry.tail = entry.tail.then(turn, turn)
    })
  }

  const liveMarks = (marks: Record<string, WriteMark> | undefined, now: number): Record<string, WriteMark> =>
    Object.fromEntries(Object.entries(marks ?? {}).filter(([, mark]) => now - mark.at <= requestTtlMs))

  function markOf(key: string): WriteMark | undefined {
    const now = Date.now()
    for (const [, record] of opened().table('state').entries()) {
      const mark = record.requests?.[key]
      if (mark !== undefined && now - mark.at <= requestTtlMs) return mark
    }
    return undefined
  }

  async function settleWrites(run: Run): Promise<void> {
    for (let count = -1; count !== run.writes.size;) {
      count = run.writes.size
      await Promise.allSettled(run.writes)
    }
  }

  function write(entry: Entry, fn: (state: unknown) => unknown, run: Run): Promise<unknown> {
    if (run.signal?.aborted === true) return Promise.reject(new WidgetError('timeout', 'a write after the timeout was refused'))
    if (run.settled) return Promise.reject(new WidgetError('handler-error', 'a write after the call ended was refused'))
    if (run.action !== undefined) return stage(entry, fn, run)
    return store(entry, fn, run)
  }

  function store(entry: Entry, fn: (state: unknown) => unknown, run: Run): Promise<unknown> {
    const pending = writeNow(entry, fn, run)
    run.writes.add(pending)
    return pending
  }

  function draftOf(entry: Entry, run: Run): { data: unknown, changed: boolean } {
    run.draft ??= { data: structuredClone(stateOf(entry.slug)?.data), changed: false }
    return run.draft
  }

  function stage(entry: Entry, fn: (state: unknown) => unknown, run: Run): Promise<unknown> {
    if (run.ended) return Promise.reject(new WidgetError('handler-error', 'a write after the handler ended was refused'))
    try {
      const data = fn(draftOf(entry, run).data)
      if (data instanceof Promise) throw new TypeError('widgets: the update function must be synchronous')
      assertStorable(data)
      run.draft = { data, changed: true }
      return Promise.resolve(data)
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)))
    }
  }

  function commitDraft(entry: Entry, run: Run): Promise<unknown> {
    const draft = run.draft
    const stored = draft?.changed !== true ? Promise.resolve(undefined) : store(entry, () => draft.data, run)
    return run.attention === true ? stored.then((value) => { attention.commit(entry.slug, run); return value }) : stored
  }

  async function writeNow(entry: Entry, fn: (state: unknown) => unknown, run: Run): Promise<unknown> {
    await entry.seeded
    const table = (await ready).table('state')
    if (run.signal?.aborted === true) throw new WidgetError('timeout', 'a write after the timeout was refused')
    let data: unknown
    const stored = await table.update(entry.slug, (current) => {
      if (run.signal?.aborted === true) throw new WidgetError('timeout', 'a write after the timeout was refused')
      data = fn(current.data)
      if (data instanceof Promise) throw new TypeError('widgets: the update function must be synchronous')
      assertStorable(data)
      run.committed = true
      const rev = current.rev + 1
      const now = Date.now()
      const requests = liveMarks(current.requests, now)
      if (run.request !== undefined) requests[run.request.key] = { hash: run.request.hash, at: now, rev }
      return Object.keys(requests).length === 0 ? { rev, data } : { rev, data, requests }
    })
    run.wrote = true
    logChange({ slug: entry.slug, kind: 'state', by: run.by, ...(run.action === undefined ? {} : { action: run.action }), rev: stored.rev })
    if (run.action !== undefined) {
      const aborted = (signal: AbortSignal | undefined): boolean => signal?.aborted === true
      logChange({ slug: entry.slug, kind: 'call', by: run.by, action: run.action, outcome: aborted(run.signal) ? 'timeout-after-write' : 'ok', rev: stored.rev })
    }
    return data
  }

  function update(slug: string, fn: (state: unknown) => unknown, by: string): Promise<unknown> {
    const entry = liveEntry(slug)
    const current = slot.getStore()
    if (current?.run.signal?.aborted === true) return Promise.reject(new WidgetError('timeout', 'a write after the timeout was refused'))
    if (current?.slug === slug && !current.run.settled && !current.run.ended) {
      if (current.run.query) return Promise.reject(new WidgetError('handler-error', `the query ${String(current.run.action)} cannot write`))
      return write(entry, fn, current.run)
    }
    const run: Run = { signal: undefined, by, action: undefined, query: false, wrote: false, committed: false, writes: new Set(), settled: false, ended: false }
    return enqueue(entry, timeoutOf(entry), run, () => write(entry, fn, run))
  }

  async function execute(entry: Entry, action: WidgetAction<unknown>, args: unknown, run: Run & { signal: AbortSignal }, abort: () => void): Promise<unknown> {
    const timeoutMs = timeoutOf(entry, action)
    const scope: WidgetScope<unknown> = {
      get state() {
        if (action.kind !== 'mutation') return stateOf(entry.slug)?.data
        if (!run.ended && !run.signal.aborted) return draftOf(entry, run).data
        return structuredClone(stateOf(entry.slug)?.data)
      },
      update: (fn) => {
        if (action.kind !== 'mutation') return Promise.reject(new WidgetError('handler-error', `the query ${action.name} cannot write`))
        return write(entry, fn, run)
      },
      signal: run.signal, attention: () => { attention.mark(run, action) },
    }
    const late = `${entry.slug}.${action.name} took longer than ${String(timeoutMs)} ms`
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        abort()
        if (!run.committed) {
          reject(new WidgetError('timeout', late))
          return
        }
        void settleWrites(run).then(() => {
          if (!run.wrote) reject(new WidgetError('timeout', late))
          else reject(new WidgetError('timeout-after-write', `${late}; its write landed at rev ${String(stateOf(entry.slug)?.rev ?? 0)}, and its later writes are refused`, stateOf(entry.slug)?.rev ?? 0))
        })
      }, timeoutMs)
    })
    const handled = Promise.resolve().then(() => runAs(entry.registration.row, () => action.handler(args, scope))).then(
      async (value) => {
        run.ended = true
        const aborted = (): boolean => run.signal.aborted
        if (aborted()) return timeout
        try {
          await commitDraft(entry, run)
        } catch (error) {
          if (aborted()) return timeout
          throw error
        }
        return aborted() ? timeout : value
      },
      (error: unknown) => {
        run.ended = true
        if (run.signal.aborted) return timeout
        if (error instanceof WidgetError) throw new WidgetError('handler-error', `${error.code}: ${error.message}`)
        throw error instanceof Error ? error : new Error(String(error))
      },
    )
    const logEnd = (outcome: 'ok' | WidgetErrorCode): void => {
      if (action.kind !== 'mutation' || run.wrote) return
      logChange({ slug: entry.slug, kind: 'call', by: run.by, action: action.name, outcome, rev: stateOf(entry.slug)?.rev ?? 0 })
    }
    try {
      const value = await Promise.race([handled, timeout])
      logEnd('ok')
      return value
    } catch (error) {
      if (error instanceof WidgetError) {
        logEnd(error.code)
        throw error
      }
      ctx.logger.warn(`widgets: ${entry.slug}.${action.name} threw`, error)
      logEnd('handler-error')
      throw new WidgetError('handler-error', errorText(error))
    } finally {
      clearTimeout(timer)
    }
  }

  function runAction(entry: Entry, action: WidgetAction<unknown>, args: unknown, caller: string, request?: Run['request']): Promise<CallOutcome> {
    const controller = new AbortController()
    const run = {
      signal: controller.signal, by: caller, action: action.name, query: action.kind === 'query',
      wrote: false, committed: false, writes: new Set<Promise<unknown>>(), ...(request === undefined ? {} : { request }), settled: false, ended: false,
    }
    const job = async (): Promise<CallOutcome> => {
      let ended: { ok: true, result: unknown } | { ok: false, error: unknown }
      try {
        ended = { ok: true, result: await execute(entry, action, args, run, () => { controller.abort() }) }
      } catch (error) {
        ended = { ok: false, error }
      }
      await settleWrites(run)
      run.settled = true
      if (!ended.ok) {
        if (ended.error instanceof WidgetError) {
          ended.error.wrote = run.wrote
          if (run.wrote) ended.error.rev ??= stateOf(entry.slug)?.rev ?? 0
        }
        throw ended.error
      }
      return { result: storableResult(ended.result), rev: stateOf(entry.slug)?.rev ?? 0 }
    }
    if (action.kind === 'query') return slot.run({ slug: entry.slug, run }, job)
    return enqueue(entry, timeoutOf(entry, action), run, job)
  }

  async function call(slug: string, name: string, args: unknown, options: CallOptions): Promise<CallOutcome> {
    const output = widgets.get(slug)?.registration.output
    const outcome = await callAction(slug, name, args, options)
    const warning = outcome.resultLost === true ? undefined : output?.check(name, outcome.result)
    return warning === undefined ? outcome : { ...outcome, warning }
  }

  async function callAction(slug: string, name: string, args: unknown, { caller, requestId }: CallOptions): Promise<CallOutcome> {
    const entry = liveEntry(slug)
    const action = entry.registration.actions.get(name)
    if (action === undefined) throw new WidgetError('unknown-action', `the widget ${slug} has no action ${JSON.stringify(name)}; its actions are ${[...entry.registration.actions.keys()].join(', ') || 'none'}`)
    let parsed: unknown = args ?? {}
    if (action.args !== undefined) {
      const checked = action.args.safeParse(parsed)
      if (!checked.success) throw new WidgetError('invalid-args', z.prettifyError(checked.error))
      parsed = checked.data
    }
    if (action.kind === 'query' || requestId === undefined) {
      await entry.seeded
      return runAction(entry, action, parsed, caller)
    }

    const key = hashOf([caller, requestId])
    const hash = hashOf([slug, name, parsed])
    const pending = inflight.get(key)
    if (pending !== undefined) {
      if (pending.hash !== hash) throw new WidgetError('idempotency-conflict', `the requestId ${requestId} was used for a different call`)
      return { ...(await pending.promise), replayed: true }
    }
    const promise = runOnce(entry, action, parsed, caller, requestId, { key, hash })
    inflight.set(key, { hash, promise })
    try {
      return await promise
    } finally {
      inflight.delete(key)
    }
  }

  async function runOnce(entry: Entry, action: WidgetAction<unknown>, parsed: unknown, caller: string, requestId: string, request: { key: string, hash: string }): Promise<CallOutcome> {
    const { key, hash } = request
    await entry.seeded
    const requests = (await ready).table('requests')
    const stored = requests.get(key)
    if (stored !== undefined && Date.now() - stored.at <= requestTtlMs) {
      if (stored.hash !== hash) throw new WidgetError('idempotency-conflict', `the requestId ${requestId} was used for a different call`)
      if (stored.outcome.ok) return { result: stored.outcome.result, rev: stored.outcome.rev, replayed: true }
      throw new WidgetError(stored.outcome.code, stored.outcome.message, stored.outcome.rev)
    }
    const mark = markOf(key)
    if (mark !== undefined) {
      if (mark.hash !== hash) throw new WidgetError('idempotency-conflict', `the requestId ${requestId} was used for a different call`)
      return { result: null, rev: mark.rev, replayed: true, resultLost: true }
    }
    if (asideOf((await ready).table('aside'), 'requests', key) !== undefined) {
      return { result: null, rev: stateOf(entry.slug)?.rev ?? 0, replayed: true, resultLost: true }
    }
    try {
      const outcome = await runAction(entry, action, parsed, caller, request)
      await remember(requests, key, { hash, at: Date.now(), outcome: { ok: true, result: outcome.result, rev: outcome.rev } })
      return outcome
    } catch (error) {
      if (error instanceof WidgetError && error.wrote) {
        await remember(requests, key, { hash, at: Date.now(), outcome: { ok: false, code: error.code, message: error.message, ...(error.rev === undefined ? {} : { rev: error.rev }) } })
      }
      throw error
    }
  }

  async function remember(requests: KvTable<string, StoredRequest>, key: string, record: StoredRequest): Promise<void> {
    const now = Date.now()
    const expired = [...requests.entries()].filter(([, old]) => now - old.at > requestTtlMs).map(([old]) => old)
    if (expired.length > 0) await requests.deleteMany(expired)
    await requests.put(key, record)
  }

  async function setProgram(slug: string, text: string, by: string): Promise<{ rev: number }> {
    const entry = liveEntry(slug)
    if (typeof text !== 'string' || text.trim() === '') throw new WidgetError('bad-request', 'the program text must be a non-empty string')
    await entry.seeded
    const table = (await ready).table('program')
    const next = table.get(slug) === undefined
      ? await table.put(slug, { rev: 1, text, updatedAt: Date.now() }).then(() => ({ rev: 1 }))
      : await table.update(slug, (old) => ({ rev: old.rev + 1, text, updatedAt: Date.now(), ...(old.seed === undefined ? {} : { seed: old.seed }) }))
    logChange({ slug, kind: 'program', by, rev: next.rev })
    return { rev: next.rev }
  }

  async function programRecord(slug: string): Promise<ProgramRecord | undefined> {
    const store = await ready
    await widgets.get(slug)?.seeded.catch(() => undefined)
    return store.table('program').get(slug)
  }

  async function stateRecord(slug: string): Promise<{ rev: number, data: unknown } | undefined> {
    const store = await ready
    await widgets.get(slug)?.seeded.catch(() => undefined)
    const state = store.table('state').get(slug)
    return state === undefined ? undefined : { rev: state.rev, data: state.data }
  }

  async function restoreProgram(slug: string, record: ProgramRecord | undefined, by: string): Promise<void> {
    const table = (await ready).table('program')
    await widgets.get(slug)?.seeded.catch(() => undefined)
    const now = table.get(slug)
    if (now === record) return
    if (record === undefined) await table.delete(slug)
    else await table.put(slug, record)
    logChange({ slug, kind: 'program', by, rev: record?.rev ?? 0 })
  }

  async function adoptSeed(slug: string, seed: string): Promise<void> {
    const table = (await ready).table('program')
    if (table.get(slug)?.seed !== undefined || table.get(slug) === undefined) return
    await table.update(slug, (current) => current.seed === undefined ? { ...current, seed } : current)
  }

  function addRoutes(entry: Entry): (() => Promise<void>)[] {
    const { slug } = entry
    const base = `/api/widgets/${slug}`
    return [
      ctx.connection.fetch.register({
        path: `${base}/program`,
        methods: ['GET'],
        requestBody: 'buffered',
        fetch: guarded(async () => {
          try {
            refuseHeld(slug)
            if (entry.failure !== undefined) throw new WidgetError('widget-failed', `${slug} failed: ${entry.failure}`)
            await entry.seeded
            const program = opened().table('program').get(slug)
            return json(200, { rev: program?.rev ?? 0, text: program?.text ?? entry.registration.program, catalog: entry.registration.catalog })
          } catch (error) {
            return failure(error)
          }
        }),
      }),
      ctx.connection.fetch.register({
        path: `${base}/call`,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: guarded(async (request) => {
          try {
            const body = await readBody(request)
            if (body === null || typeof body !== 'object' || typeof (body as { action?: unknown }).action !== 'string') {
              throw new WidgetError('bad-request', 'the body must be { action, args, requestId? }')
            }
            const { action, args, requestId } = body as { action: string, args?: unknown, requestId?: unknown }
            if (requestId !== undefined && typeof requestId !== 'string') throw new WidgetError('bad-request', 'requestId must be a string')
            const out = await call(slug, action, args, { caller: 'page', ...(requestId === undefined ? {} : { requestId }) })
            return json(200, { ok: true, result: out.result, rev: out.rev, ...(out.replayed ? { replayed: true } : {}), ...(out.resultLost ? { resultLost: true } : {}) })
          } catch (error) {
            return failure(error)
          }
        }),
      }),
      ctx.connection.fetch.register({
        path: `${base}/stream`,
        methods: ['GET'],
        requestBody: 'buffered',
        fetch: guarded(async (request) => {
          await entry.seeded.catch(() => undefined)
          return eventStream(request, entry.streams, () => ({
            type: 'hello',
            rev: stateOf(slug)?.rev ?? 0,
            programRev: entry.failure === undefined && held(slug) === undefined ? domain?.table('program').get(slug)?.rev ?? 0 : -1,
          }), slug === MAIN_SLUG ? [{ type: 'data' }] : [])
        }),
      }),
    ]
  }

  const windowRoutes = new Set<string>()
  function addWindowRoute(slug: string): void {
    if (windowRoutes.has(slug) || !SLUG.test(slug)) return
    windowRoutes.add(slug)
    ctx.connection.fetch.register({
      path: `/api/widget-windows/${slug}`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: guarded(async (request) => {
        try {
          const change = parseWindowChange(await readBody(request))
          return json(200, { ok: true, window: await setWindow(slug, change, {}) })
        } catch (error) {
          return failure(error)
        }
      }),
    })
  }

  async function seed(registration: Registration): Promise<void> {
    const store = await ready
    if (held(registration.slug) !== undefined) {
      signalMain()
      refuseHeld(registration.slug)
    }
    const program = store.table('program').get(registration.slug)
    const hash = seedHash(registration.program)
    const hashed = registration.agent === true || registration.builtIn === true
    const stale = registration.builtIn === true
      ? program?.seed !== hash
      : registration.agent === true && program?.seed !== undefined && program.seed !== hash
    if (program === undefined) {
      await store.table('program').put(registration.slug, { rev: 1, text: registration.program, updatedAt: Date.now(), ...(hashed ? { seed: hash } : {}) })
    } else if (stale) {
      const rev = program.rev + 1
      await store.table('program').put(registration.slug, { rev, text: registration.program, updatedAt: Date.now(), seed: hash })
      logChange({ slug: registration.slug, kind: 'program', by: 'seed', rev })
    }
    const state = store.table('state').get(registration.slug)
    if (state === undefined) {
      await store.table('state').put(registration.slug, { rev: 0, data: registration.initialState ?? null })
    } else if (state.requests !== undefined) {
      const requests = liveMarks(state.requests, Date.now())
      if (Object.keys(requests).length !== Object.keys(state.requests).length) {
        await store.table('state').put(registration.slug, Object.keys(requests).length === 0 ? { rev: state.rev, data: state.data } : { rev: state.rev, data: state.data, requests })
      }
    }
  }

  function add(registration: Registration, bundle: string | undefined, builtIn: () => boolean, failure?: string): () => Promise<void> {
    const { slug } = registration
    if (failure === undefined && safeMode && !builtIn()) {
      const message = `safe mode: the widget ${slug} of ${bundle ?? 'an unknown bundle'} is off for this Host start; only built-in widgets run`
      off.set(slug, { title: registration.title, message, agent: registration.agent === true })
      addWindowRoute(slug)
      ctx.logger.warn(`widgets: ${message}`)
      throw new WidgetError('safe-mode', message)
    }
    checkCycles(slug, registration.subscriptions, (source) => [
      ...(widgets.get(source)?.registration.subscriptions ?? []),
      ...(standby.get(source)?.registration.subscriptions ?? []),
    ])
    registration.builtIn = registration.agent !== true && builtIn()
    registration.replaceable = registration.agent === true
      || (registration.row !== undefined && rowId(registration.row) === `berberine-widget-${slug}` && !registration.builtIn)
    const owner = committedRow(slug)
    const deferred = registration.replaceable && owner !== undefined && registration.row !== undefined && rowId(registration.row) !== owner
    if (failure !== undefined && held(slug) === undefined && registration.row !== undefined && rowId(registration.row) === ownerName(slug)) fallBack(slug, registration.row)
    const current = widgets.get(slug)
    if (failure !== undefined && deferred) return () => Promise.resolve()
    if (current === undefined) return failure === undefined && deferred && !standby.has(slug) ? wait(registration) : start(registration, Promise.resolve(), failure)
    if (failure === undefined && registration.replaceable && current.registration.replaceable === true
      && registration.row !== undefined && registration.row !== current.registration.row && !standby.has(slug)) {
      const disposer = wait(registration)
      release(slug)
      return disposer
    }
    throw new WidgetError('conflict', `the slug ${slug} already has a live registration`)
  }

  const committedFile = join(resolveDshHome(), 'berberine', 'committed.json')
  function readCommits(): Map<string, string> | undefined {
    const stored = readJson(committedFile)
    if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) return undefined
    return new Map(Object.entries(stored).filter((item): item is [string, string] => typeof item[1] === 'string'))
  }
  function rebuildCommits(): Map<string, string> {
    const names = new Map<string, string[]>()
    const loader = ctx.get('loader') as LoaderView | undefined
    for (const entry of loader?.entries?.() ?? []) {
      const id = entry.options.id
      const match = typeof id === 'string' && entry.disabled !== true ? /^berberine-agent-([a-z0-9][a-z0-9-]*?)(?:\.b)?$/.exec(id) : null
      if (match?.[1] !== undefined && typeof id === 'string') names.set(match[1], [...(names.get(match[1]) ?? []), id])
    }
    return new Map([...names].flatMap(([slug, ids]) => ids.length === 1 && ids[0] !== undefined ? [[slug, ids[0]] as [string, string]] : []))
  }
  const commits = readCommits() ?? (existsSync(committedFile) ? rebuildCommits() : new Map<string, string>())
  if (existsSync(committedFile) && readCommits() === undefined) ctx.logger.warn(`widgets: ${committedFile} can not be read; it is rebuilt from the Loader config`)
  const fallback = new Set<string>()
  const installing = new Set<string>()
  function ownerName(slug: string): string | undefined {
    const name = commits.get(slug)
    const loader = ctx.get('loader') as LoaderView | undefined
    if (name === undefined || loader?.entries === undefined) return undefined
    for (const entry of loader.entries()) if (entry.options.id === name && entry.disabled !== true) return name
    return undefined
  }
  const committedRow = (slug: string): string | undefined => fallback.has(slug) ? undefined : ownerName(slug)
  function fallBack(slug: string, row: string): void {
    if (fallback.has(slug)) return
    fallback.add(slug)
    ctx.logger.warn(`widgets: the committed row ${row} of ${slug} failed in this Host start; another version of ${slug} can take it`)
    release(slug)
  }
  function release(slug: string): void {
    if (!fallback.has(slug) || !standby.has(slug) || installing.has(slug)) return
    const entry = widgets.get(slug)
    if (entry === undefined) promote(slug, Promise.resolve())
    else if (entry.failure !== undefined && entry.registration.row !== undefined && rowId(entry.registration.row) === ownerName(slug)) void entry.end?.()
  }
  function rowFailed(row: string): void {
    for (const slug of commits.keys()) if (ownerName(slug) === rowId(row)) fallBack(slug, row)
  }
  function commit(slug: string, name: string | undefined): void {
    if (name === undefined) commits.delete(slug)
    else commits.set(slug, name)
    fallback.delete(slug)
    const merged = new Map([...(readCommits() ?? []), ...commits])
    if (name === undefined) merged.delete(slug)
    writeJsonSync(committedFile, Object.fromEntries(merged))
    const item = standby.get(slug)
    if (name !== undefined && item?.registration.row !== undefined && rowId(item.registration.row) === name && !widgets.has(slug)) promote(slug, Promise.resolve())
  }

  const standby = new Map<string, { registration: Registration, dispose?: () => Promise<void> }>()

  function wait(registration: Registration): () => Promise<void> {
    const { slug } = registration
    const item: { registration: Registration, dispose?: () => Promise<void> } = { registration }
    standby.set(slug, item)
    ctx.logger.info(`widgets: the row ${String(registration.row)} waits to take over ${slug} from the row ${String(widgets.get(slug)?.registration.row)}`)
    return async () => {
      if (standby.get(slug) === item) standby.delete(slug)
      else await item.dispose?.()
    }
  }

  function promote(slug: string, after: Promise<unknown>): void {
    const item = standby.get(slug)
    if (item === undefined || widgets.has(slug)) return
    standby.delete(slug)
    item.dispose = start(item.registration, after)
  }

  function start(registration: Registration, after: Promise<unknown>, failure?: string): () => Promise<void> {
    const { slug } = registration
    for (const action of registration.actions.values()) {
      longestTimeoutMs = Math.max(longestTimeoutMs, action.timeoutMs ?? registration.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    }
    const entry: Entry = {
      slug,
      registration,
      streams: new Set(),
      tail: after,
      seeded: failure === undefined ? after.then(() => seed(registration)).then(() => writeWindowDefaults(registration)) : Promise.resolve(),
      routes: [],
      ...(failure === undefined ? {} : { failure }),
    }
    entry.seeded.catch((error: unknown) => { ctx.logger.error(`widgets: the seed of ${slug} failed; its calls fail`, error) })
    startupMark('widget-start', { slug })
    entry.seeded.then(() => { startupMark('widget-ready', { slug }) }).catch(() => undefined) // ignore-error: the catch above logs a failed seed
    widgets.set(slug, entry)
    entry.routes = addRoutes(entry)
    addWindowRoute(slug)
    logChange({ slug, kind: 'added', by: 'host' })
    pushEvent({ type: 'added', slug })

    const disconnect = registration.subscriptions.map((link) => subscribe({
      listen,
      source: (id) => widgets.get(id)?.registration,
      call: (id, action, args, caller) => admit(() => call(id, action, args, { caller })),
      warn: (message, error) => { ctx.logger.warn(message, error) },
    }, slug, link))

    entry.end = async () => {
      if (widgets.get(slug) !== entry) return
      for (const stop of disconnect) stop()
      widgets.delete(slug)
      const ending = hostCrashing() || runtimeEnding(ctx.fiber)
      const frame = sseFrame({ type: 'removed' })
      for (const open of [...entry.streams]) {
        if (!ending) open.send(frame)
        open.close()
      }
      for (const dispose of entry.routes) await dispose()
      if (ending) return
      logChange({ slug, kind: 'removed', by: 'host' })
      pushEvent({ type: 'removed', slug })
      promote(slug, entry.tail)
    }
    return entry.end
  }

  function rowsOf(slug: string): RegisteredRows {
    const entry = widgets.get(slug)
    const rows: RegisteredRows = {}
    const row = entry?.registration.row
    if (row !== undefined) rows[entry?.failure === undefined ? 'live' : 'failed'] = row
    if (fallback.has(slug)) {
      const name = ownerName(slug)
      if (name !== undefined) rows.fallback = name
    }
    const waiting = standby.get(slug)?.registration.row
    if (waiting !== undefined) rows.standby = waiting
    return rows
  }

  function summary(entry: Entry): WidgetSummary {
    const dataHeld = held(entry.slug)
    const failed = dataHeld ?? entry.failure
    return {
      slug: entry.slug,
      ...titles(entry.slug),
      rev: stateOf(entry.slug)?.rev ?? 0,
      programRev: domain?.table('program').get(entry.slug)?.rev ?? 0,
      ...(failed === undefined ? {} : { failed }),
      ...(dataHeld === undefined ? {} : { dataHeld: true as const }),
    }
  }
  function offSummary(slug: string, item: { title: string, message: string }): WidgetSummary {
    return {
      slug,
      ...titles(slug, item.title),
      rev: stateOf(slug)?.rev ?? 0,
      programRev: domain?.table('program').get(slug)?.rev ?? 0,
      off: { reason: 'safe-mode', message: item.message },
    }
  }
  const list = (): WidgetSummary[] => [
    ...[...widgets.values()].map(summary),
    ...[...off].filter(([slug]) => !widgets.has(slug)).map(([slug, item]) => offSummary(slug, item)),
  ]
  function describe(slug: string): WidgetDescription {
    const refused = off.get(slug)
    if (refused !== undefined && !widgets.has(slug)) return { ...offSummary(slug, refused), actions: [] }
    const entry = liveEntry(slug)
    const { about, actions, output } = entry.registration
    const gaps = contractGaps({ about, actions: [...actions.values()] })
    return {
      ...summary(entry),
      about,
      ...(gaps.length === 0 ? {} : { gaps }),
      catalog: entry.registration.catalog,
      ...(entry.registration.subscriptions.length ? { subscriptions: structuredClone(entry.registration.subscriptions) } : {}),
      actions: [...actions.values()].map((action) => ({
        ...(action.shared === true ? { shared: true as const } : {}),
        name: action.name,
        description: contractLine(action.description),
        kind: action.kind,
        args: action.args === undefined ? null : argsJsonSchema(action.args),
        returns: output?.types.returns[action.name] ?? null,
        timeoutMs: timeoutOf(entry, action),
      })),
      ...(output === undefined || Object.keys(output.types.$defs).length === 0 ? {} : { $defs: output.types.$defs }),
    }
  }

  ctx.connection.fetch.register({
    path: '/api/widgets',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: guarded(() => Promise.resolve(json(200, { widgets: list() }))),
  })

  ctx.connection.fetch.register({
    path: '/api/widgets/events',
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: guarded(async (request) => {
      await ready.catch(() => undefined)
      return eventStream(request, events, eventsHello)
    }),
  })

  let windowTail: Promise<unknown> = Promise.resolve()
  function changeWindow(slug: string, change: (current: WindowRecord | undefined) => WindowRecord | null | undefined): Promise<void> {
    const turn = async (): Promise<void> => {
      const table = (await ready).table('windows')
      const next = change(currentRecord(table.get(slug), WINDOW_CHOICES))
      if (next === null) await table.delete(slug)
      else if (next !== undefined) await table.put(slug, storedRecord(next))
    }
    const job = windowTail.then(turn, turn)
    windowTail = job.catch(() => undefined)
    return job
  }
  async function forgetWindow(slug: string): Promise<void> {
    await changeWindow(slug, () => null)
  }
  async function startMinimised(slug: string): Promise<void> {
    await changeWindow(slug, (current) => current === undefined ? changedRecord(current, { minimised: true }, 'agent', WINDOW_CHOICES) : undefined)
  }
  async function writeWindowDefaults(registration: Registration): Promise<void> {
    const { slug, window: defaults } = registration
    if (!windowed(slug)) return
    await changeWindow(slug, (current) => current?.resizable !== undefined ? undefined : {
      ...current,
      updatedAt: Date.now(),
      layer: current?.layer ?? defaults.layer,
      locked: current?.locked ?? false,
      width: current?.width ?? defaults.width,
      height: current?.height ?? defaults.height,
      resizable: defaults.resizable,
      chosen: current?.chosen ?? [],
    }).catch((error: unknown) => { ctx.logger.warn(`widgets: the window defaults of ${slug} were not written; its window uses them until a later start writes them: ${errorText(error)}`) })
  }
  async function setWindow(slug: string, change: WindowChange, author: WindowAuthor): Promise<WindowData> {
    const { by = 'operator' } = author
    let did: WindowDid[] = []
    if (!windowed(slug)) throw new WindowError('unknown-widget', 'the main widget has no widget window; the panel is its only window')
    if (!widgets.has(slug)) throw new WindowError('no-window', `${JSON.stringify(slug)} has no widget window: it is not live, it is turned off, or safe mode keeps it off`)
    if (by === 'agent' && change.reset === true) throw new WindowError('bad-request', 'reset is a control of the operator in the panel; an agent can not reset the position')
    await changeWindow(slug, (current) => {
      if (change.width !== undefined && !windowData(slug, current).resizable) throw new WindowError('not-resizable', `the window of ${slug} does not resize, so it keeps its size`)
      if (by === 'agent' && change.x !== undefined && windowData(slug, current).locked) throw new WindowError('window-locked', `the window of ${slug} is locked, so it does not move; nothing changed`)
      const next = changedRecord(current, change, by, WINDOW_CHOICES)
      did = windowDids(change, windowData(slug, current), windowData(slug, next))
      return next
    })
    if (did.length > 0) ctx.emit('widgets/window-changed', { ...author, slug, did })
    if (by === 'agent' && change.minimised === false) sendEvent({ type: 'front', slug })
    return windowOf(slug)
  }
  function hasRow(slug: string): boolean {
    const loader = ctx.get('loader') as LoaderView | undefined
    return [...loader?.entries?.() ?? []].some(({ options: { id } }) => typeof id === 'string' && slugOfRow(id) === slug)
  }
  function changeKnownWindow(slug: string, change: (current: WindowRecord | undefined) => WindowRecord | undefined): Promise<void> {
    return changeWindow(slug, (current) => {
      if (!windowed(slug) || (current === undefined && !widgets.has(slug) && !hasRow(slug))) throw new WindowError('unknown-widget', `this Host start knows no widget window ${JSON.stringify(slug)}`)
      return change(current)
    })
  }
  async function setName(slug: string, value: string | null): Promise<WidgetTitles> {
    const name = value === null ? undefined : parseName(value, (message) => { throw new WindowError('bad-request', message) })
    await changeKnownWindow(slug, (current) => name === undefined ? resetNameRecord(current) : nameRecord(current, name))
    return titles(slug)
  }
  async function setLook(slug: string, value: unknown): Promise<WidgetLook> {
    const reset = typeof value === 'object' && value !== null && 'reset' in value && Object.keys(value).length === 1 && value.reset === true
    const change = reset ? undefined : parseLookChange(value, (message) => { throw new WindowError('bad-request', message) })
    await changeKnownWindow(slug, (current) => change === undefined ? resetLookRecord(current) : lookRecord(current, change, WINDOW_CHOICES))
    return windowOf(slug).look
  }

  const isolation = createIsolation(ctx, {
    hold(slugs, row, reason, fiber) {
      const disposers = slugs.filter((slug) => !widgets.has(slug)).map((slug) => add({
        slug, subscriptions: [], title: slug, about: null, program: '', catalog: DEFAULT_CATALOG, window: WINDOW_DEFAULTS, initialState: null, timeoutMs: undefined, actions: new Map(), row, agent: isAgentRow(row),
      }, undefined, () => fiber !== undefined && isBuiltInRow(ctx, fiber), reason))
      return async () => { for (const dispose of disposers) await dispose() }
    },
    dataHeld: held,
    dataRead: Promise.allSettled([ready]),
    failed: (row) => { rowFailed(row) },
    refused(rows) {
      for (const { row, slugs } of rows) {
        for (const slug of slugs) {
          if (widgets.has(slug) || off.has(slug)) continue
          off.set(slug, { title: slug, message: `safe mode: the agent row ${rowId(row)} is off for this Host start; only built-in widgets run`, agent: true })
          addWindowRoute(slug)
        }
      }
      ctx.logger.warn(`widgets: safe mode skipped ${String(rows.length)} agent rows; only built-in rows run: ${rows.map(({ row }) => rowId(row)).join(', ')}`)
    },
  })

  const noted = (slug: string): boolean => windowed(slug) && (widgets.has(slug) || off.has(slug))
  const notes = createNotes(NOTE_KINDS.how, async () => (await ready).table('notes'), noted)
  const wishes = createNotes(NOTE_KINDS.when, async () => (await ready).table('memories'), noted, {
    reason: (slug) => domain === undefined ? undefined : asideOf(domain.table('aside'), 'memories', slug)?.reason,
    release: async (slug) => { await releaseAside((await ready).table('aside'), 'memories', slug, Date.now()) },
  })
  const memories = createMemories(wishes, (slug) => ({ slug, title: titles(slug).title, about: liveEntry(slug).registration.about }))

  const runtime: Runtime = {
    add: (registration, bundle, builtIn) => add(registration, bundle, builtIn),
    track: (row, root, slug) => { isolation.track(row, root, slug) },
    list,
    describe,
    actionKind: (slug, action) => widgets.get(slug)?.registration.actions.get(action)?.kind,
    get: (slug) => {
      liveEntry(slug)
      const state = stateOf(slug)
      return state === undefined ? { rev: 0, data: widgets.get(slug)?.registration.initialState ?? null } : { rev: state.rev, data: state.data }
    },
    call: (slug, action, args, options) => admit(() => call(slug, action, args, options)),
    ignoredArgs: (slug, action, args) => ignoredFields(widgets.get(slug)?.registration.actions.get(action)?.args, args),
    update: (slug, fn, by) => admit(() => update(slug, fn, by)),
    attention: (slug, fiber) => admit(() => attention.request(slug, fiber)),
    setProgram: (slug, text, by) => admit(() => setProgram(slug, text, by)),
    programRecord,
    stateRecord,
    asHost: (fn) => slot.exit(() => outsideRow(() => {
      testHostStall()
      return fn()
    })),
    builtInRow: (row) => [...widgets.values()].some((entry) => entry.registration.row === row && entry.registration.builtIn === true),
    restoreProgram: (slug, record, by) => admit(() => restoreProgram(slug, record, by)),
    adoptSeed: (slug, seed) => admit(() => adoptSeed(slug, seed)),
    heldReason: async (slug) => { await ready; return held(slug) },
    releaseHeld: (slug) => admit(() => releaseHeld(slug)),
    clearOff: (slug) => { if (off.get(slug)?.agent === true) off.delete(slug) },
    commit,
    committed: (slug) => commits.get(slug),
    builtInSlug: async (slug) => (await builtInSlugs(ctx)).has(slug),
    holdLift: (slug) => { installing.add(slug); isolation.holdLift(slug) },
    settleLift: (slug, ok) => { installing.delete(slug); isolation.settleLift(slug, ok) },
    rowsOf,
    windowData: windowOf,
    windowChip: chipOf,
    windowKnown: (slug) => windowRoutes.has(slug),
    setWindow: (slug, change, author) => admit(async () => setWindow(slug, parseWindowChange(change), author)),
    setLook: (slug, change) => admit(() => setLook(slug, change)),
    titles,
    setName: (slug, name) => admit(() => setName(slug, name)),
    startMinimised: (slug) => admit(() => startMinimised(slug)),
    forgetWindow: (slug) => admit(() => forgetWindow(slug)),
    notes: (slug) => admit(() => notes.notes(slug)),
    changeNotes: (slug, change, by) => admit(async () => (await notes.changeNotes(slug, change, by)).note),
    forgetNotes: (slug, kind) => admit(() => (kind === 'when' ? wishes : notes).forgetNotes(slug)),
    memories: (slug) => admit(() => memories.memories(slug)),
    memoryList: (slug) => admit(() => memories.memoryList(slug)),
    changeMemories: (slug, change, by) => admit(() => memories.changeMemories(slug, change, by)),
    changes, cursor, listen,
    listening: () => listeners.size,
  }
  new WidgetsService(ctx, runtime, slotHelpers)
  new WidgetRecordsService(ctx, runtime)
  new WidgetRowsService(ctx, { list, rowsOf, safeMode, held: (row) => isolation.held(row) })
}
export * from './storage-migrate.ts'
export * from './look.ts'
export * from './widget-name.ts'
export * from './notes.ts'
export * from './memories.ts'
export * from './window-error.ts'
export * from './widget-rows.ts'
