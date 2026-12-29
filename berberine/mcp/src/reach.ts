import type { Context } from '@deepseek-ai/cordis'
import type { WidgetRowsError, WidgetStanding } from '@berberine/widgets'
import type { WidgetInstaller } from './creation.ts'
import type { Doer } from './event-log.ts'
import { hold } from './hold.ts'
import { listRow, onFirst, type ListDeps, type ListRow, type StoredLines } from './list-answer.ts'
import { readSettings } from './settings-service.ts'
import type { SourceFolder } from './source-copy.ts'

const LIVE_WAIT_MS = 5_000
const LIVE_POLL_MS = 100
export const TURN_LIMIT_MS = 20_000

export const TURN_ON_DESCRIPTION = 'Turn on a widget that widget_list gives with the status off. Do this only when the request of the user needs this widget, and then tell the user that you turned it on. It answers when the widget runs, with its row of widget_list. The state is the one from before, and the widget stays on after a restart. Its window comes back as it was: a minimised window stays in the dock, and window_set with minimised false opens it. For a widget that is on already, nothing changes.'

export const TURN_OFF_DESCRIPTION = 'Turn off a widget. Do this only when the user asks you to turn that widget off, and then tell the user that you turned it off. Never turn a widget off on your own to tidy up. When a window is in the way, minimise it with window_set: its widget still runs. A Turn off stops the widget and closes its window. The state stays, and the widget stays off after a restart, until the user or widget_turn_on turns it on. It answers when the widget is off, with its row of widget_list. For a widget that is off already, nothing changes.'

const TURN_ON_STEP = 'The widget is installed, and it is turned off. When the request of the user needs it, call widget_turn_on with this slug, tell the user that you turned it on, and call this tool again.'
export const PANEL_STEP = 'The widget is installed, and it is turned off. Tell the user: the berberine panel can turn it on. Do not retry until the user did.'
const FIX_STEP = 'The widget does not run. Do not retry before a change. Fix the files in the folder source as the message says, then call widget_reload with this slug.'
const FIX_COPY_STEP = 'The widget does not run. Do not retry before a change. Its own folder is gone, and source is the copy that the app keeps. Copy source to a new folder, fix the files there as the message says, then call widget_install with the new folder. Do not edit source: the next install deletes it.'
const NO_CREATE_STEP = 'The widget does not run, and the mode create is off, so you can not change the widget. Do not retry. Tell the user the message.'
const STARTING_STEP = 'The widget is installed: do not make a new one. Its start did not end yet. Call widget_list in a few seconds: with the status on, call this tool again. When it does not get on, tell the user that the widget does not finish its start, with the reason in failed of widget_list.'

const NOT_STARTED_STEP = 'Read the reason in the message. Fix the source of the widget, then call widget_reload, or widget_install with its folder: the new version comes up on. Do not call widget_turn_on again for the same files. When you can not fix it, tell the user the message.'
const STILL_STARTING_STEP = 'The Turn on goes on in the host. Do not call widget_turn_on again. Call widget_list in a few seconds: with the status on, the widget runs. Until its start ends, the status is off or failed. When it does not get on, tell the user that the widget does not finish its start.'
const STILL_STOPPING_STEP = 'The Turn off goes on in the host. Do not call widget_turn_off again. Call widget_list in a few seconds: with the status off, the widget is off. A widget with the status failed or safe-mode can keep that status when it is off: ask the user to look in the berberine panel. When another widget does not get off, tell the user that the widget does not stop.'

const RESTARTING_STEP = 'The host of berberine starts or restarts, so the status of the widgets is not known now. This does not mean that a widget does not exist: do not make a new one. Call widget_list in a few seconds and read the status. A widget that crashed the host then has the status failed with the reason.'

export class ReachError extends Error {
  constructor(readonly code: 'unknown-widget' | 'widget-off' | 'widget-failed' | 'data-held' | 'safe-mode' | 'timeout' | 'server-stopped' | 'unknown-action' | 'invalid-args' | 'internal-error', message: string, readonly nextStep?: string, readonly detail: { args?: unknown, source?: string } = {}) {
    super(message)
    this.name = 'ReachError'
  }
}

const codeOf = (error: unknown): unknown => error instanceof Error && 'code' in error ? error.code : undefined

export const rowsError = (error: unknown): WidgetRowsError | undefined => error instanceof Error && error.name === 'WidgetRowsError' ? error as WidgetRowsError : undefined

const isStarting = ({ status, summary, rows }: WidgetStanding): boolean => status.kind === 'failed' && summary === undefined && !rows.some((row) => row.fiberPhase === 'failed')

const isComing = (standing: WidgetStanding): boolean => isStarting(standing) && standing.rows.some((row) => row.enabled && row.fiberPhase !== 'active')

const isLoading = ({ summary, rows }: WidgetStanding): boolean => summary === undefined && rows.some((row) => row.fiberPhase === 'loading')

const restarting = (): ReachError => new ReachError('server-stopped', 'the host starts, stops, or restarts, so it can not read the widgets of the profile now', RESTARTING_STEP)

export function slugOf(input: unknown): string | undefined {
  return typeof input === 'object' && input !== null && 'slug' in input && typeof input.slug === 'string' ? input.slug : undefined
}

export interface Reach {
  list(): Promise<{ cursor: string, widgets: ListRow[] }>
  turnOn(slug: string, doer: Doer): Promise<ListRow>
  turnOff(slug: string, doer: Doer): Promise<ListRow>
  explain(slug: string | undefined, error: unknown): Promise<unknown>
}

async function limited<T>(stop: AbortSignal, run: () => Promise<T>, message: string, nextStep: string): Promise<T> {
  const started = Promise.withResolvers<{ work: Promise<T> }>()
  const event = await hold({
    request: new AbortController().signal,
    stop,
    timeoutMs: TURN_LIMIT_MS,
    nextStep: RESTARTING_STEP,
    watch: (end) => {
      const work = run()
      started.resolve({ work })
      work.then(end, end)
      return undefined
    },
  })
  if (event === 'timeout') throw new ReachError('timeout', message, nextStep)
  return (await started.promise).work
}

interface Turn {
  slug: string
  on: boolean
  end: Promise<unknown>
}

function createTurns(): <T>(slug: string, on: boolean, run: () => Promise<T>) => Promise<T> {
  const open = new Set<Turn>()
  return (slug, on, run) => {
    const opposite = [...open].filter((turn) => turn.slug === slug && turn.on !== on)
    const work = Promise.all(opposite.map((turn) => turn.end)).then(run)
    const turn: Turn = { slug, on, end: work.then(() => open.delete(turn), () => open.delete(turn)) }
    open.add(turn)
    return work
  }
}

async function storedLines(ctx: Context, installer: () => WidgetInstaller, slugs: readonly string[]): Promise<ReadonlyMap<string, StoredLines>> {
  if (slugs.length === 0 || ctx.get('widgetInstaller') === undefined) return new Map()
  try {
    return await installer().stored(slugs)
  } catch (error) {
    ctx.logger.warn('mcp: widget_list gives no stored titles, because the installer could not read them', error)
    return new Map()
  }
}

async function marked({ widgetRecords, logger }: Context, row: ListRow): Promise<ListRow> {
  if (row.status !== 'on') return row
  try {
    const { mark } = await widgetRecords.memories(row.slug)
    return { ...row, mark }
  } catch (error) {
    logger.warn(`mcp: the row of ${row.slug} has no mark, because its memories could not be read`, error)
    return row
  }
}

type WidgetRows = Context['widgetRows']

async function readStandings(widgetRows: WidgetRows): Promise<WidgetStanding[]> {
  const standings = widgetRows.readable() ? await widgetRows.standings() : undefined
  if (standings === undefined || !widgetRows.readable()) throw restarting()
  return standings
}

async function whileReadable<T>(widgetRows: WidgetRows, work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    throw widgetRows.readable() ? error : restarting()
  }
}

const unknown = (slug: string): ReachError => new ReachError('unknown-widget', `no widget ${JSON.stringify(slug)}`)

const heldError = (slug: string, reason: string): ReachError => new ReachError('data-held', `${slug}: ${reason}`)

function liveRow(slug: string, standing: WidgetStanding | undefined, deps: ListDeps): ListRow {
  if (standing === undefined) throw unknown(slug)
  const { status } = standing
  switch (status.kind) {
    case 'live': return listRow(standing, undefined, deps)
    case 'safe-mode': throw new ReachError('safe-mode', status.message)
    case 'turned-off': throw new ReachError('widget-off', `${slug} is turned off`, TURN_ON_STEP)
    case 'failed':
      if (isLoading(standing)) throw new ReachError('timeout', `the start of ${slug} still runs`, STILL_STARTING_STEP)
      throw status.dataHeld === true ? heldError(slug, status.reason) : new ReachError('widget-failed', `${slug} failed: ${status.reason}`)
  }
}

export interface ExplainDeps {
  standings(): Promise<WidgetStanding[]>
  sourceFolder(slug: string): Promise<SourceFolder | undefined>
  settingsFile: string
}

export function createExplain(deps: ExplainDeps): Reach['explain'] {
  async function failed(slug: string, message: string): Promise<ReachError> {
    const source = await deps.sourceFolder(slug).catch(() => undefined) // ignore-error: a profile that does not read gives no folder, and the message stays
    if (source === undefined || source.from === 'none') return new ReachError('widget-failed', message)
    const { on } = await readSettings(deps.settingsFile)
    return new ReachError('widget-failed', message, on.create ? source.from === 'folder' ? FIX_STEP : FIX_COPY_STEP : NO_CREATE_STEP, { source: source.folder })
  }

  return async (slug, error) => {
    const code = codeOf(error)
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
    if (status.dataHeld === true) return heldError(slug, status.reason)
    return failed(slug, `${slug} failed: ${status.reason}`)
  }
}

function createSwitch(ctx: Context, installer: () => WidgetInstaller, deps: ListDeps, stop: AbortSignal): Pick<Reach, 'turnOn' | 'turnOff'> {
  const { widgetRows } = ctx
  const standingOf = async (slug: string): Promise<WidgetStanding | undefined> => (await readStandings(widgetRows)).find((standing) => standing.slug === slug)

  async function settled(slug: string): Promise<WidgetStanding | undefined> {
    const until = Date.now() + LIVE_WAIT_MS
    for (;;) {
      const standing = await standingOf(slug)
      if (standing === undefined || !isStarting(standing) || Date.now() >= until) return standing
      await new Promise((resolve) => { setTimeout(resolve, LIVE_POLL_MS) })
    }
  }

  function refuseStart(standing: WidgetStanding | undefined): void {
    const refusal = standing === undefined ? undefined : widgetRows.startRefusal(standing)
    if (refusal !== undefined) throw new ReachError(refusal.code, refusal.message)
  }

  const inOrder = createTurns()

  async function turn(slug: string, on: boolean, doer: Doer): Promise<WidgetRowsError | undefined> {
    try {
      await installer().turn(slug, !on, async () => {
        if (on) refuseStart(await standingOf(slug))
        return widgetRows.setEnabled(slug, on)
      }, doer)
      return undefined
    } catch (error) {
      const failure = rowsError(error)
      if (failure === undefined || failure.code === 'unavailable') throw error
      return failure
    }
  }

  async function end(slug: string, doer: Doer): Promise<ListRow> {
    const before = await standingOf(slug)
    if (before === undefined) throw unknown(slug)
    const failure = before.turnedOff ? undefined : await turn(slug, false, doer)
    const standing = before.turnedOff ? before : await standingOf(slug)
    if (standing === undefined) throw unknown(slug)
    if (!standing.turnedOff) throw new ReachError('internal-error', `${slug} did not turn off: ${failure === undefined ? 'another change turned it on again' : [failure.message, ...failure.diagnostics].join('; ')}`)
    const stored = await storedLines(ctx, installer, [slug])
    return { ...listRow(standing, stored.get(slug), deps), status: 'off' }
  }

  async function start(slug: string, doer: Doer): Promise<ListRow> {
    const standing = await settled(slug)
    if (standing?.status.kind !== 'turned-off') return liveRow(slug, standing, deps)
    refuseStart(standing)
    const failure = await turn(slug, true, doer)
    const after = await settled(slug)
    if (failure?.code === 'change-failed' && after !== undefined && after.status.kind !== 'live') {
      const own = after.summary?.failed ?? after.rows.find((row) => row.diagnostic !== undefined)?.diagnostic
      const reason = own ?? [failure.message, ...failure.diagnostics].join('; ')
      throw new ReachError('widget-failed', `${slug} did not start: ${reason}`, NOT_STARTED_STEP)
    }
    return liveRow(slug, after, deps)
  }

  return {
    turnOn: (slug, doer) => limited(
      stop,
      () => whileReadable(widgetRows, () => inOrder(slug, true, async () => marked(ctx, await start(slug, doer)))),
      `the Turn on of ${slug} did not end in ${String(TURN_LIMIT_MS)} ms: the start of the widget, or a change of a widget before it, still runs`,
      STILL_STARTING_STEP,
    ),

    turnOff: (slug, doer) => limited(
      stop,
      () => whileReadable(widgetRows, () => inOrder(slug, false, () => end(slug, doer))),
      `the Turn off of ${slug} did not end in ${String(TURN_LIMIT_MS)} ms: the stop of the widget, or a change of a widget before it, still runs`,
      STILL_STOPPING_STEP,
    ),
  }
}

export function createReach(ctx: Context, installer: () => WidgetInstaller, settingsFile: string, stop: AbortSignal): Reach {
  const { widgets, widgetRecords: records, widgetRows } = ctx
  const deps = {
    describe: (slug: string) => widgets.describe(slug),
    state: (slug: string) => widgets.get(slug).data,
    minimised: (slug: string) => records.windowData(slug).minimised,
    titles: (slug: string, codeTitle: string) => records.titles(slug, codeTitle),
  }

  return {
    list: () => whileReadable(widgetRows, async () => {
      const cursor = widgets.cursor()
      const standings = await readStandings(widgetRows)
      const silent = standings.filter((standing) => standing.status.kind !== 'live').map((standing) => standing.slug)
      const stored = await storedLines(ctx, installer, silent)
      const rows = await Promise.all(standings.map((standing) => marked(ctx, listRow(standing, stored.get(standing.slug), deps))))
      return { cursor, widgets: onFirst(rows) }
    }),

    ...createSwitch(ctx, installer, deps, stop),

    explain: createExplain({
      standings: () => whileReadable(widgetRows, () => readStandings(widgetRows)),
      sourceFolder: async (slug) => ctx.get('widgetInstaller') === undefined ? undefined : installer().sourceFolder(slug),
      settingsFile,
    }),
  }
}
