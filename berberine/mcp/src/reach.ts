/**
 * How an agent reaches a widget that does not run (`widget_reach`): the answer of `widget_list`, the tool
 * `widget_turn_on`, and the error `widget-off`. The status and the change of the plugin rows come from the service
 * `widgetRows` of `@berberine/widgets`, which the panel uses too.
 * @module @berberine/mcp/reach
 */
import { existsSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import type { WidgetRowsError, WidgetStanding } from '@berberine/widgets'
import type { WidgetInstaller } from './creation.ts'
import { listRow, onFirst, type ListDeps, type ListRow, type StoredLines } from './list-answer.ts'
import { readSettings } from './settings-service.ts'

/** The time that `widget_turn_on` waits for the widget to be live, as an install does. */
const LIVE_WAIT_MS = 5_000
const LIVE_POLL_MS = 100
/**
 * The time limit of a whole `widget_turn_on`: its wait in the queue of the installer, the start of the widget, and the
 * wait until it is live. The start of a widget has no limit of its own. It is below the 60 s after which an MCP client
 * ends a call.
 */
export const TURN_ON_LIMIT_MS = 20_000

export const TURN_ON_DESCRIPTION = 'Turn on a widget that widget_list gives with the status off. Do this only when the request of the user needs this widget, and then tell the user that you turned it on. It answers when the widget runs, with its row of widget_list. The state is the one from before, and the widget stays on after a restart. Its window comes back as it was: a minimised window stays in the dock, and window_set with minimised false opens it. For a widget that is on already, nothing changes. No tool turns a widget off: only the user does.'

/** The next step of `widget-off`: the tool, or the panel when the mode `window` is off. */
const TURN_ON_STEP = 'The widget is installed, and it is turned off. When the request of the user needs it, call widget_turn_on with this slug, tell the user that you turned it on, and call this tool again.'
export const PANEL_STEP = 'The widget is installed, and it is turned off. Tell the user: the berberine panel can turn it on. Do not retry until the user did.'
/** agent_fixes.errors: the next step of `widget-failed` for a widget with a folder of files. */
const FIX_STEP = 'The widget does not run. Do not retry before a change. Fix the files in the folder source as the message says, then call widget_reload with this slug.'
/** The next step of `widget-failed` when the mode `create` is off, so no tool can load a fixed file. */
const NO_CREATE_STEP = 'The widget does not run, and the mode create is off, so you can not change the widget. Do not retry. Tell the user the message.'
/** The next step for a widget whose start did not end. It names no tool that waits behind the start, such as widget_reload. */
const STARTING_STEP = 'The widget is installed: do not make a new one. Its start did not end yet. Call widget_list in a few seconds: with the status on, call this tool again. When it does not get on, tell the user that the widget does not finish its start, with the reason in failed of widget_list.'

/** The next step for a widget that did not start. The Turn on stays, so the next version comes up on. */
const NOT_STARTED_STEP = 'Read the reason in the message. Fix the source of the widget, then call widget_reload, or widget_install with its folder: the new version comes up on. Do not call widget_turn_on again for the same files. When you can not fix it, tell the user the message.'
/** The next step after {@link TURN_ON_LIMIT_MS}. */
const STILL_STARTING_STEP = 'The Turn on goes on in the host. Do not call widget_turn_on again. Call widget_list in a few seconds: with the status on, the widget runs. Until its start ends, the status is off or failed. When it does not get on, tell the user that the widget does not finish its start.'

/** The next step while the host can not read the plugin rows. */
const RESTARTING_STEP = 'The host of berberine starts or restarts, so the status of the widgets is not known now. This does not mean that a widget does not exist: do not make a new one. Call widget_list in a few seconds and read the status. A widget that crashed the host then has the status failed with the reason.'

/** A refusal with its own next step, when the entry of the error code does not fit, and with the fields that it adds to the error. */
export class ReachError extends Error {
  constructor(readonly code: 'unknown-widget' | 'widget-off' | 'widget-failed' | 'safe-mode' | 'timeout' | 'server-stopped' | 'unknown-action' | 'invalid-args', message: string, readonly nextStep?: string, readonly detail: { args?: unknown, source?: string } = {}) {
    super(message)
    this.name = 'ReachError'
  }
}

/** The code of an error of the runtime or of this package. */
const codeOf = (error: unknown): unknown => error instanceof Error && 'code' in error ? error.code : undefined

/** `error` when the service `widgetRows` threw it. This package imports only the type of the class. */
export const rowsError = (error: unknown): WidgetRowsError | undefined => error instanceof Error && error.name === 'WidgetRowsError' ? error as WidgetRowsError : undefined

/** True while a row that is on can still register its widget: no row failed, and the runtime has no entry yet. */
const isStarting = ({ status, summary, rows }: WidgetStanding): boolean => status.kind === 'failed' && summary === undefined && !rows.some((row) => row.fiberPhase === 'failed')

/** True while the start of the widget did not end: a row that is on is not active yet. An active row with no entry ended its start and did not register. */
const isComing = (standing: WidgetStanding): boolean => isStarting(standing) && standing.rows.some((row) => row.enabled && row.fiberPhase !== 'active')

/** True while the code of the widget still runs its start. A reload or an install then waits behind it, with no limit. */
const isLoading = ({ summary, rows }: WidgetStanding): boolean => summary === undefined && rows.some((row) => row.fiberPhase === 'loading')

const restarting = (): ReachError => new ReachError('server-stopped', 'the host starts, stops, or restarts, so it can not read the widgets of the profile now', RESTARTING_STEP)

/** The slug in the input of a tool, or undefined for a tool with no slug. */
export function slugOf(input: unknown): string | undefined {
  return typeof input === 'object' && input !== null && 'slug' in input && typeof input.slug === 'string' ? input.slug : undefined
}

/** What the tools use. */
export interface Reach {
  /** The answer of `widget_list`. */
  list(): Promise<{ cursor: string, widgets: ListRow[] }>
  /** Turn on `slug` and wait until it is live. @throws {ReachError} a refusal, which changes nothing, the reason that it is not live, or `timeout`. */
  turnOn(slug: string): Promise<ListRow>
  /**
   * What `error` means for `slug`. When it says that the slug is missing, the status of the widget gives the error, such as
   * `widget-off`, and `unknown-widget` names the widgets that exist. `widget-failed` gets the folder of the files. It is
   * `server-stopped` when the host can not tell now. It gives the error and does not throw.
   */
  explain(slug: string | undefined, error: unknown): Promise<unknown>
}

/** The result of `work`, the Turn on of `slug`, or `timeout` after {@link TURN_ON_LIMIT_MS}. The work goes on behind that answer. */
async function limited<T>(slug: string, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new ReachError('timeout', `the Turn on of ${slug} did not end in ${String(TURN_ON_LIMIT_MS)} ms: the start of the widget, or a change of another widget before it, still runs`, STILL_STARTING_STEP))
    }, TURN_ON_LIMIT_MS)
  })
  try {
    return await Promise.race([work, limit])
  } finally {
    clearTimeout(timer)
  }
}

/** The title and the `about` line that the installer stored for each of `slugs`. When it can not read them, the list keeps the slug as the title. */
async function storedLines(ctx: Context, installer: () => WidgetInstaller, slugs: readonly string[]): Promise<ReadonlyMap<string, StoredLines>> {
  if (slugs.length === 0 || ctx.get('widgetInstaller') === undefined) return new Map()
  try {
    return await installer().stored(slugs)
  } catch (error) {
    ctx.logger.warn('mcp: widget_list gives no stored titles, because the installer could not read them', error)
    return new Map()
  }
}

type WidgetRows = Context['widgetRows']

/** Each widget of the profile. @throws {ReachError} `server-stopped` when the host can not read each of them: a missing slug is then not an unknown widget. */
async function readStandings(widgetRows: WidgetRows): Promise<WidgetStanding[]> {
  const standings = widgetRows.readable() ? await widgetRows.standings() : undefined
  if (standings === undefined || !widgetRows.readable()) throw restarting()
  return standings
}

/** The result of `work`. An error that comes while the host ends says nothing about the widget, so it becomes `server-stopped`. */
async function whileReadable<T>(widgetRows: WidgetRows, work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    throw widgetRows.readable() ? error : restarting()
  }
}

/** The row of a live widget, or the error for each other status. */
function liveRow(slug: string, standing: WidgetStanding | undefined, deps: ListDeps): ListRow {
  if (standing === undefined) throw new ReachError('unknown-widget', `no widget ${JSON.stringify(slug)}`)
  const { status } = standing
  switch (status.kind) {
    case 'live': return listRow(standing, undefined, deps)
    case 'safe-mode': throw new ReachError('safe-mode', status.message)
    case 'turned-off': throw new ReachError('widget-off', `${slug} is turned off`, TURN_ON_STEP)
    case 'failed':
      if (isLoading(standing)) throw new ReachError('timeout', `the start of ${slug} still runs`, STILL_STARTING_STEP)
      throw new ReachError('widget-failed', `${slug} failed: ${status.reason}`)
  }
}

/** What {@link createExplain} reads of the host. */
export interface ExplainDeps {
  standings(): Promise<WidgetStanding[]>
  /** The source folder of an agent widget, as its install recorded it. The folder can be gone. */
  source(slug: string): Promise<string | undefined>
  settingsFile: string
}

/** {@link Reach.explain} for one host. */
export function createExplain(deps: ExplainDeps): Reach['explain'] {
  /** agent_fixes.errors: `widget-failed` with the folder of the widget, when it exists, and a next step that can work. */
  async function failed(slug: string, message: string): Promise<ReachError> {
    const source = await deps.source(slug).catch(() => undefined) // ignore-error: a profile that does not read gives no folder, and the message stays
    if (source === undefined || !existsSync(source)) return new ReachError('widget-failed', message)
    const { on } = await readSettings(deps.settingsFile)
    return new ReachError('widget-failed', message, on.create ? FIX_STEP : NO_CREATE_STEP, { source })
  }

  return async (slug, error) => {
    const code = codeOf(error)
    // An error with its own next step already says what to do.
    if (slug === undefined || (error instanceof ReachError && error.nextStep !== undefined)) return error
    if (code === 'widget-failed' && error instanceof Error) return failed(slug, error.message)
    if (code !== 'unknown-widget' && code !== 'no-window') return error
    let standings: WidgetStanding[]
    try {
      standings = await deps.standings()
    } catch (failure) {
      return failure
    }
    const standing = standings.find((item) => item.slug === slug)
    const status = standing?.status
    if (status?.kind === 'turned-off') {
      const { on } = await readSettings(deps.settingsFile)
      return new ReachError('widget-off', `${slug} is turned off`, on.window ? TURN_ON_STEP : PANEL_STEP)
    }
    if (standing !== undefined && status?.kind === 'failed' && isComing(standing)) return new ReachError('timeout', `the start of ${slug} did not end yet: ${status.reason}`, STARTING_STEP)
    if (code === 'no-window') return error
    if (status === undefined) return new ReachError('unknown-widget', `no widget ${JSON.stringify(slug)}; the widgets are ${standings.map((item) => item.slug).join(', ') || 'none'}`)
    if (status.kind === 'safe-mode') return new ReachError('safe-mode', status.message)
    if (status.kind !== 'failed') return error
    return failed(slug, `${slug} failed: ${status.reason}`)
  }
}

/**
 * @param installer - gives the installer, or throws when the host has none.
 * @param settingsFile - the settings of the modes, read at each use.
 */
export function createReach(ctx: Context, installer: () => WidgetInstaller, settingsFile: string): Reach {
  const { widgets, widgetRecords: records, widgetRows } = ctx
  const deps = {
    describe: (slug: string) => widgets.describe(slug),
    state: (slug: string) => widgets.get(slug).data,
    minimised: (slug: string) => records.windowData(slug).minimised,
  }

  const standingOf = async (slug: string): Promise<WidgetStanding | undefined> => (await readStandings(widgetRows)).find((standing) => standing.slug === slug)

  /** The standing of `slug` when its row started, or after the wait. */
  async function settled(slug: string): Promise<WidgetStanding | undefined> {
    const until = Date.now() + LIVE_WAIT_MS
    for (;;) {
      const standing = await standingOf(slug)
      if (standing === undefined || !isStarting(standing) || Date.now() >= until) return standing
      await new Promise((resolve) => { setTimeout(resolve, LIVE_POLL_MS) })
    }
  }

  /** The body of `turnOn`, with no time limit on the queue of the installer and on the start of the widget. */
  async function start(slug: string): Promise<ListRow> {
    const standing = await settled(slug)
    if (standing?.status.kind !== 'turned-off') return liveRow(slug, standing, deps)
    const refusal = widgetRows.startRefusal(standing)
    if (refusal !== undefined) throw new ReachError(refusal.code, refusal.message)
    let failure: WidgetRowsError | undefined
    try {
      // main_widget.widgets: the path of Turn on in the panel. It ends the stored Turn off, so the widget stays on.
      await installer().turn(slug, false, () => widgetRows.setEnabled(slug, true))
    } catch (error) {
      failure = rowsError(error)
      // no-row: another Turn on ran first in the queue, or the widget went away. The standing below tells which.
      if (failure === undefined || failure.code === 'unavailable') throw error
    }
    const after = await settled(slug)
    if (failure?.code === 'change-failed' && after !== undefined && after.status.kind !== 'live') {
      // An error of the widget itself. Without one, for example after a failed import, the plugin manager has the detail.
      const own = after.summary?.failed ?? after.rows.find((row) => row.diagnostic !== undefined)?.diagnostic
      const reason = own ?? [failure.message, ...failure.diagnostics].join('; ')
      throw new ReachError('widget-failed', `${slug} did not start: ${reason}`, NOT_STARTED_STEP)
    }
    return liveRow(slug, after, deps)
  }

  return {
    list: () => whileReadable(widgetRows, async () => {
      // The cursor comes first: a change during the reads below is after it.
      const cursor = widgets.cursor()
      const standings = await readStandings(widgetRows)
      const silent = standings.filter((standing) => standing.status.kind !== 'live').map((standing) => standing.slug)
      const stored = await storedLines(ctx, installer, silent)
      return { cursor, widgets: onFirst(standings.map((standing) => listRow(standing, stored.get(standing.slug), deps))) }
    }),

    turnOn: (slug) => limited(slug, whileReadable(widgetRows, () => start(slug))),

    explain: createExplain({
      standings: () => whileReadable(widgetRows, () => readStandings(widgetRows)),
      source: async (slug) => ctx.get('widgetInstaller') === undefined ? undefined : installer().source(slug),
      settingsFile,
    }),
  }
}
