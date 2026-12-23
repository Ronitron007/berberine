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

export const TURN_ON_DESCRIPTION = 'Turn on a widget that widget_list gives with the status off. Do this only when the request of the user needs this widget, and then tell the user that you turned it on. It answers when the widget runs, with its row of widget_list. The state is the one from before, and the widget stays on after a restart. Its window comes back as it was: a minimised window stays in the dock, and window_set with minimised false opens it. For a widget that is on already, nothing changes. No tool turns a widget off: only the user does.'

/** The next step of `widget-off`: the tool, or the panel when the mode `window` is off. */
const TURN_ON_STEP = 'The widget is installed, and it is turned off. When the request of the user needs it, call widget_turn_on with this slug, tell the user that you turned it on, and call this tool again.'
export const PANEL_STEP = 'The widget is installed, and it is turned off. Tell the user: the berberine panel can turn it on. Do not retry until the user did.'
/** The next step for a widget whose row is on and that does not run. */
const NOT_LIVE_STEP = 'The plugin row of the widget is on, but the widget does not run. Do not retry in a loop. Fix its files and call widget_reload, or tell the user the message.'

/** A refusal of this module, with its own next step when the entry of the error code does not fit. */
export class ReachError extends Error {
  constructor(readonly code: 'unknown-widget' | 'widget-off' | 'widget-failed' | 'safe-mode', message: string, readonly nextStep?: string) {
    super(message)
    this.name = 'ReachError'
  }
}

/** True for the errors that a slug with no live widget gets: the runtime does not know if the profile has it. */
const isMissing = (error: unknown): boolean => error instanceof Error && 'code' in error && (error.code === 'unknown-widget' || error.code === 'no-window')

const isNoRow = (error: unknown): boolean => error instanceof Error && error.name === 'WidgetRowsError' && (error as WidgetRowsError).code === 'no-row'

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
  /** Turn on `slug` and wait until it is live. @throws {ReachError} a refusal, which changes nothing, or the reason that it is not live. */
  turnOn(slug: string): Promise<ListRow>
  /** The error `widget-off` in place of `error`, when `error` says that `slug` is missing and the user turned it off. */
  explain(slug: string | undefined, error: unknown): Promise<unknown>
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

  return {
    async list() {
      // The cursor comes first: a change during the reads below is after it.
      const cursor = widgets.cursor()
      const standings = await widgetRows.standings()
      const silent = standings.filter((standing) => standing.status.kind !== 'live').map((standing) => standing.slug)
      const stored: ReadonlyMap<string, StoredLines> = silent.length === 0 || ctx.get('widgetInstaller') === undefined ? new Map() : await installer().stored(silent)
      return { cursor, widgets: onFirst(standings.map((standing) => listRow(standing, stored.get(standing.slug), deps))) }
    },

    async turnOn(slug) {
      const standing = await settled(slug)
      if (standing?.status.kind !== 'turned-off') return liveRow(slug, standing)
      const refusal = widgetRows.startRefusal(standing)
      if (refusal !== undefined) throw new ReachError(refusal.code, refusal.message)
      try {
        // main_widget.widgets: the path of Turn on in the panel. It ends the stored Turn off, so the widget stays on.
        await installer().turn(slug, false, () => widgetRows.setEnabled(slug, true))
      } catch (error) {
        // Another Turn on ran first in the queue, or the widget went away: the standing below tells which.
        if (!isNoRow(error)) throw error
      }
      return liveRow(slug, await settled(slug))
    },

    async explain(slug, error) {
      if (slug === undefined || !isMissing(error) || (await standingOf(slug))?.status.kind !== 'turned-off') return error
      const { on } = await readSettings(settingsFile)
      return new ReachError('widget-off', `${slug} is turned off`, on.window ? TURN_ON_STEP : PANEL_STEP)
    },
  }
}
