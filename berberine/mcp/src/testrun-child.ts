import { AsyncLocalStorage } from 'node:async_hooks'
import { pathToFileURL } from 'node:url'
import { Context, Service } from '@deepseek-ai/cordis'
import { TimerService } from '@deepseek-ai/cordis-plugin-timer'
import { assertStorable, checkContract, checkSubscriptions, contractGaps, contractLine, type Subscription, createSlot, jsonLoss, loadCatalog, slotCatalogFile, type RunningActions, type Slot } from '@berberine/widgets/composable'
import type { GapRule } from './contract-gaps.ts'
import { jsonAnswer } from './json-answer.ts'
import LUCIDE_NAMES from './icon-names.json' with { type: 'json' }

export interface TestRunWidget {
  slug: string
  title: string
  program: string
  catalog: string
  about: string | null
}

export interface TestRunAction {
  slug: string
  name: string
  kind: 'query' | 'mutation'
  outcome: 'ok' | 'threw' | 'skipped'
  message?: string
  loss?: string
  result?: unknown
}

export interface TestRunReport {
  applyError: string | null
  gaps: string[]
  widgets: TestRunWidget[]
  actions: TestRunAction[]
  faults: { kind: 'uncaught-exception' | 'unhandled-rejection', message: string }[]
  attention: { slug: string, by: string }[]
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/
const ACTION = /^[A-Za-z][A-Za-z0-9_]{0,62}$/
const DEFAULT_CATALOG = 'shadcn-widgets@1'
const WINDOW_SIZE_MIN = 80
const WINDOW_SIZE_MAX = 4096
const ICON_RULE = 'is { lucide: "<name>" } with the name of a Lucide icon, such as "bell", or { glyph: "<text>" } with one or two characters of letters, digits, or marks, at most 8 code points in all, not an emoji'
const COLOR_RULE = 'is a hex colour "#RRGGBB", such as "#3A7BD5"'
const GLYPH_TEXT = /^[\p{L}\p{N}\p{P}\p{S}][\p{L}\p{N}\p{M}\p{P}\p{S}]{0,7}$/u
const EMOJI_PART = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\u{FE0F}\u{20E3}]/u
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' })
const ACTION_LIMIT_MS = 1_000
const APPLY_LIMIT_MS = 1_000

interface ZodLike {
  safeParse(value: unknown): { success: true, data: unknown } | { success: false, error: unknown }
}

interface ActionDef {
  name: string
  kind: 'query' | 'mutation'
  args?: ZodLike
  timeoutMs?: number
  handler(args: unknown, w: unknown): unknown
}

interface WidgetDefLike {
  slug: string
  title: string
  about?: string
  program: string
  catalog?: string
  window?: unknown
  initialState: unknown
  timeoutMs?: number
  subscriptions?: readonly Subscription[]
  actions: (ActionDef & { shared?: boolean })[]
}

const textOf = (error: unknown, limit = 300): string => (error instanceof Error ? error.message : String(error)).slice(0, limit)

const out = (line: string): void => { process.stdout.write(`${line}\n`) }

function checkWindow(slug: string, value: unknown): void {
  if (value === undefined) return
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`widgets: ${slug}: window must be an object`)
  const { layer, width, height, resizable, chip, icon, color, ...rest } = value as Record<string, unknown>
  const unknown = Object.keys(rest)
  if (unknown.length > 0) throw new TypeError(`widgets: ${slug}: window has the unknown field ${JSON.stringify(unknown[0])}; it takes layer, width, height, resizable, chip, icon, and color`)
  if (layer !== undefined && layer !== 'top' && layer !== 'normal') throw new TypeError(`widgets: ${slug}: window.layer must be "top" or "normal"`)
  for (const [field, size] of [['width', width], ['height', height]] as const) {
    if (size !== undefined && !(typeof size === 'number' && Number.isInteger(size) && size >= WINDOW_SIZE_MIN && size <= WINDOW_SIZE_MAX)) {
      throw new TypeError(`widgets: ${slug}: window.${field} must be a whole number of points from ${String(WINDOW_SIZE_MIN)} to ${String(WINDOW_SIZE_MAX)}`)
    }
  }
  if (resizable !== undefined && typeof resizable !== 'boolean') throw new TypeError(`widgets: ${slug}: window.resizable must be true or false`)
  if (chip !== undefined && (typeof chip !== 'string' || chip === '')) throw new TypeError(`widgets: ${slug}: window.chip must be the name of one key of the state, a non-empty string`)
  if (icon !== undefined && !lookIcon(icon)) throw new TypeError(`widgets: ${slug}: window.icon ${ICON_RULE}`)
  if (color !== undefined && !(typeof color === 'string' && /^#[0-9A-Fa-f]{6}$/u.test(color))) throw new TypeError(`widgets: ${slug}: window.color ${COLOR_RULE}`)
}

function lookIcon(icon: unknown): boolean {
  if (icon === null || typeof icon !== 'object' || Array.isArray(icon) || Object.keys(icon).length !== 1) return false
  const { lucide, glyph } = icon as Record<string, unknown>
  if (lucide !== undefined) return typeof lucide === 'string' && LUCIDE_NAMES.includes(lucide)
  if (typeof glyph !== 'string') return false
  const text = glyph.normalize('NFC')
  const graphemes = [...GRAPHEMES.segment(text)].length
  return graphemes >= 1 && graphemes <= 2 && GLYPH_TEXT.test(text) && !EMOJI_PART.test(text)
}

function checkDefinition(def: WidgetDefLike): void {
  if (typeof def.slug !== 'string' || !SLUG.test(def.slug)) throw new TypeError(`widgets: bad slug ${JSON.stringify(def.slug)}`)
  if (typeof def.title !== 'string' || def.title === '') throw new TypeError(`widgets: ${def.slug}: title is required`)
  if (typeof def.program !== 'string') throw new TypeError(`widgets: ${def.slug}: program text is required`)
  if (def.catalog !== undefined && (typeof def.catalog !== 'string' || def.catalog === '')) throw new TypeError(`widgets: ${def.slug}: catalog must be a non-empty string`)
  checkWindow(def.slug, def.window)
  if (!Array.isArray(def.actions)) throw new TypeError(`widgets: ${def.slug}: actions must be an array`)
  if (def.timeoutMs !== undefined && !(Number.isFinite(def.timeoutMs) && def.timeoutMs > 0)) throw new TypeError(`widgets: ${def.slug}: timeoutMs must be positive`)
  const names = new Set<string>()
  for (const action of def.actions) {
    if (typeof action.name !== 'string' || !ACTION.test(action.name)) throw new TypeError(`widgets: ${def.slug}: bad action name ${JSON.stringify(action.name)}`)
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- the definition comes from untyped widget code.
    if (action.kind !== 'query' && action.kind !== 'mutation') throw new TypeError(`widgets: ${def.slug}.${action.name}: kind must be query or mutation`)
    if (typeof action.handler !== 'function') throw new TypeError(`widgets: ${def.slug}.${action.name}: handler must be a function`)
    if (action.args !== undefined && typeof action.args.safeParse !== 'function') throw new TypeError(`widgets: ${def.slug}.${action.name}: args must be a zod schema`)
    if (action.timeoutMs !== undefined && !(Number.isFinite(action.timeoutMs) && action.timeoutMs > 0)) throw new TypeError(`widgets: ${def.slug}.${action.name}: timeoutMs must be positive`)
    if (names.has(action.name)) throw new TypeError(`widgets: ${def.slug}: action ${action.name} repeats`)
    names.add(action.name)
  }
  checkSubscriptions(def.slug, def.actions, def.subscriptions)
  if (def.initialState !== undefined) assertStorable(def.initialState)
}

interface Call {
  readonly slug: string
  readonly name: string
  readonly query: boolean
  draft?: { data: unknown, changed: boolean }
  ended: boolean
  timedOut: boolean
  attention?: boolean
}

class StandInWidgets extends Service {
  readonly defs: WidgetDefLike[] = []
  gapRule: GapRule = 'refuse'
  readonly states = new Map<string, unknown>()
  readonly attentions: { slug: string, by: string }[] = []
  readonly calls = new AsyncLocalStorage<Call>()
  declare readonly slot: Slot

  constructor(ctx: Context) {
    super(ctx, 'widgets')
    const running = (): RunningActions | undefined => {
      const def = this.defs.find((one) => one.slug === this.calls.getStore()?.slug)
      return def && new Map(def.actions.map((action) => [action.name, action]))
    }
    Object.defineProperty(this, 'slot', { value: createSlot({ catalog: loadCatalog(slotCatalogFile), running }), enumerable: true })
    ctx.mixin('widgets', ['slot'])
  }

  register(def: WidgetDefLike): () => Promise<void> {
    checkDefinition(def)
    if (this.gapRule === 'refuse') checkContract(def.slug, def)
    if (this.states.has(def.slug)) throw new Error(`widgets: the slug ${def.slug} already has a live registration`)
    this.defs.push(def)
    this.states.set(def.slug, def.initialState ?? null)
    return () => Promise.resolve()
  }

  update(slug: string, fn: (state: unknown) => unknown): Promise<unknown> {
    if (!this.states.has(slug)) return Promise.reject(new Error(`no widget ${JSON.stringify(slug)}`))
    const call = this.calls.getStore()
    if (call?.timedOut === true) return Promise.reject(new Error('a write after the timeout was refused'))
    if (call?.slug === slug && !call.ended) {
      return call.query ? Promise.reject(new Error(`the query ${call.name} cannot write`)) : this.stage(call, fn)
    }
    return settle(() => {
      const next = transform(fn, this.states.get(slug))
      this.states.set(slug, next)
      return next
    })
  }

  attention(slug: string): Promise<void> {
    if (!this.states.has(slug)) return Promise.reject(new Error(`no widget ${JSON.stringify(slug)}`))
    const call = this.calls.getStore()
    if (call?.timedOut === true) return Promise.reject(new Error('a write after the timeout was refused'))
    if (call?.slug === slug && !call.ended) return settle(() => { this.ask(call) }).then(() => undefined)
    this.attentions.push({ slug, by: 'outside' })
    return Promise.resolve()
  }

  ask(call: Call): void {
    if (call.query) throw new Error(`the query ${call.name} cannot write`)
    if (call.ended) throw new Error(`a write after the call ${call.name} ended was refused`)
    call.attention = true
  }

  draftOf(call: Call): { data: unknown, changed: boolean } {
    call.draft ??= { data: structuredClone(this.states.get(call.slug)), changed: false }
    return call.draft
  }

  stage(call: Call, fn: (state: unknown) => unknown): Promise<unknown> {
    if (call.ended) return Promise.reject(new Error(`a write after the call ${call.name} ended was refused`))
    return settle(() => {
      const next = transform(fn, this.draftOf(call).data)
      call.draft = { data: next, changed: true }
      return next
    })
  }

  read(call: Call): unknown {
    if (!call.ended && !call.timedOut) return this.draftOf(call).data
    return structuredClone(this.states.get(call.slug))
  }

  commit(call: Call): void {
    if (call.draft?.changed === true) this.states.set(call.slug, call.draft.data)
    if (call.attention === true) this.attentions.push({ slug: call.slug, by: call.name })
  }
}

function transform(fn: (state: unknown) => unknown, state: unknown): unknown {
  const next = fn(state)
  if (next instanceof Promise) throw new TypeError('widgets: the update function must be synchronous')
  assertStorable(next)
  return next
}

function settle(job: () => unknown): Promise<unknown> {
  try {
    return Promise.resolve(job())
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)))
  }
}

async function callAction(widgets: StandInWidgets, def: WidgetDefLike, action: ActionDef): Promise<TestRunAction> {
  const base = { slug: def.slug, name: action.name, kind: action.kind }
  let args: unknown = {}
  if (action.args !== undefined) {
    const parsed = action.args.safeParse({})
    if (!parsed.success) return { ...base, outcome: 'skipped', message: 'its args schema refuses {}, so the test run did not call it' }
    args = parsed.data
  }
  const call: Call = { slug: def.slug, name: action.name, query: action.kind === 'query', ended: false, timedOut: false }
  const scope = {
    get state() { return call.query ? widgets.states.get(def.slug) : widgets.read(call) },
    update: (fn: (state: unknown) => unknown) => call.query
      ? Promise.reject(new Error(`the query ${action.name} cannot write`))
      : widgets.stage(call, fn),
    signal: AbortSignal.timeout(ACTION_LIMIT_MS),
    attention: () => { widgets.ask(call) },
  }
  let timer: NodeJS.Timeout | undefined
  try {
    const answer = await Promise.race([
      Promise.resolve().then(() => widgets.calls.run(call, () => action.handler(args, scope))),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          call.timedOut = true
          reject(new Error(`no answer in ${String(ACTION_LIMIT_MS)} ms`))
        }, ACTION_LIMIT_MS)
      }),
    ])
    call.ended = true
    widgets.commit(call)
    const loss = call.draft?.changed === true ? jsonLoss(call.draft.data) : undefined
    const result = action.kind === 'query' ? jsonAnswer(answer) : undefined
    return { ...base, outcome: 'ok', ...(loss === undefined ? {} : { loss }), ...(result === undefined ? {} : { result }) }
  } catch (error) {
    return { ...base, outcome: 'threw', message: textOf(error) }
  } finally {
    call.ended = true
    clearTimeout(timer)
  }
}

async function main(): Promise<void> {
  const [file, windowArg, gapRule] = process.argv.slice(2)
  if (file === undefined) throw new Error('usage: testrun-child.js <bundle.js> <windowMs> [refuse | warn]')
  const windowMs = Number(windowArg ?? 1500)
  const report: TestRunReport = { applyError: null, gaps: [], widgets: [], actions: [], faults: [], attention: [] }
  process.on('uncaughtException', (error) => { report.faults.push({ kind: 'uncaught-exception', message: textOf(error) }) })
  process.on('unhandledRejection', (error) => { report.faults.push({ kind: 'unhandled-rejection', message: textOf(error) }) })
  setInterval(() => { out('HB') }, 100).unref()

  const root = new Context()
  await root.plugin(TimerService)
  await root.plugin(StandInWidgets)
  const widgets = root.get('widgets') as StandInWidgets | undefined
  if (widgets === undefined) throw new Error('the stand-in widgets service did not start')
  if (gapRule === 'warn') widgets.gapRule = gapRule
  out('STEP apply')
  try {
    const plugin = await import(pathToFileURL(file).href) as Record<string, unknown>
    let timer: NodeJS.Timeout | undefined
    const pending = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => { reject(new Error(`apply did not run in ${String(APPLY_LIMIT_MS)} ms. Inject only ['widgets', 'timer'], and do not wait in apply.`)) }, APPLY_LIMIT_MS)
    })
    try {
      await Promise.race([root.plugin(plugin as unknown as { apply: (ctx: Context) => void }), pending])
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    report.applyError = textOf(error, 2_000)
  }
  for (const def of widgets.defs) {
    report.gaps.push(...contractGaps(def))
    report.widgets.push({ slug: def.slug, title: def.title, program: def.program, catalog: def.catalog ?? DEFAULT_CATALOG, about: contractLine(def.about) })
    for (const action of def.actions) {
      out(`STEP action ${def.slug}.${action.name}`)
      report.actions.push(await callAction(widgets, def, action))
    }
  }
  out('STEP timers')
  await new Promise((resolve) => { setTimeout(resolve, windowMs) })
  report.attention = widgets.attentions
  out(`RESULT ${JSON.stringify(report)}`)
  process.exit(0)
}

main().catch((error: unknown) => {
  process.stderr.write(`testrun-child: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
  process.exit(2)
})
