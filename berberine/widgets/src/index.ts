/**
 * The widget runtime (`widget_mvp.runtime`). It provides the service `widgets`: the registry, the
 * storage domain `widgets`, the action contract, the change feed, and the `/api/widgets` routes.
 * @module @berberine/widgets
 */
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
import { agentRow, callerRoot, createIsolation, expiredFiber, hostCrashing, isAgentRow, outsideRow, rowId, runAs, runningRow, widgetRow } from './isolation.ts'
import { runtimeEnding } from './host-stop.ts'
import { argsJsonSchema, ignoredFields } from './action-args.ts'
import type { WidgetDescription } from './description.ts'
import { readOutput, type ResultWarning, type WidgetOutput } from './returns.ts'
import { readJson, writeJsonSync } from './records.ts'
import { definitionLook, LOOK_RECORD_FIELDS, lookRecord, parseLookChange, resetLookRecord, type LookFields, type WidgetIcon, type WidgetLook } from './look.ts'
import { chipOfState, windowDataOf } from './window-data.ts'
import { ATTENTION_RECORD_FIELDS, createAttention, dockChange, type AttentionFields, type AttentionRun, type AttentionRuntime, type AttentionScope } from './attention.ts'
import { WindowError } from './window-error.ts'
import { createNotes, notesSchema, type NoteChange, type NotesRuntime, type WidgetNote } from './notes.ts'
import { currentRecord, LEGACY_WINDOW_FIELDS, legacyWrites, storedRecord } from './window-legacy.ts'
import { checkCycles, subscribe } from './subscriptions.ts'
import { WidgetRowsService } from './widget-rows.ts'
import { checkSubscriptions, contractGaps, contractLine, type Subscription, createSlot, loadCatalog, slotCatalogFile, type Slot as SlotHelpers } from './composable/index.ts'
const startupMark = (name: string, fields: Readonly<Record<string, string | number | boolean>> = {}): void => { if (process.connected) process.send?.({ type: 'berberine-startup', mark: { ...fields, name, at: Date.now() } }, () => {}) } // startup_telemetry.timeline.host
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The widget runtime of `@berberine/widgets`. */
    widgets: WidgetsService
    /** The install records of the widget runtime (`widget_fv.install`). Only the installer uses them. */
    widgetRecords: WidgetRecordsService
    /** The slot helpers of the widget runtime (composable slot), mixed in from {@link WidgetsService.slot}. */
    slot: SlotHelpers
  }
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/
const ACTION = /^[A-Za-z][A-Za-z0-9_]{0,62}$/
const DEFAULT_TIMEOUT_MS = 5_000
const CHANGE_LOG_SIZE = 1_000
const DEFAULT_REQUEST_TTL_MS = 10 * 60_000
/**
 * A test hook of `tools/widgets-watchdog.mjs` (the case `as-host`, host_work_counts_against_main_slot): the first
 * `widgetRecords.asHost` of a Host start holds the event loop for this many milliseconds of host work before its function.
 */
const TEST_AS_HOST_STALL_ENV = 'BERBERINE_TEST_AS_HOST_STALL_MS'

/**
 * The Host environment key of safe mode (`widget_phase2.isolation.supervisor`). Electron main sets it
 * to `1` for a Host start after 2 crashes in 60 s.
 */
export const SAFE_MODE_ENV = 'BERBERINE_SAFE_MODE'

/**
 * The widget bundles that ship in this repository, by their package folder in the repository folder `berberine/`.
 * In safe mode, only a row whose module file is in one of these folders can register a widget. Each other widget
 * is off for that Host start. The check uses the real path of the module that the Loader loaded, not the module
 * name: an installed bundle can take the package name of a built-in bundle.
 */
export const BUILT_IN_WIDGET_FOLDERS: readonly string[] = ['widget-sample', 'widget-main']

/** The component set of a widget definition with no `catalog` (`main_widget.catalog`). The default shell page renders it. */
export const DEFAULT_CATALOG = 'shadcn-widgets@1'

/**
 * The slug of the main widget of `@berberine/widget-main` (`main_widget.widget`). The panel is its only window, so the
 * events route does not list it, and Electron main opens no widget window for it.
 */
export const MAIN_SLUG = 'main'

/** This file is `berberine/widgets/lib/index.js` (or `src/index.ts`), so `../..` is the repository folder `berberine/`. */
const BUILT_IN_ROOTS = BUILT_IN_WIDGET_FOLDERS.map((folder) => join(realpathSync(fileURLToPath(new URL('../..', import.meta.url))), folder) + sep)

/** The part of a Loader entry that {@link builtInSlugs} reads. */
interface LoaderEntryView {
  readonly options: { readonly name?: unknown, readonly id?: unknown }
  /** True when the entry or a group that owns it is off. */
  readonly disabled?: boolean
  readonly moduleNamespace?: unknown
  readonly parent?: { readonly tree?: { readonly ctx?: { readonly baseUrl?: string }, import?(name: string): Promise<unknown> } }
}

/** The part of the Loader service that {@link isBuiltInRow} and {@link builtInSlugs} read. */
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

/** @returns whether `url` is a file in a folder of {@link BUILT_IN_WIDGET_FOLDERS}, after links resolve. */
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

/**
 * Find the modules of the Loader cache whose plugin is the plugin of `fiber`, as the hmr plugin finds loaded
 * modules (`EntryNamespaces.getModuleUrls`).
 * @returns true when `fiber` is a Loader row and each module that gives its plugin is a built-in file.
 */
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
      // Node also caches modules that are not evaluated yet. Their namespace is not available.
      continue
    }
    if (plugin === undefined || plugin === null || ctx.registry.resolve(plugin as Plugin) !== callback) continue
    if (!isBuiltInFile(url)) return false
    found = true
  }
  return found
}
/**
 * widget_fv.install (`widget.builtin_slugs`): the slugs of the built-in widget rows, also of a row that is off.
 * A row is built in when its module file is in a folder of {@link BUILT_IN_WIDGET_FOLDERS}, as safe mode checks it.
 * The Loader config gives the module of each row, also of a row that is off. The module of a built-in bundle names its
 * slugs in the export `widgetSlugs`.
 */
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
      // A module that does not resolve can not be a built-in bundle.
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
/**
 * main_widget.widgets: the page of main gets at most one `data` frame for the changes of other widgets in this time.
 * Each frame runs the query `widgets` of main, so a widget that writes often does not make main query as often.
 */
const MAIN_FRAME_MS = 250
const encoder = new TextEncoder()

/** The error codes of `widget_mvp.runtime.contract`, each with its HTTP status. */
export const WIDGET_ERROR_STATUS = {
  'unknown-widget': 404,
  'unknown-action': 404,
  'invalid-args': 422,
  'handler-error': 500,
  'timeout': 504,
  // widget_fv.action: the timeout fired after a write of the call landed. The error has the new rev.
  'timeout-after-write': 504,
  'busy': 503,
  'idempotency-conflict': 409,
  'conflict': 409,
  'bad-request': 400,
  'safe-mode': 503,
  // widget_phase2.isolation.blame: the widget crashed the host and is quarantined.
  'widget-failed': 503,
} as const

/** One error code of the action contract. */
export type WidgetErrorCode = keyof typeof WIDGET_ERROR_STATUS

/** A failure of the widget runtime. Routes map `status` to the HTTP status. */
export class WidgetError extends Error {
  readonly code: WidgetErrorCode
  readonly status: number
  /** True when the failed call had already written the state. */
  wrote = false
  /** The state revision after the call, for `timeout-after-write`. */
  rev: number | undefined

  constructor(code: WidgetErrorCode, message: string, rev?: number) {
    super(message)
    this.name = 'WidgetError'
    this.code = code
    this.status = WIDGET_ERROR_STATUS[code]
    this.rev = rev
  }
}

/** What a handler gets as `w`. */
export interface WidgetScope<S> extends AttentionScope {
  /** The current state, read from memory. */
  readonly state: S
  /** Write the state with a synchronous transform. Refused after the call timed out. */
  update(fn: (state: S) => S): Promise<S>
  /** Aborted at the timeout of the call. */
  readonly signal: AbortSignal
}

/** One action of a widget. `args` is checked before the queue. */
export interface WidgetAction<S, A = unknown> {
  name: string
  /** What the action does, in one line of 1 to 300 characters (`contract.description`). The install gates require it. */
  description?: string
  kind: 'query' | 'mutation'
  /** A shared query accepts {} and publishes its result to subscribing widgets. */
  shared?: boolean
  args?: z.ZodType<A>
  timeoutMs?: number
  handler(args: A, w: WidgetScope<S>): unknown
}

/** The layer of a widget window (`window_manager.terms`): `top` shows above each app window on each Space. */
export type WindowLayer = 'top' | 'normal'

/**
 * The fields of the window data that an operator choice sets (`window_manager.data`), in the order of `chosen`. Only the
 * operator sets `icon` and `color`, the look, in the Settings tab of main (`dock.look.record`).
 */
export const WINDOW_CHOICES = ['layer', 'locked', 'x', 'y', 'width', 'height', 'minimised', 'icon', 'color'] as const

/** One field of the window data that an operator choice sets. */
export type WindowChoice = typeof WINDOW_CHOICES[number]

/**
 * The smallest width and height of a widget window, in screen points (`window_manager.provisional`). A definition or a
 * route value below it is refused, and the refusal names both limits.
 */
export const WINDOW_SIZE_MIN = 80
/** The largest width and height of a widget window, in screen points (`window_manager.provisional`). */
export const WINDOW_SIZE_MAX = 4096

/**
 * The agent defaults of a widget window (`window_manager.defaults`). Only a new widget gets them: a slug with no window
 * record. A reinstall, a reload, or a Turn on of a slug with a record changes nothing in the record.
 */
export interface WidgetWindowDefaults {
  /** The layer. Default `top`. */
  layer?: WindowLayer
  /** The width in screen points, a whole number from {@link WINDOW_SIZE_MIN} to {@link WINDOW_SIZE_MAX}. Default 320. */
  width?: number
  /** The height in screen points, with the limits of `width`. Default 300. */
  height?: number
  /** True: the operator can resize the window at its edges. Nobody changes it after the first record. Default false. */
  resizable?: boolean
  /**
   * The name of one key of the state, a non-empty string (`window_manager.provisional`). The item of the minimised window
   * in the dock shows the live value of this key on hover. Without it, the item shows only the title. It is not window data:
   * the frames read it from the live definition, so a reinstall changes it.
   */
  chip?: string
  /** The icon (`dock.look.definition`). The frames read it from the live definition. Default: the glyph of `dock.look.default`. */
  icon?: WidgetIcon
  /** The colour, a hex colour `#RRGGBB` (`dock.look.definition`). Default: a colour from a hash of the slug. */
  color?: string
}

/** The agent defaults of the window data, each with its value: the definition fields except `chip` and the look. */
export type WindowAgentDefaults = Readonly<Required<Omit<WidgetWindowDefaults, 'chip' | 'icon' | 'color'>>>

/** The window data of a slug whose definition gives no agent default (`window_manager.data`). */
export const WINDOW_DEFAULTS: WindowAgentDefaults = { layer: 'top', width: 320, height: 300, resizable: false }

/** The chip value of a widget window in the frames of the events route (`dock.terms`): the dock item shows it. */
export interface WindowChip {
  title: string
  /** The value of the state key that `window.chip` names, as text. Missing without `window.chip`, or for no value. */
  value?: string
}

/**
 * The whole window data of one slug (`window_manager.data`), as the frames `hello`, `added`, and `window` of the events
 * route carry it. `x` and `y` are missing when the window has no stored position: it then sits at the default position.
 */
export interface WindowData extends AttentionFields {
  layer: WindowLayer
  locked: boolean
  x?: number
  y?: number
  width: number
  height: number
  resizable: boolean
  /** True while the window is off the screen and its item is in the dock (`window_manager.one_state`). */
  minimised: boolean
  /** The time of the last write of `minimised` true (`dock.window.items`). The oldest item is at the top of the dock. */
  minimisedAt?: number
  /** The fields with an operator choice. */
  chosen: WindowChoice[]
  /** The look (`dock.look.record`): the operator choice, else the value of the live definition, else the default look. */
  look: WidgetLook
}

/**
 * One change of the window data by the operator or an agent ({@link WindowCaller}). `x` and `y` come together, and
 * `width` and `height` come together. `minimised` true puts the window in the dock, and false opens it
 * (`window_manager.one_state`). `reset` deletes the position and its choice.
 */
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

/**
 * Who makes a change of the window data. A value of the `operator`, on the bar or in the panel, is an operator choice.
 * A value of an `agent`, through `window_set` (`window_manager.tools`), is not one, and it ends the operator choice of
 * its field (`window_manager.agent_choices`). An agent can not move a locked window or reset the position.
 */
export type WindowCaller = 'operator' | 'agent'

/** A widget definition for `ctx.widgets.register`. */
export interface WidgetDef<S, T extends readonly unknown[] = readonly unknown[]> {
  slug: string
  title: string
  /** What the widget is for, in one line of 1 to 300 characters (`contract.about`). The install gates require it. */
  about?: string
  /**
   * The seed OpenUI Lang text. A stored program wins over it until the seed changes: the seed hash in the program record
   * then differs (`widget_fv.install` for an agent row, `main_widget.seed` for a built-in row).
   */
  program: string
  /**
   * The id of the component set that the program uses (`main_widget.catalog`). Defaults to {@link DEFAULT_CATALOG}.
   * A page refuses a program of another set.
   */
  catalog?: string
  /** The agent defaults of the widget window (`window_manager.defaults`). Only a new widget gets them. */
  window?: WidgetWindowDefaults
  initialState: S
  /** The timeout of each action without its own `timeoutMs`. */
  timeoutMs?: number
  /** Deliver a shared query result as { value } to a local mutation. */
  subscriptions?: readonly Subscription[]
  actions: { readonly [K in keyof T]: WidgetAction<S, T[K]> }
}

export type { WidgetActionDescription, WidgetDescription } from './description.ts'

/** One item of `list()`. */
export interface WidgetSummary {
  slug: string
  title: string
  rev: number
  programRev: number
  /** Present only when the widget is off. A widget that is off has no routes and no window. */
  off?: { reason: 'safe-mode', message: string }
  /** Set when the widget is quarantined: the reason (`widget_phase2.isolation.blame`). It keeps its routes and window. */
  failed?: string
}

/** The answer of `call()`. */
export interface CallOutcome {
  result: unknown
  rev: number
  replayed?: true
  /**
   * widget_fv.action: the call wrote, and its host stopped before its answer was stored.
   * The retry does not run again, and `result` is null because the answer is not known.
   */
  resultLost?: true
  /** contract.returns: the result does not match the return type of the handler. The call and its write stay. */
  warning?: ResultWarning
}

/** Options of `call()`. */
export interface CallOptions {
  /** Who calls, for example `page` (a call through the page of the widget, usually the person) or an agent name. */
  caller: string
  /** With a request id, a retried mutation runs once (also after a host restart). */
  requestId?: string
}

/** One entry of the change feed. */
export interface WidgetChange {
  seq: number
  at: number
  slug: string
  /** `call`: a mutation call ended (`turn_delivery.call_record`). A call that stored state logs it right after its `state` record. */
  kind: 'state' | 'program' | 'added' | 'removed' | 'call'
  by: string
  action?: string
  rev?: number
  /** For `call`: `ok`, or the error code of the call. It is the outcome that the caller of the call gets. */
  outcome?: 'ok' | WidgetErrorCode
}

/**
 * widget_fv.action: the request record of a mutation that wrote. It lands in the same write as
 * the state, so a crash can not separate them. The storage domain has no write that spans two tables.
 */
const writeMarkSchema = z.object({ hash: z.string(), at: z.number(), rev: z.number() }).strict()
const stateSchema = z.object({
  rev: z.number().int().nonnegative(),
  data: z.unknown(),
  /** The write marks of this slug by request key. A mark older than `requestTtlMs` is void. */
  requests: z.record(z.string(), writeMarkSchema).optional(),
}).strict()
/**
 * widget_fv.install: `seed` is the hash of the seed program that the record applies. It lands in the same write as the
 * text, so a crash can not separate them. A record of an older format has no `seed`.
 */
const programSchema = z.object({
  rev: z.number().int().nonnegative(),
  text: z.string(),
  updatedAt: z.number(),
  seed: z.string().optional(),
}).strict()
/**
 * main_widget.window_state and window_manager.data: the window data of the widget window of a slug. The operator
 * and an agent (`window_set`) change it. A slug with no record has its window on screen. The Remove of the
 * operator deletes the record. An agent `widget_remove` keeps it, so a later install of the slug comes up as it was.
 * The other fields are optional, so a record of the format before `wm.store` still reads. A record with no `resizable`
 * has no agent defaults yet: the next live registration of the slug writes them (window_manager.defaults). The stored
 * sizes are only positive: the limits of {@link WINDOW_SIZE_MIN} and {@link WINDOW_SIZE_MAX} apply to new values, so a
 * change of the limits never makes the domain fail to open.
 */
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
  ...LOOK_RECORD_FIELDS, ...ATTENTION_RECORD_FIELDS,
}).strict()
/** The stored form also reads a record of an older app version (`window-legacy.ts`). The start writes it in the new form. */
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

/** The storage domain `widgets` (`widget_mvp.runtime.storage`). */
export const widgetsDomain = defineDomain({
  name: 'widgets',
  version: 1,
  tables: {
    state: domainTable(stateSchema),
    program: domainTable(programSchema),
    requests: domainTable(requestSchema),
    windows: domainTable(storedWindowSchema),
    notes: domainTable(notesSchema),
  },
})

type WidgetsDomain = Domain<typeof widgetsDomain>
/** The stored program record of a slug (`widget_fv.install`). */
export type ProgramRecord = z.infer<typeof programSchema>
type StoredRequest = z.infer<typeof requestSchema>
type WriteMark = z.infer<typeof writeMarkSchema>
export type WindowRecord = z.infer<typeof windowSchema>
/** A stored window record, also of an older app version (`window-legacy.ts`). */
export type StoredWindowRecord = z.infer<typeof storedWindowSchema>

/** A checked definition, as the runtime keeps it. */
interface Registration {
  subscriptions: Subscription[]
  slug: string
  title: string
  about: string | null
  program: string
  catalog: string
  /**
   * The agent defaults of the window, with {@link WINDOW_DEFAULTS} for each field that the definition does not give, and
   * the state key of the chip when the definition names one.
   */
  window: WindowAgentDefaults & { readonly chip?: string } & LookFields
  initialState: unknown
  timeoutMs: number | undefined
  actions: Map<string, WidgetAction<unknown>>
  /** contract.returns: the output types of the bundle, and the check of a result against them. */
  output?: WidgetOutput | undefined
  /** The widget row that registered it; its code runs in the blame store of that row. */
  row?: string
  /** True when the row is the row of an agent bundle, `berberine-agent-<slug>` or its second name (widget_fv.replace). */
  agent?: boolean
  /**
   * widget_fv.replace: true when an install can replace the row: an agent row, or an agent bundle of the older row id
   * `berberine-widget-<slug>` that is not built in. Set by `add`.
   */
  replaceable?: boolean
  /** main_widget.seed: true when the code of the row is a built-in bundle, as safe mode checks it. Set by `add`. */
  builtIn?: boolean
}

/** The hash of a seed program, as the program record keeps it. */
export const seedHash = (text: string): string => createHash('sha256').update(text).digest('hex')

/** widget_fv.replace: the Loader rows that registered a slug. */
export interface RegisteredRows {
  /** The row of the live entry. */
  live?: string
  /** The row of the failed entry of a quarantined row. */
  failed?: string
  /** The row of the registration that waits for the entry to end. */
  standby?: string
  /** The committed name, when its row failed in this Host start and another version took the slug (the fallback). */
  fallback?: string
}

/** The internal side of the service, made by `apply`. */
interface Runtime extends AttentionRuntime, NotesRuntime {
  /**
   * @param bundle - the module name of the Loader row that registers, when the caller has one.
   * @param builtIn - whether the code of that row is a built-in bundle. Safe mode calls it.
   */
  add(registration: Registration, bundle: string | undefined, builtIn: () => boolean): () => Promise<void>
  track(row: string, root: string | undefined, slug: string): void
  list(): WidgetSummary[]
  describe(slug: string): WidgetDescription
  get(slug: string): { rev: number, data: unknown }
  call(slug: string, action: string, args: unknown, options: CallOptions): Promise<CallOutcome>
  ignoredArgs(slug: string, action: string, args: unknown): string[]
  update(slug: string, fn: (state: unknown) => unknown, by: string): Promise<unknown>
  setProgram(slug: string, text: string, by: string): Promise<{ rev: number }>
  programRecord(slug: string): Promise<ProgramRecord | undefined>
  stateRecord(slug: string): Promise<{ rev: number, data: unknown } | undefined>
  asHost<T>(fn: () => T): T
  /** as_host_guard_bypass: whether `row` registered a built-in widget that is live in this Host start. */
  builtInRow(row: string): boolean
  restoreProgram(slug: string, record: ProgramRecord | undefined, by: string): Promise<void>
  adoptSeed(slug: string, seed: string): Promise<void>
  clearOff(slug: string): void
  builtInSlug(slug: string): Promise<boolean>
  holdLift(slug: string): void
  settleLift(slug: string, ok: boolean): void
  rowsOf(slug: string): RegisteredRows
  windowData(slug: string): WindowData
  windowChip(slug: string): WindowChip
  windowKnown(slug: string): boolean
  setWindow(slug: string, change: unknown, by: WindowCaller): Promise<WindowData>
  setLook(slug: string, change: unknown): Promise<WidgetLook>
  forgetWindow(slug: string): Promise<void>
  commit(slug: string, name: string | undefined): void
  committed(slug: string): string | undefined
  changes(since: string | undefined): { cursor: string, changes: WidgetChange[], reset?: true }
  cursor(): string
  listen(fn: (change: WidgetChange) => unknown): () => void
  listening(): number
}

/** True for a width or a height of a widget window: a whole number from {@link WINDOW_SIZE_MIN} to {@link WINDOW_SIZE_MAX}. */
const isWindowSize = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= WINDOW_SIZE_MIN && value <= WINDOW_SIZE_MAX

/**
 * Check the field `window` of a definition (`window_manager.defaults`, `window.chip` of `window_manager.provisional`, and the look of `dock.look.definition`).
 * Throws `TypeError` on a bad value.
 */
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

/**
 * Parse one change of the window data at the boundary: the body of `POST /api/widget-windows/<slug>`
 * (`window_manager.route`), or a change of the service method `setWindow`. It refuses `shown`, `chipX`, and `chipY` as
 * unknown fields (`window_manager.one_state.shown`, `dock.window.chip`).
 * @throws {WindowError} `bad-request` for a body with an unknown field, a bad value, a lone `x` or `width`, or nothing.
 */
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

/** Check a definition and build its action map. Throws `TypeError` on a programming error. */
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
  return { subscriptions, slug: def.slug, title: def.title, about: contractLine(def.about), program: def.program, catalog: def.catalog ?? DEFAULT_CATALOG, window, initialState: def.initialState, timeoutMs: def.timeoutMs, actions }
}

const hashOf = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

/**
 * as_host_guard_bypass: the runtime of each service, by the service object. Only this module reads it. A method runs
 * with `this` set to a proxy of Cordis for the caller context, so {@link runtimeOf} reads the service object behind it.
 */
const runtimes = new WeakMap<object, Runtime>()
/** The symbol under which a Cordis proxy of a service gives the service object (`symbols.original` of Cordis). */
const ORIGINAL = Symbol.for('cordis.original')
function runtimeOf(service: object): Runtime {
  const runtime = runtimes.get((service as Record<symbol, object | undefined>)[ORIGINAL] ?? service)
  if (runtime === undefined) throw new Error('widgets: the service has no runtime')
  return runtime
}

/**
 * The service `widgets`. Each method reads `this.ctx` as the caller context, so a registration
 * belongs to the fiber that made it.
 */
export class WidgetsService extends Service {
  /**
   * composable slot (`ctx.slot`): the slot helpers that each widget of this runtime shares. They are pure: none of them
   * sets state. A read-only property, so widget code can not swap the helpers of the other widgets.
   */
  declare readonly slot: SlotHelpers

  constructor(ctx: Context, runtime: Runtime, slot: SlotHelpers) {
    super(ctx, 'widgets')
    runtimes.set(this, runtime)
    Object.defineProperty(this, 'slot', { value: slot, enumerable: true })
    ctx.mixin('widgets', ['slot'])
  }

  // A private field (#) does not work: the caller context reads the service through a proxy. The runtime is in the
  // module map `runtimes`, not in a property or a getter, so widget code can not reach it (as_host_guard_bypass).

  /**
   * Register one widget. The caller fiber owns the registration: it ends when the fiber ends.
   * Stored state and program stay in storage.
   * @param def - the widget definition.
   * @returns the disposer that ends the registration.
   * @throws {WidgetError} `conflict` when the slug has a live registration.
   * @throws {WidgetError} `safe-mode` in safe mode, when the module of the row is not in {@link BUILT_IN_WIDGET_FOLDERS}.
   * @throws {TypeError} when the definition is malformed.
   */
  register<S, const T extends readonly unknown[]>(def: WidgetDef<S, T>): () => Promise<void> {
    const registration = buildRegistration(def)
    const runtime = runtimeOf(this)
    // widget_phase2.isolation.blame: the Loader row is the blame key, and the caller package holds its files.
    const row = widgetRow(this.ctx.fiber)
    if (row !== undefined) {
      registration.row = row
      registration.agent = agentRow(this.ctx.fiber)
      const root = callerRoot()
      registration.output = readOutput(root, ({ action, field, message }) => { this.ctx.logger.warn(`widgets: ${registration.slug}.${action}: ${field} does not match the return type of the handler: ${message}`) })
      runtime.track(row, root, registration.slug)
    }
    // The Loader adds `entry` to the fiber of each row. A caller without a row is not built in.
    const fiber = this.ctx.fiber
    const bundle = (fiber as { entry?: { options: { name?: unknown } } }).entry?.options.name
    const builtIn = (): boolean => isBuiltInRow(this.ctx, fiber)
    return this.ctx.effect(() => runtime.add(registration, typeof bundle === 'string' ? bundle : undefined, builtIn), `widgets: ${registration.slug}`)
  }

  /** @returns `{ slug, title, rev, programRev }` for each live widget. */
  list(): WidgetSummary[] {
    return runtimeOf(this).list()
  }

  /**
   * @param slug - a live widget.
   * @returns the summary of the widget and its actions, with the JSON Schema of each `args`.
   * @throws {WidgetError} `unknown-widget`.
   */
  describe(slug: string): WidgetDescription {
    return runtimeOf(this).describe(slug)
  }

  /**
   * @param slug - a live widget.
   * @returns the state and its revision.
   * @throws {WidgetError} `unknown-widget`.
   */
  get(slug: string): { rev: number, data: unknown } {
    return runtimeOf(this).get(slug)
  }

  /**
   * Run one action through the action contract.
   * @throws {WidgetError} with a code of {@link WIDGET_ERROR_STATUS}.
   */
  call(slug: string, action: string, args: unknown, options: CallOptions): Promise<CallOutcome> {
    const late = lateWrite(this.ctx.fiber, slug)
    if (late !== undefined) return Promise.reject(late)
    return runtimeOf(this).call(slug, action, args, options)
  }

  /**
   * Write the state from a timer or a plugin, in the mutation queue of the slug.
   * @returns the new state.
   * @throws {WidgetError} `unknown-widget` or `busy`.
   */
  update<S>(slug: string, fn: (state: S) => S, options: { by?: string } = {}): Promise<S> {
    const late = lateWrite(this.ctx.fiber, slug)
    if (late !== undefined) return Promise.reject(late)
    const by = options.by ?? `plugin:${this.ctx.fiber.name}`
    return runtimeOf(this).update(slug, fn as (state: unknown) => unknown, by) as Promise<S>
  }

  /** dock.attention: ask for the eye of the operator from outside a call, for example from a timer (`attention.ts`). */
  attention(slug: string): Promise<void> {
    return runtimeOf(this).attention(slug, this.ctx.fiber)
  }

  /**
   * Store new program text and send `program` to the streams of the slug.
   * @throws {WidgetError} `unknown-widget` or `bad-request`.
   */
  setProgram(slug: string, text: string, options: { by?: string } = {}): Promise<{ rev: number }> {
    const late = lateWrite(this.ctx.fiber, slug)
    if (late !== undefined) return Promise.reject(late)
    return runtimeOf(this).setProgram(slug, text, options.by ?? `plugin:${this.ctx.fiber.name}`)
  }

  /**
   * The change feed after a cursor of {@link cursor}. A cursor of another process gives `reset: true`.
   */
  changes(since: string | undefined): { cursor: string, changes: WidgetChange[], reset?: true } {
    return runtimeOf(this).changes(since)
  }

  /** @returns a change-feed cursor for now. */
  cursor(): string {
    return runtimeOf(this).cursor()
  }

  /**
   * Call `fn` with each new change of the feed, in the write that makes it (`turn_delivery.call_record`). `fn` must only
   * note the change: it runs inside the write. An error of `fn`, also the rejection of an async `fn`, is logged and
   * does not fail the write. The caller fiber owns the listener, as {@link register} owns a registration: the listener
   * leaves when the fiber ends.
   * @returns the disposer that removes `fn`. A second run of it does nothing.
   */
  listen(fn: (change: WidgetChange) => unknown): () => void {
    const runtime = runtimeOf(this)
    const dispose = this.ctx.effect(() => runtime.listen(fn), 'widgets: listen')
    return () => { void dispose() }
  }

  /** @returns the count of functions that {@link listen} added and that are not removed. */
  listening(): number {
    return runtimeOf(this).listening()
  }
}

/**
 * The service `widgetRecords` (`widget_fv.install`): the install records of the widget runtime. The installer of
 * `@berberine/mcp` uses it. Widget code can not: each method throws when it runs in the store of a widget row.
 * Only {@link WidgetRecordsService.asHost} takes a call from widget code, and only from the code of a built-in row.
 */
export class WidgetRecordsService extends Service {
  constructor(ctx: Context, runtime: Runtime) {
    super(ctx, 'widgetRecords')
    runtimes.set(this, runtime)
  }

  // A private field (#) does not work: the caller context reads the service through a proxy. The runtime is in the
  // module map `runtimes`, not in a property or a getter, so widget code can not reach it (as_host_guard_bypass).

  /**
   * The stored program record of `slug`, also when the slug is not live. For a live slug, it waits
   * for the seed write of its registration.
   * @returns undefined when storage has no program for the slug.
   */
  programRecord(slug: string): Promise<ProgramRecord | undefined> {
    return guard(() => runtimeOf(this).programRecord(slug))
  }

  /**
   * main_widget.widgets: the stored state record of `slug` and its rev, also when the slug is not live.
   * For a live slug, it waits for the seed write of its registration.
   * @returns undefined when storage has no state for the slug.
   */
  stateRecord(slug: string): Promise<{ rev: number, data: unknown } | undefined> {
    return guard(() => runtimeOf(this).stateRecord(slug))
  }

  /**
   * main_widget.widgets: run `fn` as host code. `fn` and the work that it starts run outside the store of a widget row
   * and outside the queue slot of a call, so they can use the install records, and a crash in them is not blamed on the
   * widget. A built-in widget, such as `main`, calls it for host work: the plugin manager and the installer.
   * as_host_guard_bypass: the check reads the widget row whose code runs now (the blame store), not the fiber of the
   * context that reached this service. Thus widget code can not pass it through the context of a built-in row.
   * @throws {Error} when the caller is widget code of a row that is not built in.
   */
  asHost<T>(fn: () => T): T {
    const runtime = runtimeOf(this)
    const row = runningRow()
    if (row !== undefined && !runtime.builtInRow(row)) throw new Error(`widgets: the widget row ${row} is not built in, so it can not run host code`)
    return runtime.asHost(fn)
  }

  /** Put back the program record that `programRecord` gave before an install, or delete it when that gave undefined. */
  restoreProgram(slug: string, record: ProgramRecord | undefined, options: { by?: string } = {}): Promise<void> {
    return guard(() => runtimeOf(this).restoreProgram(slug, record, options.by ?? `plugin:${this.ctx.fiber.name}`))
  }

  /** Set the seed hash of a program record of an older format, which has none. The text stays. */
  adoptSeed(slug: string, seed: string): Promise<void> {
    return guard(() => runtimeOf(this).adoptSeed(slug, seed))
  }

  /** Forget that safe mode turned the agent widget `slug` off in this Host start. Another off entry stays. */
  clearOff(slug: string): void {
    guard(() => { runtimeOf(this).clearOff(slug) })
  }

  /** Whether `slug` is the slug of a built-in widget (`widget.builtin_slugs`), also when its row is off. */
  builtInSlug(slug: string): Promise<boolean> {
    return guard(() => runtimeOf(this).builtInSlug(slug))
  }

  /** An install of `slug` starts: a load of other files of a quarantined row of the slug does not end the quarantine yet. */
  holdLift(slug: string): void {
    guard(() => { runtimeOf(this).holdLift(slug) })
  }

  /** The install of `slug` ends. With `ok`, a quarantined row of the slug that loaded other files leaves the quarantine. */
  settleLift(slug: string, ok: boolean): void {
    guard(() => { runtimeOf(this).settleLift(slug, ok) })
  }

  /** widget_fv.replace: the Loader rows that registered `slug`: of its live or failed entry, and of its standby. */
  rowsOf(slug: string): RegisteredRows {
    return guard(() => runtimeOf(this).rowsOf(slug))
  }

  /**
   * window_manager.panel: the whole window data of the widget window of `slug`, with `chosen`, as the frames of the
   * events route carry it. The main widget reads it for the window state, the layer, the lock, and the position of its
   * Widgets tab.
   */
  windowData(slug: string): WindowData {
    return guard(() => runtimeOf(this).windowData(slug))
  }

  /** main_widget.widgets.list: the text of the chip of `slug` (`window_manager.pill`), from memory, for its row in main. */
  windowChip(slug: string): WindowChip {
    return guard(() => runtimeOf(this).windowChip(slug))
  }

  /**
   * window_manager.tools: true when `slug` has the window route in this Host start: it has a window record, or it had an
   * entry or a refusal of safe mode. Such a slug with no live or failed entry gives `no-window`, as the route gives it,
   * for example when it is turned off or removed. Another slug is a slug that this Host start never knew.
   */
  windowKnown(slug: string): boolean {
    return guard(() => runtimeOf(this).windowKnown(slug))
  }

  /**
   * window_manager.panel: store one change of the operator, through the same parse and the same write as the route
   * `POST /api/widget-windows/<slug>` (window_manager.route). Each value is an operator choice, and `reset` deletes the
   * position and its choice. The controls of the main widget call it.
   *
   * window_manager.tools: with `by: 'agent'`, the change is one of `window_set`, on the same parse and write. Its values
   * are not operator choices, so `chosen` loses each field of the change. A position for a locked window refuses the
   * whole change, and an agent change can not hold `reset`.
   * @returns the whole window data after the write.
   * @throws {WindowError} the refusals of the route: `unknown-widget` for the main widget, `no-window` for a slug with no
   *   live or failed entry, `not-resizable`, and `bad-request`. An agent change also gives `window-locked`. A
   *   refused change writes nothing.
   */
  setWindow(slug: string, change: WindowChange, options: { by?: WindowCaller } = {}): Promise<WindowData> {
    return guard(() => runtimeOf(this).setWindow(slug, change, options.by ?? 'operator'))
  }

  /**
   * dock.look.panel: store a change of the look of `slug` by the operator (`icon`, `color`) as operator choices, or delete
   * both with `{ reset: true }`. The Settings tab of main calls it. An agent changes the look only in the definition.
   * @throws {WindowError} `unknown-widget` for main and a slug with no window in this Host start, `bad-request` for a bad change.
   */
  setLook(slug: string, change: Readonly<Record<string, unknown>>): Promise<WidgetLook> {
    return guard(() => runtimeOf(this).setLook(slug, change))
  }

  /**
   * main_widget.window_state and window_manager.defaults: forget the window data of `slug`: the minimised state, each
   * operator choice, and the agent defaults. A later install of it is a new widget: it starts on screen, with the agent
   * defaults of its definition. The Remove of the operator in the main widget calls it. An agent `widget_remove` does
   * not, as for a Turn off.
   */
  forgetWindow(slug: string): Promise<void> {
    return guard(() => runtimeOf(this).forgetWindow(slug))
  }

  /** agent_fixes.ignored: the paths of the fields of `args` that the args schema of the action drops, such as `items[0].naem`. Empty when that can not be known. */
  ignoredArgs(slug: string, action: string, args: unknown): string[] {
    return guard(() => runtimeOf(this).ignoredArgs(slug, action, args))
  }

  /** contract.notes: the notes of `slug`, the oldest first. An empty list for a slug with none. */
  notes(slug: string): Promise<WidgetNote[]> {
    return guard(() => runtimeOf(this).notes(slug))
  }

  /** contract.notes: change one note of `slug` for the agent `by` ({@link NotesRuntime.changeNotes}). */
  changeNotes(slug: string, change: NoteChange, by: string): Promise<WidgetNote> {
    return guard(() => runtimeOf(this).changeNotes(slug, change, by))
  }

  /** contract.notes: delete each note of `slug`. The Remove of the main widget calls it. An agent `widget_remove` does not. */
  forgetNotes(slug: string): Promise<void> {
    return guard(() => runtimeOf(this).forgetNotes(slug))
  }

  /**
   * widget_fv.replace: record the package name of the committed version of `slug`, or forget it with undefined. At a
   * Host start, the row of the committed name owns the slug, and a row of another agent name of the slug waits as its
   * standby. A standby of the committed name with no entry before it goes live at once.
   */
  commit(slug: string, name: string | undefined): void {
    guard(() => { runtimeOf(this).commit(slug, name) })
  }

  /** widget_fv.replace: the package name of the committed version of `slug`, or undefined. */
  committed(slug: string): string | undefined {
    return guard(() => runtimeOf(this).committed(slug))
  }
}

/** Run `fn` only outside widget code. Widget code that reaches {@link WidgetRecordsService} gets an error. */
function guard<T>(fn: () => T): T {
  const row = runningRow()
  if (row !== undefined) throw new Error(`widgets: the widget row ${row} can not use the install records`)
  return fn()
}

/** One open server-sent event stream. */
interface OpenStream {
  send(frame: Uint8Array): void
  close(): void
}

/** One live widget. */
interface Entry {
  readonly slug: string
  registration: Registration
  readonly streams: Set<OpenStream>
  /** The tail of the FIFO mutation queue. */
  tail: Promise<unknown>
  /** Resolves when the stored records of the slug exist. */
  seeded: Promise<void>
  routes: (() => Promise<void>)[]
  /** Set for a quarantined widget: the reason. It has no actions and no seed. */
  failure?: string
  /** widget_fv.replace: end the entry (its disposer). Its standby then takes its place. */
  end?: () => Promise<void>
}

/** State of one running call or write. */
interface Run extends AttentionRun {
  readonly signal: AbortSignal | undefined
  readonly by: string
  readonly action: string | undefined
  /** True for a query: it cannot write. */
  readonly query: boolean
  wrote: boolean
  /**
   * True after a write of the run passed the abort check at its storage slot (widget_fv.action).
   * For a mutation call, that write is its commit (commit_at_end.terms, the commit point).
   * From then on the timeout waits for the started writes and gives `timeout-after-write`.
   */
  committed: boolean
  /** The writes of the run that started. The queue slot frees only after each one settles. */
  readonly writes: Set<Promise<unknown>>
  /** The request key of an idempotent call. The commit of the run stores its mark in the state record. */
  readonly request?: { readonly key: string, readonly hash: string }
  /** True after the job left its queue slot. */
  settled: boolean
  /**
   * commit_at_end.rules: the draft of a mutation call. The first `w.state` read or `w.update` of the call makes it, as a
   * deep copy of the stored state. Each `w.update` changes it, sets `changed`, and stores nothing. The commit stores a
   * changed draft in one write.
   */
  draft?: { data: unknown, changed: boolean }
  /** commit_at_end.rules: true after the handler of a mutation call ended. A later `w.update` is refused. */
  ended: boolean
}

/** The async context of a job: the slug and the run that holds its queue slot. */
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

/** Open one server-sent event stream. `first` is the first frame, and the frames of `after` follow it. */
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

/**
 * safe_host.hmr: after a disposer of a row passed its time limit, the host refuses each later write of that row fiber.
 * Thus a disposer that runs late can not change state after the next install.
 * @returns the error for a write of `fiber`, or undefined when it can write.
 */
function lateWrite(fiber: Fiber, slug: string): WidgetError | undefined {
  if (!expiredFiber(fiber)) return undefined
  return new WidgetError('widget-failed', `${slug}: a disposer of the row of this code did not end in its time limit, so this code can not write`)
}

export const name = 'berberine-widgets'
export const inject = ['connection', 'storageDomain']

export interface Config {
  /** A `requests` record older than this is void. The checks set a short value. */
  requestTtlMs: number
}

export const Config: Schema<Config> = Schema.object({
  requestTtlMs: Schema.natural().default(DEFAULT_REQUEST_TTL_MS),
})

export function apply(ctx: Context, config: Config): void {
  const requestTtlMs = config.requestTtlMs
  let testStallMs = Math.max(0, Number(process.env[TEST_AS_HOST_STALL_ENV] ?? 0) || 0)
  /**
   * The test hook {@link TEST_AS_HOST_STALL_ENV}: host code that holds the event loop, in the first `asHost` of this
   * runtime only. One query of `main` makes many host calls, and one stall is enough. It does nothing when it is not set.
   */
  function testHostStall(): void {
    const stallMs = testStallMs
    testStallMs = 0
    for (const end = Date.now() + stallMs; Date.now() < end;) {
      // A busy loop: the watchdog sees no heartbeat for this time.
    }
  }
  const widgets = new Map<string, Entry>()
  const safeMode = process.env[SAFE_MODE_ENV] === '1'
  /** The widgets that safe mode refused in this Host start, by slug. `agent`: the row is an agent bundle. */
  const off = new Map<string, { title: string, message: string, agent: boolean }>()
  const events = new Set<OpenStream>()
  const slot = new AsyncLocalStorage<Slot>()
  const attention = createAttention({ current: () => slot.getStore(), liveEntry, lateWrite, changeWindow, fail: (code, message) => new WidgetError(code, message), warn: (message) => { ctx.logger.warn(message) } })
  // composable slot (`ctx.slot`): the slot catalog loads here, once, and its parser compiles here, never in a handler. A
  // catalog that does not load makes each drawing check refuse with `slot-catalog-unavailable` until a later start. The
  // checks read the actions of the widget whose call runs now through this closure, which widget code never gets.
  const catalog = loadCatalog(slotCatalogFile)
  if (!catalog.ok) ctx.logger.warn(`widgets: the slot catalog is unavailable, so slot widgets can not draw: ${catalog.reason}`)
  const slotHelpers = createSlot({ catalog, running: () => { const store = slot.getStore(); return store === undefined ? undefined : widgets.get(store.slug)?.registration.actions } })
  const inflight = new Map<string, { hash: string, promise: Promise<CallOutcome> }>()
  let domain: WidgetsDomain | undefined

  const ready = ctx.storageDomain.open(widgetsDomain).then(async (opened) => {
    // dock.window.chip and window_manager.one_state: one pass writes each record of an older app version in its new form.
    for (const [slug, record] of legacyWrites(opened.table('windows').entries(), WINDOW_CHOICES)) await opened.table('windows').put(slug, record)
    domain = opened
    const now = Date.now()
    const expired = [...opened.table('requests').entries()].filter(([, record]) => now - record.at > requestTtlMs).map(([key]) => key)
    if (expired.length > 0) await opened.table('requests').deleteMany(expired)
    return opened
  })
  ready.catch((error: unknown) => { ctx.logger.error('widgets: the storage domain did not open; each widget call fails', error) })
  // startup_telemetry.timeline.host: the service is ready when its storage domain opens.
  ready.then(() => { startupMark('widgets-ready') }).catch(() => undefined) // ignore-error: the catch above logs a failed open
  // window_manager.route: each slug with a window record has its window route, also while it is turned off. A read that
  // fails adds no route: the slug gets its route when its entry starts.
  ready.then((opened) => { for (const slug of opened.table('windows').keys()) addWindowRoute(slug) }).catch(() => undefined)

  // Each call, update, and setProgram that is admitted runs to its end before the domain closes.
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

  /**
   * Wrap a route handler in the admission gate. A request that arrives after the runtime began to stop gets 503 `busy`,
   * never a storage error. An admitted request runs to its answer before the domain closes.
   */
  function guarded(handler: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
    return (request) => admit(() => handler(request)).catch(failure)
  }

  ctx.effect(() => async () => {
    stopping = true
    for (const open of [...events]) open.close()
    // A job waits in the queue for at most its timeout. It runs for at most its timeout, plus the
    // time its started writes take to settle (widget_fv.action). A rename in progress on the disk
    // can not be stopped, so a slow disk can keep the drain past the bound by one write. The domain
    // close below still waits for that write on the domain write chain.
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

  // ---- change feed: cursor = epoch:seq, a new epoch for each process ----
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
        // An async listener gives a promise. Its rejection is logged as a throw is, so it does not reach
        // `unhandledRejection`, which ends the host.
        // turn_delivery.call_record: a listener runs outside the async context of the writer. Thus a write of the
        // listener is its own write, with its own `by`, and the timeout of the call of the writer does not refuse it.
        const result = slot.exit(() => fn(logged))
        if (typeof (result as PromiseLike<unknown> | undefined)?.then === 'function') Promise.resolve(result).catch(listenerFailed)
      } catch (error) {
        listenerFailed(error)
      }
    }
  }
  function listen(fn: (change: WidgetChange) => unknown): () => void {
    // A wrapper of its own, so one function that listens two times has two disposers that each remove one.
    const own = (change: WidgetChange): unknown => fn(change)
    listeners.add(own)
    return () => { listeners.delete(own) }
  }
  // main_widget.widgets: the Widgets tab of main shows each change of each other widget. A `data` frame with no rev
  // makes the page of main run its queries again. The state of main does not change, so nothing is written. The frame
  // trails the first change by MAIN_FRAME_MS, so the changes in that time give one frame.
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

  // ---- push: every durable write reaches the streams through here ----
  function push(slug: string, message: unknown): void {
    const entry = widgets.get(slug)
    if (entry === undefined) return
    const frame = sseFrame(message)
    for (const open of [...entry.streams]) open.send(frame)
  }
  /** main_widget.widget: the main widget has no widget window, so the events route does not name it. */
  const windowed = (slug: string): boolean => slug !== MAIN_SLUG
  /** window_read_breaks_core_paths: true after the first read of a window record failed, so the log has one line. */
  let windowReadFailed = false
  /**
   * main_widget.window_state: the stored window record of `slug`, or undefined. The events route opens its streams after
   * the storage domain, so each frame reads the stored value.
   * window_read_breaks_core_paths: `start()` and the `hello` of the events route read it, so a read never throws. After
   * an `unknown-state` failure or the close of the domain, `get` throws: the window then has the data of a slug with no
   * record, so it shows, as when the domain did not open, and the log gets one line.
   */
  function windowRecord(slug: string): WindowRecord | undefined {
    try {
      return currentRecord(domain?.table('windows').get(slug), WINDOW_CHOICES)
    } catch (error) {
      if (!windowReadFailed) ctx.logger.warn(`widgets: the window data of the widget windows can not be read; each window shows with its defaults: ${errorText(error)}`)
      windowReadFailed = true
      return undefined
    }
  }
  /** window_manager.data and dock.look.record: the whole window data of `slug` from `record` and the live registration ({@link windowDataOf}). */
  function windowData(slug: string, record: WindowRecord | undefined): WindowData {
    const registration = widgets.get(slug)?.registration
    return windowDataOf(slug, record, registration?.window ?? WINDOW_DEFAULTS, registration?.title ?? slug)
  }
  const windowOf = (slug: string): WindowData => windowData(slug, windowRecord(slug))
  /** dock.terms: the chip value of `slug` for its dock item ({@link chipOfState}), from the live definition and the state in memory. */
  function chipOf(slug: string): WindowChip {
    const registration = widgets.get(slug)?.registration
    return chipOfState(registration?.title ?? slug, registration?.window.chip, () => stateOf(slug)?.data ?? registration?.initialState)
  }

  function sendEvent(message: unknown): void {
    const frame = sseFrame(message)
    for (const open of [...events]) open.send(frame)
  }
  /**
   * One frame of the events route for `slug`. An `added` frame carries the whole window data of its window in `window`,
   * and the title and the chip value of its dock item in `chip` (dock.window.items).
   */
  function pushEvent(message: { type: 'added' | 'removed', slug: string }): void {
    if (!windowed(message.slug)) return
    if (message.type === 'removed') {
      sendEvent(message)
      return
    }
    sendEvent({ ...message, window: windowOf(message.slug), chip: chipOf(message.slug) })
  }
  /**
   * The first frame of the events route: each slug with a widget window, its whole window data, and the text of its chip.
   */
  function eventsHello(): { type: 'hello', slugs: string[], windows: Record<string, WindowData>, chips: Record<string, WindowChip> } {
    const slugs = [...widgets.keys()].filter(windowed)
    const windows = Object.fromEntries(slugs.map((slug) => [slug, windowOf(slug)]))
    const chips = Object.fromEntries(slugs.map((slug) => [slug, chipOf(slug)]))
    return { type: 'hello', slugs, windows, chips }
  }
  ctx.on('domain/changed', (change) => {
    if (change.domain !== 'widgets') return
    if (change.table === 'windows') {
      // main_widget.window_state: the write is durable, so Electron main can obey it. A slug that is not live has no window.
      if (!widgets.has(change.key) || !windowed(change.key)) return
      const window = windowData(change.key, change.operation === 'put' ? currentRecord(change.value as StoredWindowRecord, WINDOW_CHOICES) : undefined)
      sendEvent({ type: 'window', slug: change.key, window, chip: chipOf(change.key) })
      signalMain()
      return
    }
    if (change.operation !== 'put') return
    const rev = (change.value as { rev: number }).rev
    if (change.table === 'state') {
      push(change.key, { type: 'data', rev })
      // dock.window.items: the item of a minimised window shows a live value of the state. Electron main gets the new
      // text in a `window` frame. A window that is not minimised gets the text with the frame of its Minimise.
      const record = windowed(change.key) && widgets.get(change.key)?.registration.window.chip !== undefined ? windowRecord(change.key) : undefined
      if (record?.minimised === true) sendEvent({ type: 'window', slug: change.key, window: windowData(change.key, record), chip: chipOf(change.key) })
    }
    else if (change.table === 'program') push(change.key, { type: 'program', rev })
  })

  // ---- lookups ----
  function liveEntry(slug: string): Entry {
    const entry = widgets.get(slug)
    if (entry === undefined) throw new WidgetError('unknown-widget', `no widget ${JSON.stringify(slug)}`)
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

  // ---- the FIFO mutation queue of each slug ----
  /**
   * Run `job` in the queue of the slug. A job that waits longer than `waitMs` fails with `busy`
   * and does not run. The slot frees when `job` settles; `job` enforces its own run timeout.
   * `job` runs in the async context of `run`, so a write from inside the job finds its run.
   */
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

  /** The write marks that are not older than `requestTtlMs`. */
  const liveMarks = (marks: Record<string, WriteMark> | undefined, now: number): Record<string, WriteMark> =>
    Object.fromEntries(Object.entries(marks ?? {}).filter(([, mark]) => now - mark.at <= requestTtlMs))

  /** The live write mark of a request key, from the state record of any slug. */
  function markOf(key: string): WriteMark | undefined {
    const now = Date.now()
    for (const [, record] of opened().table('state').entries()) {
      const mark = record.requests?.[key]
      if (mark !== undefined && now - mark.at <= requestTtlMs) return mark
    }
    return undefined
  }

  /** Wait until each started write of the run settled. A write that starts during the wait is waited for too. */
  async function settleWrites(run: Run): Promise<void> {
    for (let count = -1; count !== run.writes.size;) {
      count = run.writes.size
      await Promise.allSettled(run.writes)
    }
  }

  /**
   * One write of a run. A write of a call that timed out, or of a call that ended, is refused.
   * A write of a mutation call changes the draft of the call (commit_at_end.rules). Each other write is one
   * durable state write. The run keeps it, so its queue slot frees only after the write settles (widget_fv.action).
   */
  function write(entry: Entry, fn: (state: unknown) => unknown, run: Run): Promise<unknown> {
    if (run.signal?.aborted === true) return Promise.reject(new WidgetError('timeout', 'a write after the timeout was refused'))
    if (run.settled) return Promise.reject(new WidgetError('handler-error', 'a write after the call ended was refused'))
    if (run.action !== undefined) return stage(entry, fn, run)
    return store(entry, fn, run)
  }

  /** Start one durable state write of the run. The run keeps it until it settles. */
  function store(entry: Entry, fn: (state: unknown) => unknown, run: Run): Promise<unknown> {
    const pending = writeNow(entry, fn, run)
    run.writes.add(pending)
    return pending
  }

  /**
   * commit_at_end.rules: the draft of a mutation call. The first `w.state` read or `w.update` makes it as a deep copy
   * of the stored state. Thus no part of the live stored object reaches the handler, and a transform that changes its
   * input in place changes only the draft. The call holds the queue slot, so the stored state does not change under
   * the draft.
   */
  function draftOf(entry: Entry, run: Run): { data: unknown, changed: boolean } {
    run.draft ??= { data: structuredClone(stateOf(entry.slug)?.data), changed: false }
    return run.draft
  }

  /** commit_at_end.rules: run `fn` at once on the draft of the call. Nothing is stored or logged, and no page frame goes. */
  function stage(entry: Entry, fn: (state: unknown) => unknown, run: Run): Promise<unknown> {
    if (run.ended) return Promise.reject(new WidgetError('handler-error', 'a write after the handler ended was refused'))
    try {
      const data = fn(draftOf(entry, run).data)
      if (data instanceof Promise) throw new TypeError('widgets: the update function must be synchronous')
      run.draft = { data, changed: true }
      return Promise.resolve(data)
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)))
    }
  }

  /**
   * commit_at_end.rules: the one commit of a mutation call, after its handler ended with success. It goes through
   * `writeNow`, so the commit point, the write mark, and `timeout-after-write` stay as widget_fv.action says.
   * A call with no `w.update` stores nothing, also when it read `w.state`.
   */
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
      // update() runs on the domain write chain; check the signal again at that slot.
      if (run.signal?.aborted === true) throw new WidgetError('timeout', 'a write after the timeout was refused')
      data = fn(current.data)
      if (data instanceof Promise) throw new TypeError('widgets: the update function must be synchronous')
      // widget_fv.action: the commit point. The run timer reads `committed` on the same thread,
      // so a write that passes here lands, and its call gives `timeout-after-write`, not `timeout`.
      run.committed = true
      const rev = current.rev + 1
      const now = Date.now()
      const requests = liveMarks(current.requests, now)
      // The request record lands in this write, with the state (widget_fv.action).
      if (run.request !== undefined) requests[run.request.key] = { hash: run.request.hash, at: now, rev }
      return Object.keys(requests).length === 0 ? { rev, data } : { rev, data, requests }
    })
    run.wrote = true
    // commit_at_end.boundary: the one place that logs the `state` record of a commit, for a call and for a write
    // outside a call. turn_delivery logs the `call` record of a call that committed right after this line, with no
    // await between the two records.
    logChange({ slug: entry.slug, kind: 'state', by: run.by, ...(run.action === undefined ? {} : { action: run.action }), rev: stored.rev })
    // turn_delivery.call_record: a run with an action is a mutation call, and its one store is its commit. From here to
    // the answer in `execute`, each step is a microtask, so the run timer can not fire in between. Thus a signal that
    // is not aborted here gives `ok`, and an aborted one means that the timer fired after the commit point and the call
    // gives `timeout-after-write`.
    if (run.action !== undefined) {
      // A read through a function: the abort checks above narrow `run.signal.aborted` to false, but the timer can
      // abort the signal during the awaits since then.
      const aborted = (signal: AbortSignal | undefined): boolean => signal?.aborted === true
      logChange({ slug: entry.slug, kind: 'call', by: run.by, action: run.action, outcome: aborted(run.signal) ? 'timeout-after-write' : 'ok', rev: stored.rev })
    }
    return data
  }

  /**
   * update() from a timer, a plugin, or a handler that calls `ctx.widgets.update`.
   * A write from a call that timed out is refused, whatever its slug. A write from a running
   * mutation of the same slug uses the slot of that mutation. Each other write waits in the queue.
   * A write from the running mutation changes the draft of that call (commit_at_end.rules).
   * By design, a write from the async context of a call whose handler already ended (for example, a
   * timer that the handler started) is a write outside a call, not a write of that call: it gets its own run,
   * waits in the queue, and is its own commit (widget_fv.action, commit_at_end.rules).
   */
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

  // ---- calls ----
  /**
   * Run one handler with its timeout (widget_fv.action, commit_at_end.rules). The time limit covers the handler and
   * the commit. At the timeout, abort `w.signal`, so each later write of the call is refused. A call that has not
   * passed its commit point rejects with `timeout` at once and stores nothing. A call past its commit point waits
   * only for the commit to settle. Then it rejects with `timeout-after-write` and the new rev. It does not wait for
   * the handler.
   */
  async function execute(entry: Entry, action: WidgetAction<unknown>, args: unknown, run: Run & { signal: AbortSignal }, abort: () => void): Promise<unknown> {
    const timeoutMs = timeoutOf(entry, action)
    const scope: WidgetScope<unknown> = {
      // commit_at_end.rules: a mutation reads its own draft, and its first read makes the draft. After its handler ended
      // or its timeout, a read gives a deep copy of the stored state, so no read gives the live stored object. A query
      // reads the stored state.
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
          // A committed write whose storage write failed wrote nothing: that call gives `timeout`.
          if (!run.wrote) reject(new WidgetError('timeout', late))
          else reject(new WidgetError('timeout-after-write', `${late}; its write landed at rev ${String(stateOf(entry.slug)?.rev ?? 0)}, and its later writes are refused`, stateOf(entry.slug)?.rev ?? 0))
        })
      }, timeoutMs)
    })
    // widget_phase2.isolation.blame: the handler runs in the blame store of its widget row.
    // After the timeout fired, the handler outcome does not count: the timeout answer wins.
    const handled = Promise.resolve().then(() => runAs(entry.registration.row, () => action.handler(args, scope))).then(
      async (value) => {
        run.ended = true
        // The timer can abort the signal during the await of the commit, so each check reads the signal again.
        const aborted = (): boolean => run.signal.aborted
        if (aborted()) return timeout
        // commit_at_end.rules: the handler ended with success, so the draft goes to storage in one commit. A timeout
        // before its commit point refuses it (`timeout`), and a timeout after that point gives `timeout-after-write`.
        try {
          await commitDraft(entry, run)
        } catch (error) {
          if (aborted()) return timeout
          throw error
        }
        return aborted() ? timeout : value
      },
      (error: unknown) => {
        // commit_at_end.rules: a handler that throws drops its draft and stores nothing.
        run.ended = true
        if (run.signal.aborted) return timeout
        // widget_fv.action: a WidgetError from the handler, such as the error of a nested
        // ctx.widgets.call, is not an answer of this call. Its code and rev do not pass through.
        if (error instanceof WidgetError) throw new WidgetError('handler-error', `${error.code}: ${error.message}`)
        throw error instanceof Error ? error : new Error(String(error))
      },
    )
    // turn_delivery.call_record: a mutation call that stored nothing logs its `call` record when it ends. A call that
    // stored state logged it at its commit (`writeNow`). A query changes nothing.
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
      // widget_fv.action, commit_at_end.rules: the slot frees only after the commit of the run settles.
      await settleWrites(run)
      run.settled = true
      if (!ended.ok) {
        if (ended.error instanceof WidgetError) {
          ended.error.wrote = run.wrote
          // A failed call that committed (`timeout-after-write`) gives the rev of its own slug, and its request record keeps it.
          if (run.wrote) ended.error.rev ??= stateOf(entry.slug)?.rev ?? 0
        }
        throw ended.error
      }
      return { result: ended.result ?? null, rev: stateOf(entry.slug)?.rev ?? 0 }
    }
    // A query does not wait in the queue, but it runs in the async context of its run too.
    if (action.kind === 'query') return slot.run({ slug: entry.slug, run }, job)
    return enqueue(entry, timeoutOf(entry, action), run, job)
  }

  /** contract.returns: the check comes after the call ended and its write landed, so it can only add a warning. */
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

    // Idempotent mutation: one real run for each (caller, requestId), kept in storage for `requestTtlMs`.
    // The in-flight entry is set before the first await, so parallel retries share one run.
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

  /** The stored outcome of an earlier run of the key, or one new run whose outcome is stored. */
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
    // widget_fv.action: a write mark with no outcome record. The call committed, and its host stopped
    // before the outcome was stored. The call does not run again. Its result is not known.
    const mark = markOf(key)
    if (mark !== undefined) {
      if (mark.hash !== hash) throw new WidgetError('idempotency-conflict', `the requestId ${requestId} was used for a different call`)
      return { result: null, rev: mark.rev, replayed: true, resultLost: true }
    }
    try {
      const outcome = await runAction(entry, action, parsed, caller, request)
      await remember(requests, key, { hash, at: Date.now(), outcome: { ok: true, result: outcome.result, rev: outcome.rev } })
      return outcome
    } catch (error) {
      // commit_at_end.request: a call that committed before it failed (`timeout-after-write`) is kept, so a retry
      // does not run again. A call that stored nothing (busy, handler-error, or timeout) keeps no record and may run again.
      if (error instanceof WidgetError && error.wrote) {
        await remember(requests, key, { hash, at: Date.now(), outcome: { ok: false, code: error.code, message: error.message, ...(error.rev === undefined ? {} : { rev: error.rev }) } })
      }
      throw error
    }
  }

  /** Store the outcome of an idempotent call, and drop the records older than `requestTtlMs`. */
  async function remember(requests: KvTable<string, StoredRequest>, key: string, record: StoredRequest): Promise<void> {
    const now = Date.now()
    const expired = [...requests.entries()].filter(([, old]) => now - old.at > requestTtlMs).map(([old]) => old)
    if (expired.length > 0) await requests.deleteMany(expired)
    await requests.put(key, record)
  }

  // ---- program ----
  async function setProgram(slug: string, text: string, by: string): Promise<{ rev: number }> {
    const entry = liveEntry(slug)
    if (typeof text !== 'string' || text.trim() === '') throw new WidgetError('bad-request', 'the program text must be a non-empty string')
    await entry.seeded
    const table = (await ready).table('program')
    // widget_fv.install: an edit keeps the seed hash, so a reinstall of the same seed keeps the edit. The update reads
    // the record at its slot, so a seed hash that lands at the same time stays.
    const next = table.get(slug) === undefined
      ? await table.put(slug, { rev: 1, text, updatedAt: Date.now() }).then(() => ({ rev: 1 }))
      : await table.update(slug, (old) => ({ rev: old.rev + 1, text, updatedAt: Date.now(), ...(old.seed === undefined ? {} : { seed: old.seed }) }))
    logChange({ slug, kind: 'program', by, rev: next.rev })
    return { rev: next.rev }
  }

  async function programRecord(slug: string): Promise<ProgramRecord | undefined> {
    const store = await ready
    // A live slug can still have its seed write in flight. A failed seed is logged in add().
    await widgets.get(slug)?.seeded.catch(() => undefined)
    return store.table('program').get(slug)
  }

  async function stateRecord(slug: string): Promise<{ rev: number, data: unknown } | undefined> {
    const store = await ready
    // A live slug can still have its seed write in flight. A failed seed is logged in add().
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

  // ---- routes: one set for each live slug ----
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
            // A failed widget says -1, so the page loads the program again when the widget comes back.
            programRev: entry.failure === undefined ? domain?.table('program').get(slug)?.rev ?? 0 : -1,
          // main_widget.widgets: the hello of main has no rev of the other widgets. A page of main that missed their
          // changes while its stream was down catches up on this `data` frame.
          }), slug === MAIN_SLUG ? [{ type: 'data' }] : [])
        }),
      }),
    ]
  }

  /**
   * window_manager.route: the slugs with a window route in this Host start. A route stays after its entry ends, so a slug
   * that is turned off or removed gets `no-window` (route_404_not_no_window). The connection takes exact paths only, so
   * a slug that this Host start never knew (no entry, no window record, and not off) has no route and gets the 404 of
   * the shared channel.
   */
  const windowRoutes = new Set<string>()
  /**
   * Add the window route of `slug` once. The path is not under /api/widgets/<slug>/, so no widget origin forwards it.
   * Only Electron main and the panel, with the host cookie, reach it. It answers the whole window data after the write.
   */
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
          return json(200, { ok: true, window: await setWindow(slug, change, 'operator') })
        } catch (error) {
          return failure(error)
        }
      }),
    })
  }

  /**
   * Write the seed records of a slug when storage has none. Stored records win, with two exceptions. The text and its
   * hash land in one write, so a crash can not leave the program of an older seed under the hash of the new seed.
   * - `widget_fv.install`: the load of an agent bundle whose seed hash differs from the hash in the program record sets
   *   the new seed. A record without a hash stays: `widget_install` gives it one.
   * - `main_widget.seed`: the registration of a built-in widget sets its seed when the hash in the program record
   *   differs, also when the record has no hash. An app update brings a new seed program, and no install runs for it.
   * An edit keeps the hash (`setProgram`), so it stays until the seed changes. Only these rows write the hash.
   */
  async function seed(registration: Registration): Promise<void> {
    const store = await ready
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
      // widget_fv.action: drop the expired write marks of an idle slug when it starts. The rev stays.
      const requests = liveMarks(state.requests, Date.now())
      if (Object.keys(requests).length !== Object.keys(state.requests).length) {
        await store.table('state').put(registration.slug, Object.keys(requests).length === 0 ? { rev: state.rev, data: state.data } : { rev: state.rev, data: state.data, requests })
      }
    }
  }

  /** @param failure - set for a quarantined widget: its failed entry runs no widget code, so safe mode lets it show. */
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
    // An agent row keeps the seed rule of an agent row, so its registration skips the scan of the Loader cache.
    registration.builtIn = registration.agent !== true && builtIn()
    registration.replaceable = registration.agent === true
      || (registration.row !== undefined && rowId(registration.row) === `berberine-widget-${slug}` && !registration.builtIn)
    // widget_fv.replace: when the row of the committed version of the slug is in the Loader config and on, a row of
    // another version of the slug never takes the slug first. It waits as the standby, and a held row of it shows nothing.
    const owner = committedRow(slug)
    const deferred = registration.replaceable && owner !== undefined && registration.row !== undefined && rowId(registration.row) !== owner
    // A held row of the committed version is a failed start of it: the fallback.
    if (failure !== undefined && registration.row !== undefined && rowId(registration.row) === ownerName(slug)) fallBack(slug, registration.row)
    const current = widgets.get(slug)
    if (failure !== undefined && deferred) return () => Promise.resolve()
    if (current === undefined) return failure === undefined && deferred && !standby.has(slug) ? wait(registration) : start(registration, Promise.resolve(), failure)
    // widget_fv.replace: a new version of an agent widget, under another package name, waits for the old one.
    if (failure === undefined && registration.replaceable && current.registration.replaceable === true
      && registration.row !== undefined && registration.row !== current.registration.row && !standby.has(slug)) {
      const disposer = wait(registration)
      release(slug)
      return disposer
    }
    throw new WidgetError('conflict', `the slug ${slug} already has a live registration`)
  }

  // widget_fv.replace: the package name of the committed version of each slug, kept across Host starts.
  const committedFile = join(resolveDshHome(), 'berberine', 'committed.json')
  /** The names in the file, or undefined when the file is missing or can not be read. */
  function readCommits(): Map<string, string> | undefined {
    const stored = readJson(committedFile)
    if (stored === null || typeof stored !== 'object' || Array.isArray(stored)) return undefined
    return new Map(Object.entries(stored).filter((item): item is [string, string] => typeof item[1] === 'string'))
  }
  /**
   * A file that can not be read is rebuilt from the Loader config: a slug with one agent row that is on gets that name.
   * A slug with two such rows gets none, so no row of it waits, and an install removes nothing until one is live.
   */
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
  /** The slugs whose committed row failed in this Host start, so another version took the slug (the fallback). */
  const fallback = new Set<string>()
  /** The slugs with an install in progress (holdLift to settleLift). */
  const installing = new Set<string>()
  /** The committed name of `slug`, when a Loader row with that id is on. A name with no such row is not used. */
  function ownerName(slug: string): string | undefined {
    const name = commits.get(slug)
    const loader = ctx.get('loader') as LoaderView | undefined
    if (name === undefined || loader?.entries === undefined) return undefined
    for (const entry of loader.entries()) if (entry.options.id === name && entry.disabled !== true) return name
    return undefined
  }
  /** The committed name of `slug` that owns the slug in this Host start: not after a fallback. */
  const committedRow = (slug: string): string | undefined => fallback.has(slug) ? undefined : ownerName(slug)
  /**
   * widget_fv.replace: the committed row of `slug` failed in this Host start (it threw, or it is held). Another
   * version of the slug can take the slug. The file keeps the committed name: the next install that succeeds decides.
   */
  function fallBack(slug: string, row: string): void {
    if (fallback.has(slug)) return
    fallback.add(slug)
    ctx.logger.warn(`widgets: the committed row ${row} of ${slug} failed in this Host start; another version of ${slug} can take it`)
    release(slug)
  }
  /**
   * After a fallback, the standby of `slug` takes the slug: at once, or when the failed entry of the committed row ends.
   * During an install of the slug, the new version waits until the installer removes the old one.
   */
  function release(slug: string): void {
    if (!fallback.has(slug) || !standby.has(slug) || installing.has(slug)) return
    const entry = widgets.get(slug)
    if (entry === undefined) promote(slug, Promise.resolve())
    else if (entry.failure !== undefined && entry.registration.row !== undefined && rowId(entry.registration.row) === ownerName(slug)) void entry.end?.()
  }
  /** widget_fv.replace: the plugin body of `row` threw. When it is the committed row of a slug, the fallback starts. */
  function rowFailed(row: string): void {
    for (const slug of commits.keys()) if (ownerName(slug) === rowId(row)) fallBack(slug, row)
  }
  function commit(slug: string, name: string | undefined): void {
    if (name === undefined) commits.delete(slug)
    else commits.set(slug, name)
    fallback.delete(slug)
    // Merge with the file, so that a write never drops the name of another slug, also after a read that failed.
    const merged = new Map([...(readCommits() ?? []), ...commits])
    if (name === undefined) merged.delete(slug)
    writeJsonSync(committedFile, Object.fromEntries(merged))
    // A standby of the committed name with no entry before it goes live now.
    const item = standby.get(slug)
    if (name !== undefined && item?.registration.row !== undefined && rowId(item.registration.row) === name && !widgets.has(slug)) promote(slug, Promise.resolve())
  }

  /**
   * widget_fv.replace: the standby of each slug. An agent registration of a slug whose entry belongs to another agent
   * row waits here, so the installer can load a new version under the second package name while the old one runs.
   * A standby is not live, and it writes no seed. When the entry ends, the standby takes its place.
   */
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

  /** widget_fv.replace: the entry of `slug` ended. Its standby starts behind the mutation queue of that entry. */
  function promote(slug: string, after: Promise<unknown>): void {
    const item = standby.get(slug)
    if (item === undefined || widgets.has(slug)) return
    standby.delete(slug)
    item.dispose = start(item.registration, after)
  }

  /**
   * Make the entry of a registration live.
   * @param after - the end of the mutation queue of the entry before it. The seed and the first job wait for it, so
   * two versions of a slug never write at the same time.
   */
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
      // window_manager.defaults: the window record is a stored record of the slug too, so `seeded` waits for its agent
      // defaults. Their write never rejects. A failed entry has no definition, so it writes no agent defaults: the live
      // entry of a later start writes them.
      seeded: failure === undefined ? after.then(() => seed(registration)).then(() => writeWindowDefaults(registration)) : Promise.resolve(),
      routes: [],
      ...(failure === undefined ? {} : { failure }),
    }
    entry.seeded.catch((error: unknown) => { ctx.logger.error(`widgets: the seed of ${slug} failed; its calls fail`, error) })
    // startup_telemetry.timeline.host: the entry starts, and it is ready when its seed and its window defaults are written.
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
      // safe_host.cleanup: a crash, a stop of the Host, and a reload of this runtime do not remove the widget. Its pages
      // and windows see the stream end, as at a kill, and they come back with the next runtime. No standby takes the slug.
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

  /** widget_fv.replace: the rows of the entry and of the standby of `slug`. */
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
    return {
      slug: entry.slug,
      title: entry.registration.title,
      rev: stateOf(entry.slug)?.rev ?? 0,
      programRev: domain?.table('program').get(entry.slug)?.rev ?? 0,
      ...(entry.failure === undefined ? {} : { failed: entry.failure }),
    }
  }
  function offSummary(slug: string, item: { title: string, message: string }): WidgetSummary {
    return {
      slug,
      title: item.title,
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
    // contract.existing: a definition from before the author lines keeps running, and the answer names each gap.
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
      // main_widget.window_state: the hello frame gives the stored window state, so the stream waits for the domain. A
      // domain that did not open shows each window, as a widget with no stored choice.
      await ready.catch(() => undefined)
      return eventStream(request, events, eventsHello)
    }),
  })

  // ---- main_widget.window_state and window_manager.data: the window data of each widget window ----
  /**
   * window_writes_skip_queued_write: the window changes run one after another, in the order of the calls. Each change
   * reads the record in memory at its turn, after each earlier change landed, and makes at most one write: one job on the
   * domain write chain. Only these changes write the table `windows`, so the read sees each earlier write. Thus the last
   * request wins, also for a write that waits in the queue, and a forget after a queued Minimise leaves no record.
   */
  let windowTail: Promise<unknown> = Promise.resolve()
  /**
   * Run one change of the window record of `slug` at its turn.
   * @param change - gets the record, or undefined. It gives the next record, `null` to delete the record, or undefined
   *   to write nothing. It can throw to refuse the change: then nothing is written.
   */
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
  /**
   * window_manager.defaults: a new widget, a slug whose record has no agent defaults, gets the agent defaults of its
   * registration. A record with them stays as it is, also for each field with no operator choice. A record from before
   * `wm.store`, or of a failed entry, keeps its values and gets the defaults of the other fields one time: `resizable`
   * marks a record that has them. The operator decided this on 2026-11-28 (partial_record_takes_later_defaults).
   */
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
  /**
   * window_manager.route: store one change of the operator. Each value is an operator choice, so its field goes into
   * `chosen`. `reset` deletes the position and its choice.
   *
   * window_manager.agent_choices: a value of an agent (`by` is `agent`) takes the place of an operator choice, so its
   * field leaves `chosen`. The change reads the lock at its turn on the write chain, so a lock that lands just before it
   * refuses a move. A lock does not stop a resize, a minimise, or an open (`window_manager.provisional`).
   * @returns the whole window data after the write.
   * @throws {WindowError} `unknown-widget` for the main widget, `no-window` for a slug with no live or failed entry,
   *   `not-resizable` for a size of a slug whose window does not resize, `window-locked` for an agent position of a
   *   locked window, and `bad-request` for an agent change with `reset`. A refused change writes nothing.
   */
  async function setWindow(slug: string, change: WindowChange, by: WindowCaller): Promise<WindowData> {
    if (!windowed(slug)) throw new WindowError('unknown-widget', 'the main widget has no widget window; the panel is its only window')
    if (!widgets.has(slug)) throw new WindowError('no-window', `${JSON.stringify(slug)} has no widget window: it is not live, it is turned off, or safe mode keeps it off`)
    if (by === 'agent' && change.reset === true) throw new WindowError('bad-request', 'reset is a control of the operator in the panel; an agent can not reset the position')
    await changeWindow(slug, (current) => {
      if (change.width !== undefined && !windowData(slug, current).resizable) throw new WindowError('not-resizable', `the window of ${slug} does not resize, so it keeps its size`)
      if (by === 'agent' && change.x !== undefined && windowData(slug, current).locked) throw new WindowError('window-locked', `the window of ${slug} is locked, so it does not move; nothing changed`)
      const next: WindowRecord = { ...current, updatedAt: Date.now() }
      if (change.layer !== undefined) next.layer = change.layer
      if (change.locked !== undefined) next.locked = change.locked
      if (change.minimised !== undefined) next.minimised = change.minimised
      dockChange(next, change)
      if (change.x !== undefined && change.y !== undefined) {
        next.x = change.x
        next.y = change.y
      }
      if (change.width !== undefined && change.height !== undefined) {
        next.width = change.width
        next.height = change.height
      }
      const chosen = new Set<WindowChoice>(current?.chosen ?? [])
      // The parse sets only the fields that the change names, and it refuses `icon` and `color` (dock.look.record).
      for (const field of WINDOW_CHOICES.filter((name) => name in change)) {
        if (by === 'operator') chosen.add(field)
        else chosen.delete(field)
      }
      if (change.reset === true) {
        delete next.x
        delete next.y
        chosen.delete('x')
        chosen.delete('y')
      }
      next.chosen = WINDOW_CHOICES.filter((field) => chosen.has(field))
      return next
    })
    return windowOf(slug)
  }
  /** dock.look.record: one change of the look by the operator, or `reset: true` for Reset. Each value is an operator choice. */
  async function setLook(slug: string, value: unknown): Promise<WidgetLook> {
    if (!windowed(slug) || (!widgets.has(slug) && windowRecord(slug) === undefined)) throw new WindowError('unknown-widget', `this Host start knows no widget window ${JSON.stringify(slug)}`)
    const reset = typeof value === 'object' && value !== null && 'reset' in value && Object.keys(value).length === 1 && value.reset === true
    const change = reset ? undefined : parseLookChange(value, (message) => { throw new WindowError('bad-request', message) })
    await changeWindow(slug, (current) => change === undefined ? resetLookRecord(current) : lookRecord(current, change, WINDOW_CHOICES))
    return windowOf(slug).look
  }

  // widget_phase2.isolation.blame: a quarantined widget row loads as one failed entry for each of its slugs.
  const isolation = createIsolation(ctx, {
    hold(slugs, row, reason, fiber) {
      const disposers = slugs.filter((slug) => !widgets.has(slug)).map((slug) => add({
        slug, subscriptions: [], title: slug, about: null, program: '', catalog: DEFAULT_CATALOG, window: WINDOW_DEFAULTS, initialState: null, timeoutMs: undefined, actions: new Map(), row, agent: isAgentRow(row),
      }, undefined, () => fiber !== undefined && isBuiltInRow(ctx, fiber), reason))
      return async () => { for (const dispose of disposers) await dispose() }
    },
    failed: (row) => { rowFailed(row) },
    // safe_host.hmr: in safe mode the gate does not load agent rows, so they do not reach `add`. Their slugs show as off.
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

  const notes = createNotes(async () => (await ready).table('notes'), (slug) => windowed(slug) && (widgets.has(slug) || off.has(slug)))

  // The service methods report each failure as a WidgetError, so the caller sees one form.
  const runtime: Runtime = {
    add: (registration, bundle, builtIn) => add(registration, bundle, builtIn),
    track: (row, root, slug) => { isolation.track(row, root, slug) },
    list,
    describe,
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
    // A call runs in the async context of its queue slot (`slot`) and of its widget row (the blame store). Host work
    // leaves both, so it is not a write of that call and not code of that row. It also leaves the running-widget slot of
    // the watchdog (host_work_counts_against_main_slot).
    asHost: (fn) => slot.exit(() => outsideRow(() => {
      testHostStall()
      return fn()
    })),
    builtInRow: (row) => [...widgets.values()].some((entry) => entry.registration.row === row && entry.registration.builtIn === true),
    restoreProgram: (slug, record, by) => admit(() => restoreProgram(slug, record, by)),
    adoptSeed: (slug, seed) => admit(() => adoptSeed(slug, seed)),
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
    setWindow: (slug, change, by) => admit(async () => setWindow(slug, parseWindowChange(change), by)),
    setLook: (slug, change) => admit(() => setLook(slug, change)),
    forgetWindow: (slug) => admit(() => forgetWindow(slug)),
    notes: (slug) => admit(() => notes.notes(slug)),
    changeNotes: (slug, change, by) => admit(() => notes.changeNotes(slug, change, by)),
    forgetNotes: (slug) => admit(() => notes.forgetNotes(slug)),
    changes, cursor, listen,
    listening: () => listeners.size,
  }
  new WidgetsService(ctx, runtime, slotHelpers)
  new WidgetRecordsService(ctx, runtime)
  new WidgetRowsService(ctx, { list, rowsOf, safeMode, held: (row) => isolation.held(row) })
}
export * from './storage-migrate.ts'
export * from './look.ts'
export * from './notes.ts'
export * from './window-error.ts'
export * from './widget-rows.ts'
