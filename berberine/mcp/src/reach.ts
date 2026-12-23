/**
 * How an agent reaches a widget that does not run (`widget_reach`): the answer of `widget_list`, the tool
 * `widget_turn_on`, and the error `widget-off`. The status and the change of the plugin rows come from the service
 * `widgetRows` of `@berberine/widgets`, which the panel uses too.
 * @module @berberine/mcp/reach
 */
import type { Context } from '@deepseek-ai/cordis'
import type { WidgetRowsError, WidgetStanding } from '@berberine/widgets'
import type { WidgetInstaller } from './creation.ts'
import { listRow, onFirst, type ListRow, type StoredLines } from './list-answer.ts'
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
/** The next step for a widget whose row is on and that does not run. */
const NOT_LIVE_STEP = 'The plugin row of the widget is on, but the widget does not run. Do not retry in a loop. Fix its files and call widget_reload, or tell the user the message.'

/** The next step for a widget that did not start. The Turn on stays, so the next version comes up on. */
const NOT_STARTED_STEP = 'Read the reason in the message. Fix the source of the widget, then call widget_reload, or widget_install with its folder: the new version comes up on. Do not call widget_turn_on again for the same files. When you can not fix it, tell the user the message.'
/** The next step after {@link TURN_ON_LIMIT_MS}. */
const STILL_STARTING_STEP = 'The Turn on goes on in the host. Do not call widget_turn_on again. Call widget_list in a few seconds: with the status on, the widget runs. Until its start ends, the status is off or failed. When it does not get on, tell the user that the widget does not finish its start.'

/** A refusal of this module, with its own next step when the entry of the error code does not fit. */
export class ReachError extends Error {
  constructor(readonly code: 'unknown-widget' | 'widget-off' | 'widget-failed' | 'safe-mode' | 'timeout', message: string, readonly nextStep?: string) {
    super(message)
    this.name = 'ReachError'
  }
}

/** True for the errors that a slug with no live widget gets: the runtime does not know if the profile has it. */
const isMissing = (error: unknown): boolean => error instanceof Error && 'code' in error && (error.code === 'unknown-widget' || error.code === 'no-window')

/** `error` when the service `widgetRows` threw it. This package imports only the type of the class. */
export const rowsError = (error: unknown): WidgetRowsError | undefined => error instanceof Error && error.name === 'WidgetRowsError' ? error as WidgetRowsError : undefined

/** True while a row that is on can still register its widget: no row failed, and the runtime has no entry yet. */
const isStarting = ({ status, summary, rows }: WidgetStanding): boolean => status.kind === 'failed' && summary === undefined && !rows.some((row) => row.fiberPhase === 'failed')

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
  /** The error `widget-off` in place of `error`, when `error` says that `slug` is missing and the user turned it off. */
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

  const standingOf = async (slug: string): Promise<WidgetStanding | undefined> => (await widgetRows.standings()).find((standing) => standing.slug === slug)

  /** The standing of `slug` when its row started, or after the wait. */
  async function settled(slug: string): Promise<WidgetStanding | undefined> {
    const until = Date.now() + LIVE_WAIT_MS
    for (;;) {
      const standing = await standingOf(slug)
      if (standing === undefined || !isStarting(standing) || Date.now() >= until) return standing
      await new Promise((resolve) => { setTimeout(resolve, LIVE_POLL_MS) })
    }
  }

  /** The row of a live widget, or the error for each other status. */
  function liveRow(slug: string, standing: WidgetStanding | undefined): ListRow {
    if (standing === undefined) throw new ReachError('unknown-widget', `no widget ${JSON.stringify(slug)}`)
    const { status, summary } = standing
    switch (status.kind) {
      case 'live': return listRow(standing, undefined, deps)
      case 'safe-mode': throw new ReachError('safe-mode', status.message)
      case 'turned-off': throw new ReachError('widget-off', `${slug} is turned off`, TURN_ON_STEP)
      case 'failed': throw new ReachError('widget-failed', `${slug} failed: ${status.reason}`, summary === undefined ? NOT_LIVE_STEP : undefined)
    }
  }

  /** The body of `turnOn`, with no time limit on the queue of the installer and on the start of the widget. */
  async function start(slug: string): Promise<ListRow> {
    const standing = await settled(slug)
    if (standing?.status.kind !== 'turned-off') return liveRow(slug, standing)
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
    return liveRow(slug, after)
  }

  return {
    async list() {
      // The cursor comes first: a change during the reads below is after it.
      const cursor = widgets.cursor()
      const standings = await widgetRows.standings()
      const silent = standings.filter((standing) => standing.status.kind !== 'live').map((standing) => standing.slug)
      const stored = await storedLines(ctx, installer, silent)
      return { cursor, widgets: onFirst(standings.map((standing) => listRow(standing, stored.get(standing.slug), deps))) }
    },

    turnOn: (slug) => limited(slug, start(slug)),

    async explain(slug, error) {
      if (slug === undefined || !isMissing(error) || (await standingOf(slug))?.status.kind !== 'turned-off') return error
      const { on } = await readSettings(settingsFile)
      return new ReachError('widget-off', `${slug} is turned off`, on.window ? TURN_ON_STEP : PANEL_STEP)
    },
  }
}
