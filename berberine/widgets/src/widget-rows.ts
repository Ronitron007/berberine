import { Service, type Context } from '@deepseek-ai/cordis'
import type { ChangeResult, PluginEntryId } from '@deepseek-ai/dsh-plugin-manager'
import type { RegisteredRows, WidgetSummary } from './index.ts'
import { runtimeEnding } from './host-stop.ts'
import { hostCrashing, isAgentRow, rowId, runningRow, slugOfRow } from './isolation.ts'
import { serviceObject } from './service-object.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    widgetRows: WidgetRowsService
  }
}

export type WidgetStatus =
  | { kind: 'live' }
  | { kind: 'failed', reason: string, dataHeld?: true }
  | { kind: 'safe-mode', message: string }
  | { kind: 'turned-off' }

export interface WidgetPluginRow {
  entryId: PluginEntryId
  id: string
  moduleName: string
  enabled: boolean
  fiberPhase: 'pending' | 'loading' | 'active' | 'failed' | 'unloading' | null
  diagnostic?: string
}

export interface WidgetStanding {
  slug: string
  status: WidgetStatus
  summary?: WidgetSummary
  rows: WidgetPluginRow[]
  agent: boolean
  turnedOff: boolean
}

export interface WidgetRowChange {
  id: string
  application: ChangeResult['application']
}

export interface StartRefusal {
  code: 'safe-mode' | 'widget-failed'
  message: string
}

export class WidgetRowsError extends Error {
  constructor(readonly code: 'unavailable' | 'no-row' | 'change-failed', message: string, readonly diagnostics: string[] = []) {
    super(message)
    this.name = 'WidgetRowsError'
  }
}

export interface WidgetRowsSource {
  list(): WidgetSummary[]
  rowsOf(slug: string): RegisteredRows
  safeMode: boolean
  held(row: string): string | undefined
}

const MAIN_SLUG = 'main'
const FIBER_PHASES: readonly WidgetPluginRow['fiberPhase'][] = ['pending', 'loading', 'active', 'failed', null, 'unloading']

function statusOf(slug: string, summary: WidgetSummary | undefined, rows: readonly WidgetPluginRow[], turnedOff: boolean): WidgetStatus {
  if (summary?.off !== undefined) return { kind: 'safe-mode', message: summary.off.message }
  if (summary?.failed !== undefined) return { kind: 'failed', reason: summary.failed, ...(summary.dataHeld === undefined ? {} : { dataHeld: true }) }
  if (summary !== undefined) return { kind: 'live' }
  if (turnedOff) return { kind: 'turned-off' }
  return { kind: 'failed', reason: rows.filter((row) => row.enabled).map((row) => row.diagnostic ?? `the row ${row.id} is ${row.fiberPhase ?? 'not running'} and did not register ${slug}`).join('; ') }
}

class Rows {
  private readonly cache: { entry?: { key: string, rows: Promise<WidgetPluginRow[]> } | undefined } = {}

  constructor(private readonly host: Context, private readonly source: WidgetRowsSource) {
    const { cache } = this
    const forget = (): void => { cache.entry = undefined }
    host.on('plugin-manager/changed', forget)
    host.on('internal/status', forget)
  }

  readable(): boolean {
    return !hostCrashing() && !runtimeEnding(this.host.fiber) && this.host.get('pluginManager') !== undefined && this.host.get('loader') !== undefined
  }

  async standings(): Promise<WidgetStanding[]> {
    const listed = new Map(this.source.list().map((summary) => [summary.slug, summary]))
    const rows = await this.cachedRows([...listed.keys()].sort().join('\n'))
    const slugs = new Set([...listed.keys(), ...rows.flatMap((row) => slugOfRow(row.id) ?? [])])
    slugs.delete(MAIN_SLUG)
    return [...slugs].sort().map((slug): WidgetStanding => {
      const summary = listed.get(slug)
      const own = this.rowsOfSlug(slug, rows)
      const turnedOff = own.length > 0 && own.every((row) => !row.enabled)
      return { slug, status: statusOf(slug, summary, own, turnedOff), ...(summary === undefined ? {} : { summary }), rows: own, agent: own.some((row) => isAgentRow(row.id)), turnedOff }
    })
  }

  async setEnabled(slug: string, enabled: boolean): Promise<WidgetRowChange[]> {
    const targets = await this.targets(slug, !enabled)
    return this.changeRows(targets, enabled)
  }

  async restart(slug: string, prepare: () => Promise<void>): Promise<WidgetRowChange[]> {
    const work = async (): Promise<WidgetRowChange[]> => {
      const targets = await this.targets(slug, true)
      await prepare()
      const changed: WidgetRowChange[] = []
      for (const row of targets) changed.push(await this.loadAgain(row))
      return changed
    }
    const hmr = this.host.get('hmr')
    return hmr === undefined ? work() : hmr.runExclusive(work)
  }

  private async loadAgain({ entryId, id }: WidgetPluginRow): Promise<WidgetRowChange> {
    const entry = [...this.host.get('loader')?.entries() ?? []].find((one) => one.id === entryId)
    if (entry === undefined) throw new WidgetRowsError('no-row', `the plugin row ${id} is gone`)
    const old = entry.fiber
    if (old?.runtime) this.host.registry.delete(old.runtime.callback)
    await old?.await().catch((error: unknown) => { this.host.logger.warn(`widgets: the row ${id} stopped with an error: ${String(error)}`) })
    await entry.init()
    if (entry.fiber === undefined || entry.fiber === old) throw new WidgetRowsError('change-failed', `the code of the plugin row ${id} did not load`)
    await entry.fiber.await().catch((error: unknown) => { throw new WidgetRowsError('change-failed', `the plugin row ${id} did not start`, [String(error)]) })
    return { id, application: 'applied' }
  }

  private manager(): Context['pluginManager'] {
    const manager = this.host.get('pluginManager')
    if (manager === undefined) throw new WidgetRowsError('unavailable', 'this host has no plugin manager')
    return manager
  }

  private async targets(slug: string, enabled: boolean): Promise<WidgetPluginRow[]> {
    this.manager()
    const targets = this.rowsOfSlug(slug, await this.readRows()).filter((row) => row.enabled === enabled)
    if (targets.length === 0) throw new WidgetRowsError('no-row', `no plugin row of ${slug} is ${enabled ? 'on' : 'off'}`)
    return targets
  }

  private async changeRows(targets: readonly WidgetPluginRow[], enabled: boolean): Promise<WidgetRowChange[]> {
    const manager = this.manager()
    const changed: WidgetRowChange[] = []
    for (const row of targets) {
      const result = await manager.setPluginEnabled(row.entryId, enabled)
      if (result.application !== 'applied') {
        const done = changed.length === 0 ? '' : `; ${changed.map((item) => item.id).join(', ')} changed`
        throw new WidgetRowsError('change-failed', `the plugin manager did not turn ${row.id} ${enabled ? 'on' : 'off'}: ${result.application}${done}`, result.error === undefined ? [] : [JSON.stringify(result.error)])
      }
      changed.push({ id: row.id, application: result.application })
    }
    return changed
  }

  startRefusal(standing: WidgetStanding): StartRefusal | undefined {
    if (this.source.safeMode && standing.agent) return { code: 'safe-mode', message: `safe mode: only built-in widgets run in this Host start, so ${standing.slug} can not start` }
    const reason = standing.rows.map((row) => this.source.held(row.entryId)).find((held) => held !== undefined)
    return reason === undefined ? undefined : { code: 'widget-failed', message: `${standing.slug} failed: ${reason}` }
  }

  private rowsOfSlug(slug: string, rows: readonly WidgetPluginRow[]): WidgetPluginRow[] {
    const registered = new Set<string>(Object.values(this.source.rowsOf(slug)))
    return rows.filter((row) => registered.has(row.entryId) || slugOfRow(row.id) === slug)
  }

  private cachedRows(key: string): Promise<WidgetPluginRow[]> {
    const { cache } = this
    if (cache.entry?.key === key) return cache.entry.rows
    const entry = { key, rows: this.readRows() }
    cache.entry = entry
    entry.rows.catch(() => { if (cache.entry === entry) cache.entry = undefined })
    return entry.rows
  }

  private async readRows(): Promise<WidgetPluginRow[]> {
    const loader = this.host.get('loader')
    if (this.host.get('pluginManager') === undefined || loader === undefined) return []
    const out: WidgetPluginRow[] = []
    for (const entry of [...loader.entries()]) {
      if (entry.options.group || slugOfRow(entry.id) === undefined) continue
      const fiber = entry.fiber
      const fiberPhase = fiber === undefined ? null : FIBER_PHASES[fiber.state] ?? null
      let diagnostic: string | undefined
      if (fiber !== undefined && fiberPhase === 'failed') {
        try {
          await fiber.await()
        } catch (error) {
          diagnostic = error instanceof Error ? error.message : String(error)
        }
      }
      out.push({ entryId: entry.id as PluginEntryId, id: rowId(entry.id), moduleName: entry.options.name, enabled: !entry.disabled, fiberPhase, ...(diagnostic === undefined ? {} : { diagnostic }) })
    }
    return out
  }
}

const bodies = new WeakMap<object, Rows>()

function rowsFor(service: WidgetRowsService): Rows {
  const row = runningRow()
  if (row !== undefined) throw new Error(`widgets: the widget row ${row} can not use the plugin rows of the widgets`)
  const body = bodies.get(serviceObject(service))
  if (body === undefined) throw new Error('widgets: the service has no plugin rows')
  return body
}

export class WidgetRowsService extends Service {
  constructor(ctx: Context, source: WidgetRowsSource) {
    super(ctx, 'widgetRows')
    bodies.set(this, new Rows(ctx, source))
  }

  readable(): boolean {
    return rowsFor(this).readable()
  }

  async standings(): Promise<WidgetStanding[]> {
    return rowsFor(this).standings()
  }

  async setEnabled(slug: string, enabled: boolean): Promise<WidgetRowChange[]> {
    return rowsFor(this).setEnabled(slug, enabled)
  }

  async restart(slug: string, prepare: () => Promise<void>): Promise<WidgetRowChange[]> {
    return rowsFor(this).restart(slug, prepare)
  }

  startRefusal(standing: WidgetStanding): StartRefusal | undefined {
    return rowsFor(this).startRefusal(standing)
  }
}
