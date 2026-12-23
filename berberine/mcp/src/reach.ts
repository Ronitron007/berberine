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
import { listRow, onFirst, type ListRow, type StoredLines } from './list-answer.ts'
import { readSettings } from './settings-service.ts'

/** The time that `widget_turn_on` waits for the widget to be live, as an install does. */
const LIVE_WAIT_MS = 5_000
const LIVE_POLL_MS = 100

export const TURN_ON_DESCRIPTION = 'Turn on a widget that widget_list gives with the status off. Do this only when the request of the user needs this widget, and then tell the user that you turned it on. It answers when the widget runs, with its row of widget_list. The state is the one from before, and the widget stays on after a restart. Its window comes back as it was: a minimised window stays in the dock, and window_set with minimised false opens it. For a widget that is on already, nothing changes. No tool turns a widget off: only the user does.'

/** The next step of `widget-off`: the tool, or the panel when the mode `window` is off. */
const TURN_ON_STEP = 'The widget is installed, and it is turned off. When the request of the user needs it, call widget_turn_on with this slug, tell the user that you turned it on, and call this tool again.'
export const PANEL_STEP = 'The widget is installed, and it is turned off. Tell the user: the berberine panel can turn it on. Do not retry until the user did.'
/** agent_fixes.errors: the next step of `widget-failed` for a widget with a folder of files. */
const FIX_STEP = 'The widget does not run. Do not retry before a change. Fix the files in the folder source as the message says, then call widget_reload with this slug.'
/** The next step of `widget-failed` when the mode `create` is off, so no tool can load a fixed file. */
const NO_CREATE_STEP = 'The widget does not run, and the mode create is off, so you can not change the widget. Do not retry. Tell the user the message.'
const STARTING_STEP = 'The widget is installed, and it did not start yet. Call this tool again in a few seconds. If the answer stays, tell the user the message.'

/** A refusal with its own next step, when the entry of the error code does not fit, and with the fields that it adds to the error. */
export class ReachError extends Error {
  constructor(readonly code: 'unknown-widget' | 'widget-off' | 'widget-failed' | 'safe-mode' | 'unknown-action' | 'invalid-args', message: string, readonly nextStep?: string, readonly detail: { args?: unknown, source?: string } = {}) {
    super(message)
    this.name = 'ReachError'
  }
}

/** The code of an error of the runtime or of this package. */
const codeOf = (error: unknown): unknown => error instanceof Error && 'code' in error ? error.code : undefined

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
  /**
   * What `error` means for `slug`. When it says that the slug is missing, the status of the widget gives the error, such as
   * `widget-off`, and `unknown-widget` names the widgets that exist. `widget-failed` gets the folder of the files.
   */
  explain(slug: string | undefined, error: unknown): Promise<unknown>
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
    const standings = await deps.standings()
    const standing = standings.find((item) => item.slug === slug)
    if (standing?.status.kind === 'turned-off') {
      const { on } = await readSettings(deps.settingsFile)
      return new ReachError('widget-off', `${slug} is turned off`, on.window ? TURN_ON_STEP : PANEL_STEP)
    }
    if (code === 'no-window') return error
    if (standing === undefined) return new ReachError('unknown-widget', `no widget ${JSON.stringify(slug)}; the widgets are ${standings.map((item) => item.slug).join(', ') || 'none'}`)
    const { status } = standing
    if (status.kind === 'safe-mode') return new ReachError('safe-mode', status.message)
    if (status.kind !== 'failed') return error
    return isStarting(standing) ? new ReachError('unknown-widget', `${slug} does not run yet: ${status.reason}`, STARTING_STEP) : failed(slug, `${slug} failed: ${status.reason}`)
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
    const { status } = standing
    switch (status.kind) {
      case 'live': return listRow(standing, undefined, deps)
      case 'safe-mode': throw new ReachError('safe-mode', status.message)
      case 'turned-off': throw new ReachError('widget-off', `${slug} is turned off`, TURN_ON_STEP)
      case 'failed': throw new ReachError('widget-failed', `${slug} failed: ${status.reason}`)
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

    explain: createExplain({
      standings: () => widgetRows.standings(),
      source: async (slug) => ctx.get('widgetInstaller') === undefined ? undefined : installer().source(slug),
      settingsFile,
    }),
  }
}
