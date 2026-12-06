/**
 * The tracker (spec `tracker`): the built-in widget with the slug `tracker`. Its window shows where the work on the
 * repository of the setting `tracker.repo` stands: a tree of the facets, the specs, the units, the PRs, and the chats,
 * a rail of the chats, and a card.
 *
 * The host half is the collector (`tracker.collector`). It reads four sources: the files of `docs/` of `origin/main`
 * (each 2 minutes), the open and merged PRs with `gh` (each 2 minutes), the events file of the Claude Code hook (when
 * it changes, and each 10 s), and the free disk and the machine lock (each 30 s). It runs `git` and `gh` with
 * `execFile` and no shell, and reads each file with an async call. When a source fails, it keeps the last good data and
 * records the error and the time of the first failure. It writes the state only when a value changes: the time of
 * each read and the free disk change at each read, so they stay out of the state, and the query `view` adds them.
 *
 * The collector is read-only (`tracker.decisions`). The mutation `open` opens a link or a file that the state names,
 * with `open` of macOS, and nothing else.
 * @module @deepwidgets/widget-tracker
 */
import { watch } from 'node:fs'
import { mkdir, stat, statfs } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import type {} from '@deepwidgets/mcp'
import type {} from '@deepwidgets/widgets'
import { z } from 'zod'
import { readDocs } from './docs.ts'
import { EventsReader } from './events.ts'
import { readPulls } from './github.ts'
import { EMPTY_STATE, type DocsModel, type PullRequest, type SourceName, type TrackerNode, type TrackerState, type TrackerView } from './model.ts'
import { run } from './run.ts'
import { buildTree } from './tree.ts'

export type * from './model.ts'
export { buildTree, plainName } from './tree.ts'

export const name = 'deepwidgets-widget-tracker'
export const inject = ['widgets']

/**
 * The slugs that this built-in bundle registers. The widget runtime reads them to reserve them, also while the row
 * is off (`widget.builtin_slugs`).
 */
export const widgetSlugs = ['tracker'] as const

/** The component set of the page of the tracker. The shell page of the slug `tracker` has it (`tracker.page`). */
export const CATALOG = 'deepwidgets-tracker@1'

/**
 * The program of the page (`tracker.page`), in the component set {@link CATALOG}. The query `view` feeds the tree, the
 * rail, and the card. `Tracker` runs `refresh` after its Refresh button, and runs the query again each 15 s, so the age
 * of each source stays current.
 */
export const PROGRAM = `root = Tracker(v.view, Action([@Run(v)]))
v = Query("view", {}, {view: null})
`

/** The events file of the Claude Code hook (`tracker.terms`). */
export function eventsFile(home: string = resolveDshHome()): string {
  return join(home, 'deepwidgets', 'tracker', 'events.jsonl')
}

/** The machine lock of the checks (`tracker.collector`). */
const MACHINE_LOCK = '/tmp/deepwidgets-smoke.lock'

/** How often each source is read, in ms (`tracker.collector`). */
const EVERY: Record<SourceName, number> = { docs: 120_000, prs: 120_000, events: 10_000, machine: 30_000 }
/** How often the collector looks at the due times and at the setting `tracker.repo`. */
const TICK_MS = 2_000
/** With no change of an input, the tree is built again after this time, for the states that depend on the time. */
const REBUILD_MS = 60_000

const openInput = z.object({ target: z.string().min(1).max(2048) })

/** A refusal of the mutation `open`. */
export interface TrackerRefusal { ok: false, code: 'not-in-state' | 'unsupported' | 'open-failed', message: string }

/** Each URL and each file path that the tree and the chats name: the only targets of `open`. */
function targetsOf(state: TrackerState): Set<string> {
  const targets = new Set<string>()
  const walk = (node: TrackerNode): void => {
    for (const link of node.links) {
      if (link.url !== undefined) targets.add(link.url)
      if (link.path !== undefined) targets.add(link.path)
    }
    for (const child of node.children) walk(child)
  }
  if (state.root !== null) walk(state.root)
  for (const chat of state.chats) if (chat.link !== undefined) targets.add(chat.link)
  return targets
}

export function apply(ctx: Context): void {
  const slug = widgetSlugs[0]
  const reader = new EventsReader(eventsFile())
  /** The folder of `tracker.repo` that the data below belongs to. */
  let repo: string | null = null
  let docs: DocsModel | undefined
  /** The open PRs of the last good read, and each merged PR that a read gave. */
  let pulls = new Map<number, PullRequest>()
  let errors: TrackerState['errors'] = {}
  let lock = false
  let freeBytes: number | undefined
  const readAt: Partial<Record<SourceName, number>> = {}
  const due: Record<SourceName, number> = { docs: 0, prs: 0, events: 0, machine: 0 }
  const running = new Set<SourceName>()
  let current: TrackerState = EMPTY_STATE
  let written: string | undefined
  let stopped = false
  /** An input of the tree changed since the last build. The time is an input too, so a build also runs each minute. */
  let changed = true
  let builtAt = 0

  const failed = (source: SourceName, error: unknown): void => {
    const message = error instanceof Error ? error.message : String(error)
    if (errors[source]?.error !== message.slice(0, 500)) changed = true
    errors = { ...errors, [source]: { error: message.slice(0, 500), since: errors[source]?.since ?? Date.now() } }
  }
  /** Clear the error of a source. Its read time goes into `readAt` only after the state that holds its data is written. */
  const passed = (source: SourceName): void => {
    if (errors[source] === undefined) return
    const { [source]: _gone, ...rest } = errors
    errors = rest
    changed = true
  }

  // The four sources read at the same time. One publish runs at a time, so a parallel publish of the same state does
  // not write it again, and each caller returns only after the state that it saw is stored.
  let publishing: Promise<void> = Promise.resolve()
  function publish(): Promise<void> {
    const turn = publishing.then(publishNow)
    publishing = turn.catch(() => undefined)
    return turn
  }

  /** Build the state, and write it only when a value changed (`tracker.collector`). */
  async function publishNow(): Promise<void> {
    if (stopped) return
    const now = Date.now()
    if (!changed && now - builtAt < REBUILD_MS) return
    changed = false
    builtAt = now
    const next: TrackerState = repo === null
      ? EMPTY_STATE
      : { repo, ...buildTree({ repo, docs, prs: [...pulls.values()], events: reader.all(), now }), prs: [...pulls.values()].sort((a, b) => b.number - a.number), errors, lock }
    current = next
    const text = JSON.stringify(next)
    if (written === undefined) {
      // The first write after a host start compares with the stored state, so a start with no change writes nothing.
      try { written = JSON.stringify(ctx.widgets.get(slug).data) } catch { written = '' }
    }
    if (text === written) return
    await ctx.widgets.update<TrackerState>(slug, () => next, { by: 'tracker' })
    written = text
  }

  /** Read one source, and publish. One read of each source at a time. */
  async function read(source: SourceName): Promise<void> {
    // With no tracker.repo, the collector reads nothing: not the events, not the disk, not the lock.
    if (repo === null || running.has(source)) return
    running.add(source)
    due[source] = Date.now() + EVERY[source]
    const folder = repo
    /** The time of a read that gave data. It goes into `readAt` after the state with that data is written. */
    let stamp: number | undefined
    try {
      if (source === 'events') {
        await mkdir(join(resolveDshHome(), 'deepwidgets', 'tracker'), { recursive: true }).catch(() => undefined)
        if (await reader.read()) changed = true
        if (reader.rotateError === undefined) passed(source)
        else failed(source, reader.rotateError)
      } else if (source === 'machine') {
        const disk = await statfs(homedir())
        freeBytes = disk.bavail * disk.bsize
        const held = await stat(MACHINE_LOCK).then(() => true, () => false)
        if (held !== lock) changed = true
        lock = held
        passed(source)
      } else if (source === 'docs') {
        const result = await readDocs(folder)
        if (repo !== folder) return
        docs = result.docs
        changed = true
        // A part that failed, such as git fetch, keeps its error, but the docs of the last fetch still count as read.
        if (result.problems.length > 0) failed('docs', new Error(result.problems.join('; ')))
        else passed('docs')
      } else {
        const got = await readPulls(folder, Date.now())
        if (repo !== folder) return
        const next = new Map<number, PullRequest>()
        for (const pr of pulls.values()) if (pr.state === 'merged') next.set(pr.number, pr)
        for (const pr of got) next.set(pr.number, pr)
        pulls = next
        changed = true
        passed(source)
      }
      stamp = Date.now()
    } catch (error) {
      if (repo !== folder) return
      failed(source, error)
    } finally {
      running.delete(source)
    }
    await publish()
    if (stamp !== undefined && repo === folder) readAt[source] = stamp
  }

  /**
   * The setting `tracker.repo`, through `mcpSettings`, or undefined when it can not be read now: the row of the MCP
   * server has not started yet (it comes after the row of the tracker), or the settings file does not parse.
   */
  async function readSetting(): Promise<string | null | undefined> {
    const settings = ctx.get('mcpSettings')
    if (settings === undefined) return undefined
    const answer = await settings.trackerRepo()
    return answer.ok ? answer.repo ?? null : undefined
  }

  /** The first tick publishes in any case, so a tree that an earlier host stored goes when tracker.repo is unset. */
  let settled = false

  async function tick(force = false): Promise<void> {
    if (stopped) return
    try {
      // Before the runtime loads the stored state, `ctx.widgets.get` gives the initial state. A query call waits until
      // the state is loaded, so the first compare and the restore of the merged PRs read the stored state.
      if (!settled) await ctx.widgets.call(slug, 'view', {}, { caller: 'tracker' })
      const read = await readSetting()
      // A setting that can not be read now changes nothing: before the first read, the stored state stays, with its
      // merged PRs older than the 30 days of the query. The next tick tries again.
      if (read === undefined && !settled) return
      const setting = read === undefined ? repo : read
      if (setting !== repo || !settled) {
        // A new folder: the data of the old one does not belong to it.
        repo = setting
        changed = true
        docs = undefined
        pulls = new Map()
        // The merged PRs of a stored state of the same folder stay: a unit that merged before the 30 days of the
        // query stays done after a host start.
        try {
          const stored = ctx.widgets.get(slug).data as Partial<TrackerState> | null
          if (setting !== null && stored?.repo === setting) for (const pr of stored.prs ?? []) if (pr.state === 'merged') pulls.set(pr.number, pr)
        } catch { /* no stored state yet */ }
        errors = {}
        due.docs = 0
        due.prs = 0
        await publish()
        settled = true
      }
    } catch (error) {
      ctx.logger.warn('widget-tracker: the setting tracker.repo could not be read', error)
    }
    if (repo === null) return
    const now = Date.now()
    await Promise.all((Object.keys(due) as SourceName[]).filter((source) => force || due[source] <= now).map((source) => read(source)))
  }

  /** Start a tick, and log a defect: a timer does not contain a rejection. */
  const start = (force = false): void => {
    tick(force).catch((error: unknown) => { ctx.logger.warn('widget-tracker: a read failed', error) })
  }

  ctx.widgets.register({
    slug,
    title: 'Tracker',
    program: PROGRAM,
    catalog: CATALOG,
    window: { chip: 'chip', width: 760, height: 560, resizable: true },
    initialState: EMPTY_STATE,
    actions: [
      {
        name: 'view',
        kind: 'query',
        handler: (_args, w) => {
          const state = w.state
          const view: TrackerView = { ...EMPTY_STATE, ...state, now: Date.now(), readAt: { ...readAt }, ...(freeBytes === undefined ? {} : { freeBytes }) }
          return { view }
        },
      },
      {
        name: 'refresh',
        kind: 'mutation',
        // Starts a read of each source and answers at once: a read of gh can take 30 s.
        handler: () => { start(true); return { started: true } },
      },
      {
        name: 'open',
        kind: 'mutation',
        // It runs macOS `open` on a link from a PR body, so only a click in the page calls it: no MCP agent can.
        pageOnly: true,
        args: openInput,
        handler: async ({ target }): Promise<{ ok: true, opened: string } | TrackerRefusal> => {
          if (!targetsOf(current).has(target)) return { ok: false, code: 'not-in-state', message: `the tracker names no link or file ${JSON.stringify(target)}` }
          if (process.platform !== 'darwin') return { ok: false, code: 'unsupported', message: 'open works only on macOS' }
          let opened = target
          if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
            if (repo === null) return { ok: false, code: 'not-in-state', message: 'tracker.repo is not set' }
            opened = resolve(repo, target)
            const inside = relative(repo, opened)
            if (inside.startsWith('..') || isAbsolute(inside)) return { ok: false, code: 'not-in-state', message: `${target} is outside ${repo}` }
          }
          try {
            await run('open', [opened], homedir())
          } catch (error) {
            return { ok: false, code: 'open-failed', message: error instanceof Error ? error.message : String(error) }
          }
          return { ok: true, opened }
        },
      },
    ],
  })

  ctx.effect(() => {
    const timer = setInterval(() => { start() }, TICK_MS)
    start()
    return () => { stopped = true; clearInterval(timer) }
  }, 'widget-tracker: the collector')

  // The events file changes at each event of a chat. The folder is watched, so a new file is seen too.
  ctx.effect(() => {
    let watcher: ReturnType<typeof watch> | undefined
    let closed = false
    const folder = join(resolveDshHome(), 'deepwidgets', 'tracker')
    mkdir(folder, { recursive: true }).then(() => {
      if (closed) return
      watcher = watch(folder, (_type, file) => {
        if (file === null || file === 'events.jsonl') read('events').catch((error: unknown) => { ctx.logger.warn('widget-tracker: the events read failed', error) })
      })
      watcher.on('error', (error) => { ctx.logger.warn('widget-tracker: the watch of the events folder ended', error) })
    }).catch((error: unknown) => { ctx.logger.warn('widget-tracker: the events folder could not be made', error) })
    return () => { closed = true; watcher?.close() }
  }, 'widget-tracker: the watch of the events file')
}
