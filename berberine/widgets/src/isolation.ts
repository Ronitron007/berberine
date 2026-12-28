import { AsyncLocalStorage } from 'node:async_hooks'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Context, Fiber } from '@deepseek-ai/cordis'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { packageHash, readJson, writeJsonSync, type CrashRecord } from './records.ts'
import { isGateStub, openAgentGate, type GateEntry } from './gate.ts'
import { CRASH_DISPOSE_LIMIT_MS, DISPOSER_LIMIT_MS, inSlot, outsideSlot, startWatchdog } from './watchdog.ts'

export { packageHash, type BlameMethod, type CrashRecord } from './records.ts'

const WIDGET_ROW = /^berberine-(?:widget|agent)-/
const AGENT_ROW = /^berberine-agent-/
const EFFECT_META = Symbol.for('cordis.effect')
const FATAL_HOOKS = Symbol.for('berberine.fatal.hooks')
export interface Quarantine {
  row: string
  slugs: string[]
  reason: string
  at: number
  root: string | null
  hash: string | null
}

const blameStore = new AsyncLocalStorage<string>()
const DISPOSER_LIMIT_FIELD = 'disposerLimit'
const expired = new WeakSet<Fiber>()

export function expiredFiber(fiber: Fiber): boolean {
  for (let current = fiber; current.runtime !== null; current = current.parent.fiber) {
    if (expired.has(current)) return true
    if (entryOf(current) !== undefined && entryOf(current.parent.fiber) !== entryOf(current)) return false
  }
  return false
}

let crashed = false

export function hostCrashing(): boolean {
  return crashed
}

interface RowView {
  readonly id: string
  readonly options: { readonly id?: unknown, readonly name?: unknown }
  readonly parent?: { readonly tree?: { readonly ctx?: { readonly baseUrl?: unknown } } }
}

function widgetRowOfEntry(entry: RowView): string | undefined {
  return typeof entry.options.id === 'string' && WIDGET_ROW.test(entry.options.id) ? entry.id : undefined
}

const entryOf = (fiber: Fiber | undefined): RowView | undefined => (fiber as { entry?: RowView } | undefined)?.entry

function ownRow(fiber: Fiber): string | undefined {
  const entry = entryOf(fiber)
  if (entry === undefined || entryOf(fiber.parent.fiber) === entry) return undefined
  return widgetRowOfEntry(entry)
}

function ownerEntry(fiber: Fiber): RowView | undefined {
  for (let current = fiber; current.runtime !== null; current = current.parent.fiber) {
    const entry = entryOf(current)
    if (entry !== undefined) return entry
  }
  return undefined
}

export function widgetRow(fiber: Fiber): string | undefined {
  const entry = ownerEntry(fiber)
  return entry === undefined ? undefined : widgetRowOfEntry(entry)
}

export function rowId(row: string): string {
  return row.slice(row.lastIndexOf(':') + 1)
}

export function isAgentRow(row: string): boolean {
  return AGENT_ROW.test(rowId(row))
}

export function agentRow(fiber: Fiber): boolean {
  const id = ownerEntry(fiber)?.options.id
  return typeof id === 'string' && AGENT_ROW.test(id)
}

export function runningRow(): string | undefined {
  return blameStore.getStore()
}

export function slugOfRow(row: string): string | undefined {
  return /^berberine-(?:agent|widget)-([a-z0-9][a-z0-9-]*?)(?:\.b)?$/.exec(rowId(row))?.[1]
}

interface PackagesView {
  packageOf(specifier: string, parentURL: string): { readonly dir: string } | undefined
}

function rowRoot(ctx: Context, fiber: Fiber): string | undefined {
  return entryRoot(ctx, entryOf(fiber))
}

function entryRoot(ctx: Context, entry: RowView | undefined): string | undefined {
  const name = entry?.options.name
  const baseUrl = entry?.parent?.tree?.ctx?.baseUrl
  if (typeof name !== 'string' || typeof baseUrl !== 'string') return undefined
  try {
    const dir = (ctx.get('pluginPackages') as PackagesView | undefined)?.packageOf(name, baseUrl)?.dir
    return dir === undefined ? undefined : realpathSync(dir)
  } catch {
    return undefined
  }
}

export function runAs<T>(row: string | undefined, fn: () => T): T {
  return row === undefined ? fn() : blameStore.run(row, () => inSlot(row, fn))
}

export function outsideRow<T>(fn: () => T): T {
  return blameStore.exit(() => outsideSlot(fn))
}

const stateDir = (): string => join(resolveDshHome(), 'berberine')
const crashFile = (): string => join(stateDir(), 'crash.json')
const quarantineFile = (): string => join(stateDir(), 'quarantine.json')
const provisionalFile = (): string => join(stateDir(), 'provisional.json')

function packageRoot(file: string): string | undefined {
  let dir = dirname(file)
  for (;;) {
    try {
      readFileSync(join(dir, 'package.json'))
      return dir
    } catch { /* not this folder */ }
    const parent = dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

function stackFiles(stack: string): string[] {
  const files: string[] = []
  for (const line of stack.split('\n')) {
    const match = /\(([^()]+):\d+:\d+\)$/.exec(line.trim()) ?? /^at ([^()\s]+):\d+:\d+$/.exec(line.trim())
    const location = match?.[1]
    if (location === undefined || location.startsWith('node:')) continue
    try {
      files.push(location.startsWith('file:') ? fileURLToPath(location) : location)
    } catch { /* not a file location */ }
  }
  return files
}

function errorInfo(error: unknown): CrashRecord['error'] {
  if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack ?? '' }
  return { name: typeof error, message: String(error), stack: '' }
}

const OWN_ROOT = packageRoot(fileURLToPath(import.meta.url))
const CORDIS_ROOT = ((): string | undefined => {
  try {
    return dirname(createRequire(import.meta.url).resolve('@deepseek-ai/cordis/package.json'))
  } catch {
    return undefined
  }
})()

export function callerRoot(): string | undefined {
  const limit = Error.stackTraceLimit
  Error.stackTraceLimit = 30
  const stack = String(new Error('caller').stack)
  Error.stackTraceLimit = limit
  for (const file of stackFiles(stack)) {
    const root = packageRoot(file)
    if (root !== undefined && root !== OWN_ROOT && root !== CORDIS_ROOT) return root
  }
  return undefined
}

export interface IsolationHost {
  hold(slugs: string[], row: string, reason: string, fiber?: Fiber): () => Promise<void>
  dataHeld(slug: string): string | undefined
  dataRead: Promise<unknown>
  failed(row: string): void
  refused(rows: Array<{ row: string, slugs: string[] }>): void
}

export interface Isolation {
  track(row: string, root: string | undefined, slug: string): void
  held(row: string): string | undefined
  holdLift(slug: string): void
  settleLift(slug: string, ok: boolean): void
}

export function createIsolation(ctx: Context, host: IsolationHost): Isolation {
  const known = new Map<string, { root: string | undefined, slugs: Set<string> }>()
  const quarantine = new Map<string, Quarantine>()
  const limitedFibers = new Set<Fiber>()
  const ownFiber = (ctx as { fiber?: object }).fiber
  if (ownFiber !== undefined && !(DISPOSER_LIMIT_FIELD in ownFiber)) {
    ctx.logger.error(`widgets: Cordis has no fiber field ${DISPOSER_LIMIT_FIELD}, so the disposers of widget and agent rows have no time limit (safe_host.hmr)`)
  }

  const stored = readJson(quarantineFile())
  if (Array.isArray(stored)) for (const item of stored as Quarantine[]) if (typeof item.row === 'string') quarantine.set(item.row, item)
  function apply(file: string, record: CrashRecord): void {
    if (typeof record.row === 'string') {
      const reason = `quarantined after a crash (${record.event}, blamed by ${String(record.method)}): ${record.error.message}`.slice(0, 500)
      quarantine.set(record.row, { row: record.row, slugs: record.slugs, reason, at: record.at, root: record.root, hash: record.hash })
      writeJsonSync(quarantineFile(), [...quarantine.values()])
      ctx.logger.warn(`widgets: the row ${record.row} crashed the last host; it does not run until its files change`)
    }
    writeJsonSync(file, { ...record, applied: true })
  }
  const record = readJson(crashFile()) as CrashRecord | undefined
  if (record !== undefined && !record.applied) apply(crashFile(), record)
  const provisional = readJson(provisionalFile()) as CrashRecord | undefined
  if (provisional !== undefined && !provisional.applied && provisional.pid !== process.pid) {
    if (record?.pid === provisional.pid) writeJsonSync(provisionalFile(), { ...provisional, applied: true })
    else apply(provisionalFile(), provisional)
  }

  function held(row: string): Quarantine | undefined {
    const item = quarantine.get(row)
    if (item === undefined) return undefined
    if (item.root !== null && item.hash !== null && packageHash(item.root) !== item.hash) return undefined
    return item
  }

  function dataHeld(row: string): { slug: string, reason: string } | undefined {
    const slug = slugOfRow(row)
    const reason = slug === undefined ? undefined : host.dataHeld(slug)
    return slug === undefined || reason === undefined ? undefined : { slug, reason }
  }

  function lift(row: string): void {
    if (!quarantine.has(row)) return
    quarantine.delete(row)
    writeJsonSync(quarantineFile(), [...quarantine.values()])
    ctx.logger.info(`widgets: the row ${row} left the quarantine: files with another hash loaded with success`)
  }

  const installing = new Set<string>()
  const pending = new Set<string>()
  const ofSlug = (row: string, item: Quarantine, slug: string): boolean => item.slugs.includes(slug) || agentRowOf(row, slug)
  const agentRowOf = (row: string, slug: string): boolean => {
    const id = row.slice(row.lastIndexOf(':') + 1)
    return id === `berberine-agent-${slug}` || id === `berberine-agent-${slug}.b`
  }
  function loaded(row: string): void {
    for (const slug of installing) {
      if (!agentRowOf(row, slug)) continue
      for (const other of quarantine.keys()) if (other !== row && agentRowOf(other, slug)) pending.add(other)
    }
    const item = quarantine.get(row)
    if (item === undefined) return
    if ([...installing].some((slug) => ofSlug(row, item, slug))) pending.add(row)
    else lift(row)
  }

  const watchdog = startWatchdog(ctx, blameStore, { crashFile: crashFile(), provisionalFile: provisionalFile() })

  const slugsOf = (row: string): string[] => {
    const slugs = known.get(row)?.slugs
    if (slugs !== undefined && slugs.size > 0) return [...slugs]
    const slug = slugOfRow(row)
    return slug === undefined ? [] : [slug]
  }
  function noteRow(row: string, fiber: Fiber): void {
    const root = rowRoot(ctx, fiber)
    const item = known.get(row) ?? { root, slugs: new Set<string>() }
    if (root !== undefined) item.root = root
    known.set(row, item)
    watchdog.track(row, item.root, slugsOf(row))
  }
  function noteEntry(row: string, entry: GateEntry): void {
    const root = entryRoot(ctx, entry as unknown as RowView)
    const item = known.get(row) ?? { root, slugs: new Set<string>() }
    if (root !== undefined) item.root = root
    known.set(row, item)
    watchdog.track(row, item.root, slugsOf(row))
  }

  function disposerHung(row: string, fiber: Fiber, label: string): void {
    expired.add(fiber)
    if (crashed) return
    const root = known.get(row)?.root ?? null
    const reason = `quarantined: a disposer of the row ${rowId(row)} did not end in ${String(DISPOSER_LIMIT_MS)} ms (${label})`.slice(0, 500)
    quarantine.set(row, { row, slugs: slugsOf(row), reason, at: Date.now(), root, hash: root === null ? null : packageHash(root) })
    writeJsonSync(quarantineFile(), [...quarantine.values()])
    ctx.logger.error(`widgets: ${reason}`)
  }
  function limitDisposers(fiber: Fiber, row: string): void {
    if (!(DISPOSER_LIMIT_FIELD in fiber)) {
      ctx.logger.error(`widgets: the Cordis fiber of ${row} has no field ${DISPOSER_LIMIT_FIELD}, so its disposers have no time limit (safe_host.hmr)`)
      return
    }
    fiber.disposerLimit = (task, dispose) => {
      if (task === undefined) return task
      const label = (dispose as unknown as { [key: symbol]: { label?: unknown } | undefined })[EFFECT_META]?.label
      let timer: ReturnType<typeof setTimeout> | undefined
      return Promise.race([
        Promise.resolve(task).finally(() => { clearTimeout(timer) }),
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            disposerHung(row, fiber, typeof label === 'string' ? label : 'anonymous')
            resolve()
          }, DISPOSER_LIMIT_MS)
        }),
      ])
    }
    limitedFibers.add(fiber)
  }
  const thrown = new Map<Fiber, () => Promise<void>>()
  function endFailed(fiber: Fiber): void {
    const dispose = thrown.get(fiber)
    if (dispose === undefined) return
    thrown.delete(fiber)
    dispose().catch((error: unknown) => { ctx.logger.warn(`widgets: a failed entry did not end: ${String(error)}`) })
  }
  function showFailed(row: string, fiber: Fiber, error: unknown): void {
    host.failed(row)
    if ((error as { code?: unknown } | null)?.code === 'safe-mode') return
    const slugs = slugsOf(row)
    if (slugs.length === 0) return
    const reason = `the code of the row ${rowId(row)} threw: ${errorInfo(error).message}`.slice(0, 500)
    try {
      endFailed(fiber)
      thrown.set(fiber, host.hold(slugs, row, reason, fiber))
    } catch (failure) {
      ctx.logger.warn(`widgets: the failed slugs of the row ${row} do not show: ${String(failure)}`)
    }
  }

  type Runner = { execute: (this: Fiber) => unknown }
  const originals = new Map<Runner, Runner['execute']>()
  function wrap(fiber: Fiber): void {
    if ((fiber as { uid?: unknown }).uid === null) endFailed(fiber)
    const row = ownRow(fiber)
    const runner = (fiber as unknown as { _runner?: Runner })._runner
    if (row === undefined || runner === undefined || originals.has(runner)) return
    limitDisposers(fiber, row)
    const execute = runner.execute
    originals.set(runner, execute)
    runner.execute = function (this: Fiber) {
      endFailed(this)
      const item = held(row)
      if (item !== undefined) {
        ctx.logger.warn(`widgets: the row ${row} is quarantined: ${item.reason}`)
        return host.hold(item.slugs, row, item.reason, this)
      }
      const data = dataHeld(row)
      if (data !== undefined) return host.hold([data.slug], row, data.reason, this)
      if (isGateStub(this.runtime?.callback)) return execute.call(this)
      noteRow(row, this)
      const failed = (error: unknown): never => {
        showFailed(row, this, error)
        throw error
      }
      let effect: unknown
      try {
        effect = runAs(row, () => execute.call(this))
      } catch (error) {
        failed(error)
      }
      const promised = effect !== null && typeof effect === 'object' && 'then' in effect && typeof effect.then === 'function'
      if (!quarantine.has(row) && installing.size === 0) {
        return promised ? (effect as PromiseLike<unknown>).then(undefined, failed) : effect
      }
      if (promised) {
        return (effect as PromiseLike<unknown>).then((value) => {
          loaded(row)
          return value
        }, failed)
      }
      loaded(row)
      return effect
    }
  }
  ctx.effect(() => () => {
    for (const [runner, execute] of originals) runner.execute = execute
    originals.clear()
    for (const fiber of limitedFibers) fiber.disposerLimit = undefined
    limitedFibers.clear()
    thrown.clear()
  }, 'widgets: restore the fiber runners')
  for (const runtime of ctx.registry.values()) for (const fiber of runtime.fibers) wrap(fiber)
  ctx.on('internal/plugin', wrap)

  let rewrapping = false
  ctx.on('internal/listener', function (this: Context, name: string | symbol, listener: (...args: unknown[]) => unknown, options: unknown) {
    if (rewrapping || (typeof name === 'string' && name.startsWith('internal/'))) return
    const row = widgetRow(this.fiber)
    if (row === undefined) return
    const inner = listener
    const wrapped = function (this: unknown, ...args: unknown[]): unknown {
      return runAs(row, () => inner.apply(this, args))
    }
    rewrapping = true
    try {
      return (this as unknown as { on(name: string | symbol, listener: unknown, options: unknown): () => boolean }).on(name, wrapped, options)
    } finally {
      rewrapping = false
    }
  })

  function stackBlame(stack: string): string | undefined {
    if (stack === '') return undefined
    for (const [row, item] of known) {
      if (item.root === undefined) continue
      if (stack.includes(item.root + sep) || stack.includes(pathToFileURL(item.root).href + '/')) return row
    }
    return undefined
  }

  function claim(error: unknown, event: CrashRecord['event']): number {
    crashed = true
    watchdog.crashing()
    try {
      const info = errorInfo(error)
      const store = blameStore.getStore()
      const stack = store === undefined ? stackBlame(info.stack) : undefined
      const row = store ?? stack ?? null
      const root = (row === null ? undefined : known.get(row)?.root) ?? null
      const crash: CrashRecord = {
        row,
        slugs: row === null ? [] : slugsOf(row),
        error: info,
        at: Date.now(),
        event,
        method: store !== undefined ? 'store' : stack !== undefined ? 'stack' : null,
        root,
        hash: root === null ? null : packageHash(root),
        pid: process.pid,
        applied: false,
      }
      writeJsonSync(crashFile(), crash)
      process.stderr.write(`berberine: ${event} blamed on ${row ?? 'no widget'} (${crash.method ?? 'none'}); the host disposes its plugins and exits\n`)
    } catch (failure) {
      process.stderr.write(`berberine: the crash record was not written: ${String(failure)}\n`)
    }
    return CRASH_DISPOSE_LIMIT_MS
  }
  ctx.effect(() => {
    const registry = globalThis as { [key: symbol]: Set<typeof claim> | undefined }
    const hooks = (registry[FATAL_HOOKS] ??= new Set())
    hooks.add(claim)
    return () => { hooks.delete(claim) }
  }, 'widgets: the crash claimer')

  ctx.effect(() => openAgentGate({
    async held(entry) {
      await host.dataRead
      return held(entry.id)?.reason ?? dataHeld(entry.id)?.reason
    },
    run(entry, load) {
      const row = entry.id
      noteEntry(row, entry)
      return blameStore.run(row, load)
    },
    refused(entries) {
      host.refused(entries.map((entry) => ({ row: entry.id, slugs: slugsOf(entry.id) })))
    },
  }), 'widgets: the agent-row gate')

  return {
    track(row, root, slug) {
      const item = known.get(row) ?? { root, slugs: new Set<string>() }
      item.root ??= root
      item.slugs.add(slug)
      known.set(row, item)
      watchdog.track(row, item.root, [...item.slugs])
    },
    held: (row) => held(row)?.reason,
    holdLift(slug) {
      installing.add(slug)
    },
    settleLift(slug, ok) {
      installing.delete(slug)
      for (const row of [...pending]) {
        const item = quarantine.get(row)
        if (item !== undefined && !ofSlug(row, item, slug)) continue
        pending.delete(row)
        if (ok && item !== undefined && (item.root === null || item.hash === null || packageHash(item.root) !== item.hash)) lift(row)
      }
    },
  }
}
