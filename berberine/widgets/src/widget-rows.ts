/**
 * The status of each widget that the profile has, and the change of its plugin rows (`widget_reach.list`,
 * `widget_reach.turn_on`). The panel (`@berberine/widget-main`) and the MCP tools (`@berberine/mcp`) both read the status
 * from the service `widgetRows`, so they can not disagree.
 *
 * It reads the Loader entries of widget rows, with no package metadata (`main_widget.refresh.rows`), and joins them with
 * the entries of the runtime.
 * @module @berberine/widgets/widget-rows
 */
import { Service, type Context } from '@deepseek-ai/cordis'
import type { ChangeResult, PluginEntryId } from '@deepseek-ai/dsh-plugin-manager'
import type { RegisteredRows, WidgetSummary } from './index.ts'
import { runtimeEnding } from './host-stop.ts'
import { hostCrashing, isAgentRow, rowId, runningRow, slugOfRow } from './isolation.ts'
import { serviceObject } from './service-object.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The status and the plugin rows of each widget. Only host code uses it. */
    widgetRows: WidgetRowsService
  }
}

/** The status of one widget, as the Widgets tab and `widget_list` show it. */
export type WidgetStatus =
  | { kind: 'live' }
  /** Quarantined after a crash (`widget_phase2.isolation.blame`), or its row did not register the widget. */
  | { kind: 'failed', reason: string }
  | { kind: 'safe-mode', message: string }
  /** The operator turned each plugin row of the widget off. */
  | { kind: 'turned-off' }

/** One Loader entry of widget code. */
export interface WidgetPluginRow {
  /** The Loader entry id, as the plugin manager names the row. */
  entryId: PluginEntryId
  /** The row id, without the ids of its groups. */
  id: string
  /** The package name. */
  moduleName: string
  enabled: boolean
  /** The phase of the fiber, or null when the entry has no fiber: it is off, or it waits for a service. */
  fiberPhase: 'pending' | 'loading' | 'active' | 'failed' | 'unloading' | null
  /** The error of a failed fiber. */
  diagnostic?: string
}

/** One widget of the profile: an entry of the runtime, a widget row, or both. */
export interface WidgetStanding {
  slug: string
  status: WidgetStatus
  /** The entry of the runtime. Absent for a widget that is turned off, and for a row that did not register. */
  summary?: WidgetSummary
  /** An agent widget can have two rows during a replace (`widget_fv.replace`). */
  rows: WidgetPluginRow[]
  /** True when a row is the row of an agent bundle. */
  agent: boolean
  /** True when each row is off. In safe mode, the status of such an agent widget can stay `safe-mode`. */
  turnedOff: boolean
}

/** One row that `setEnabled` changed. */
export interface WidgetRowChange {
  id: string
  application: ChangeResult['application']
}

/** Why a widget that is off can not start in this Host start. */
export interface StartRefusal {
  code: 'safe-mode' | 'widget-failed'
  message: string
}

/** A refusal of {@link WidgetRowsService.setEnabled}. Other packages read it by shape: they import only its type. */
export class WidgetRowsError extends Error {
  constructor(readonly code: 'unavailable' | 'no-row' | 'change-failed', message: string, readonly diagnostics: string[] = []) {
    super(message)
    this.name = 'WidgetRowsError'
  }
}

/** What the service reads of the runtime. */
export interface WidgetRowsSource {
  list(): WidgetSummary[]
  rowsOf(slug: string): RegisteredRows
  /** Whether this Host start is in safe mode. */
  safeMode: boolean
  /** The reason when the row is quarantined with the files that it has now. */
  held(row: string): string | undefined
}

/** The slug of the main widget. No list names it. */
const MAIN_SLUG = 'main'
/** The phase of each Cordis fiber state, as `readPluginInventory` of DSH names it. A disposed fiber has none. */
const FIBER_PHASES: readonly WidgetPluginRow['fiberPhase'][] = ['pending', 'loading', 'active', 'failed', null, 'unloading']

/** The status from the entry of the runtime and the rows of one widget. */
function statusOf(slug: string, summary: WidgetSummary | undefined, rows: readonly WidgetPluginRow[], turnedOff: boolean): WidgetStatus {
  if (summary?.off !== undefined) return { kind: 'safe-mode', message: summary.off.message }
  if (summary?.failed !== undefined) return { kind: 'failed', reason: summary.failed }
  if (summary !== undefined) return { kind: 'live' }
  if (turnedOff) return { kind: 'turned-off' }
  // A row that is on and has no entry: its plugin body failed, or it waits for a service.
  return { kind: 'failed', reason: rows.filter((row) => row.enabled).map((row) => row.diagnostic ?? `the row ${row.id} is ${row.fiberPhase ?? 'not running'} and did not register ${slug}`).join('; ') }
}

/** The body of {@link WidgetRowsService}, with no guard. No property of the service gives it. */
class Rows {
  /**
   * fanout_query_blocks_writes: the rows, cached, so a query after each state write does not read the Loader. A change of
   * the plugin manager or of a fiber state drops the cache, and so does a new set of live slugs.
   */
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
    const manager = this.host.get('pluginManager')
    if (manager === undefined) throw new WidgetRowsError('unavailable', 'this host has no plugin manager')
    const targets = this.rowsOfSlug(slug, await this.readRows()).filter((row) => row.enabled !== enabled)
    if (targets.length === 0) throw new WidgetRowsError('no-row', `no plugin row of ${slug} is ${enabled ? 'off' : 'on'}`)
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

  /** The rows of `slug`: the rows that registered it, and the rows whose row id names it. */
  private rowsOfSlug(slug: string, rows: readonly WidgetPluginRow[]): WidgetPluginRow[] {
    const registered = new Set<string>(Object.values(this.source.rowsOf(slug)))
    return rows.filter((row) => registered.has(row.entryId) || slugOfRow(row.id) === slug)
  }

  private cachedRows(key: string): Promise<WidgetPluginRow[]> {
    const { cache } = this
    if (cache.entry?.key === key) return cache.entry.rows
    const entry = { key, rows: this.readRows() }
    cache.entry = entry
    // A failed read is not kept: the next call reads again.
    entry.rows.catch(() => { if (cache.entry === entry) cache.entry = undefined })
    return entry.rows
  }

  /**
   * main_widget.refresh.rows: the plugin rows of widget code, or none when the host has no plugin manager. It reads the
   * Loader entries as `readPluginInventory` of DSH does. `listPlugins()` reads the package metadata of each of about 230
   * rows, and no caller shows it.
   */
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

/** as_host_guard_bypass: the body of each service, by the service object. Only {@link rowsFor} reads it. */
const bodies = new WeakMap<object, Rows>()

/** The body of `service` for host code. @throws {Error} when widget code runs. */
function rowsFor(service: WidgetRowsService): Rows {
  const row = runningRow()
  if (row !== undefined) throw new Error(`widgets: the widget row ${row} can not use the plugin rows of the widgets`)
  const body = bodies.get(serviceObject(service))
  if (body === undefined) throw new Error('widgets: the service has no plugin rows')
  return body
}

/**
 * Host code only: the calls come from the MCP tools, and from `main` through `widgetRecords.asHost`. Widget code gets an
 * error, as from the install records.
 */
export class WidgetRowsService extends Service {
  constructor(ctx: Context, source: WidgetRowsSource) {
    super(ctx, 'widgetRows')
    bodies.set(this, new Rows(ctx, source))
  }

  /**
   * False while the host starts, stops, or ends after a crash. Then {@link standings} can miss widgets: a slug that it does
   * not give can be installed.
   */
  readable(): boolean {
    return rowsFor(this).readable()
  }

  /** Each widget of the profile, in the order of its slug, with no `main`. See {@link readable}. */
  async standings(): Promise<WidgetStanding[]> {
    return rowsFor(this).standings()
  }

  /**
   * Set each row of `slug` that is not `enabled` to `enabled` with the plugin manager. Run it in the queue of the
   * installer (`widgetInstaller.turn`), which also keeps the choice across Host starts: it reads the rows at its turn.
   * @throws {WidgetRowsError} `no-row` when no row has the other state, `change-failed`, or `unavailable`.
   */
  async setEnabled(slug: string, enabled: boolean): Promise<WidgetRowChange[]> {
    return rowsFor(this).setEnabled(slug, enabled)
  }

  /** Why a Turn on of `standing`, a widget that is off, can not make it live: safe mode, or a quarantine of one of its rows. */
  startRefusal(standing: WidgetStanding): StartRefusal | undefined {
    return rowsFor(this).startRefusal(standing)
  }
}
