/**
 * The tracker (spec `tracker`) as an agent widget with the slug `tracker`. Its window shows where the work on one
 * repository stands: a tree of the facets, the specs, the units, the PRs, and the chats, a rail of the chats, and a card.
 *
 * The host half is the collector (`tracker.collector`). It reads five sources: the files of `docs/` of `origin/main`
 * (each 2 minutes), the open and merged PRs with `gh` (each 2 minutes), the events file of the Claude Code hook (when
 * it changes, and each 10 s), the session records of the Claude desktop app (`src/sessions.ts`, each 15 s), and the free disk and the machine lock (each 30 s). It runs `git` and `gh` with
 * `execFile` and no shell, and reads each file with an async call. When a source fails, it keeps the last good data and
 * records the error and the time of the first failure. It writes the state only when a value changes: the time of
 * each read and the free disk change at each read, so they stay out of the state, and the query `view` adds them.
 *
 * Agent port: the folder of the repository is in the state of the widget, not in `settings.json`. The mutation
 * `setRepo` of the page sets it. The widget also writes it to `<data home>/berberine/tracker/repo.json`, for the hook.
 * The runtime has no page-only action for an agent widget, so an agent can call `setRepo` and `open` too.
 *
 * The collector is read-only (`tracker.decisions`). The mutation `open` opens a link or a file that the state names,
 * with `open` of macOS, and nothing else.
 */
import type { WidgetContext } from 'berberine:widget'
import { watch, type FSWatcher } from 'node:fs'
import { chmod, mkdir, readFile, realpath, rename, stat, statfs, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { z } from 'zod'
import { boardFile, readBoard } from './board'
import { editMapState, NotInMapError, parseMap, readDocs } from './docs'
import { EventsReader } from './events'
import { SessionsReader, sessionsFolder } from './sessions'
import { readIssues, readPulls } from './github'
import { EMPTY_STATE, MAP_STATES, TREE_ORDERS, type BoardPost, type Issue, type TreeOrder, type AppSession, type DocsModel, type PullRequest, type SourceName, type TrackerNode, type TrackerState, type TrackerView } from './model'
import { isNetworkError, run } from './run'
import { buildTree } from './tree'

const SLUG = 'tracker'

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

/** The component set of the page. It is the `CATALOG_ID` of `page/child.tsx`. */
export const CATALOG = 'tracker@1'

/**
 * The program of the page (`tracker.page`), in the component set {@link CATALOG}. The query `view` feeds the tree, the
 * rail, and the card. `Tracker` runs `refresh` after its Refresh button, and runs the query again each 15 s, so the age
 * of each source stays current.
 */
export const PROGRAM = `root = Tracker(v.view, Action([@Run(v)]))
v = Query("view", {}, {view: null})
`

/** The data home, as `resolveDshHome` of berberine: `$BERBERINE_HOME`, then `$DSH_HOME`, then `~/.berberine`. */
function dataHome(): string {
  const pick = (name: string): string | undefined => { const value = process.env[name]; return value !== undefined && value.trim() !== '' ? value : undefined }
  const selected = pick('BERBERINE_HOME') ?? pick('DSH_HOME') ?? join(homedir(), '.berberine')
  return resolve(selected === '~' ? homedir() : selected.startsWith('~/') ? join(homedir(), selected.slice(2)) : selected)
}

/** The folder of the data of the tracker: the events file, the repo file, and the local map file. */
const dataFolder = (): string => join(dataHome(), 'berberine', 'tracker')
/** The events file of the Claude Code hook (`tracker.terms`). */
const eventsFile = (): string => join(dataFolder(), 'events.jsonl')
/** The repo file: `{ "repo": <folder or null> }`. The hook reads it. */
const repoFile = (): string => join(dataFolder(), 'repo.json')
/** The map file to read when `origin/main` of the repository has no `docs/map.yml`. */
const localMapFile = (): string => join(dataFolder(), 'map.yml')

/** The machine lock of the checks (`tracker.collector`). `$TRACKER_MACHINE_LOCK` names another one, for a check of the bundle. */
const machineLock = (): string => {
  const set = process.env.TRACKER_MACHINE_LOCK
  return set !== undefined && set.trim() !== '' ? set : '/tmp/berberine-smoke.lock'
}

/** How often each source is read, in ms (`tracker.collector`). */
const EVERY: Record<SourceName, number> = { docs: 120_000, prs: 120_000, issues: 120_000, events: 10_000, sessions: 15_000, board: 15_000, machine: 30_000 }
/** How often the collector looks at the due times. */
const TICK_MS = 2_000
/** With no change of an input, the tree is built again after this time, for the states that depend on the time. */
const REBUILD_MS = 60_000

const openInput = z.object({ target: z.string().min(1).max(2048) })
const repoInput = z.object({ repo: z.string().max(4096) })
/** A deferred or dropped spec needs a short why (`tracker.map`). */
const specStateInput = z.object({ spec: z.string().min(1).max(200), state: z.enum(MAP_STATES), why: z.string().trim().min(1).max(200).optional() })
  .refine((input) => input.state === 'done' || input.why !== undefined, { message: 'a deferred or dropped spec needs a why', path: ['why'] })
const dismissInput = z.object({ chats: z.array(z.string().min(1).max(2048)).min(1).max(50) })
const orderInput = z.object({ order: z.enum(TREE_ORDERS) })
const searchInput = z.object({ search: z.string().max(200) })
const dropPrInput = z.object({ pr: z.number().int().positive(), why: z.string().trim().min(1).max(200) })

/** The map file changed between the read and the write of the tracker: the write would lose that change. */
class MapChangedError extends Error {}

/** A refusal of a mutation of the tracker. */
export interface TrackerRefusal {
  ok: false
  code: 'not-in-state' | 'unsupported' | 'open-failed' | 'bad-path' | 'map-not-local' | 'not-in-map' | 'map-failed' | 'map-changed' | 'not-ready'
  message: string
  nextStep?: string
}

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
  // The open buttons name only links of the state, but each one is a target too, so a button never gets not-in-state.
  const actions = (node: TrackerNode): void => { for (const action of node.actions ?? []) if (action.kind === 'open') targets.add(action.target); node.children.forEach(actions) }
  if (state.root !== null) actions(state.root)
  for (const chat of state.chats) for (const action of chat.actions ?? []) if (action.kind === 'open') targets.add(action.target)
  return targets
}

/** GitHub can not be reached: the sources whose error is a network error, and the time of the data that the tree shows. */
function offlineOf(errors: TrackerState['errors']): TrackerView['offline'] {
  const sources = (Object.keys(errors) as SourceName[]).filter((source) => isNetworkError(errors[source]?.error ?? ''))
  if (sources.length === 0) return undefined
  const dataFrom = Math.min(...sources.map((source) => errors[source]?.goodAt ?? errors[source]?.since ?? Date.now()))
  return { sources, dataFrom }
}

/** The throw that ends a read of the stored state, so the update writes nothing. */
class Peek extends Error {}

export function apply(ctx: WidgetContext): void {
  const reader = new EventsReader(eventsFile())
  const sessionsReader = new SessionsReader(sessionsFolder())
  let sessions: AppSession[] = []
  let board: BoardPost[] = []
  /** The folder that the data below belongs to. */
  let repo: string | null = null
  let docs: DocsModel | undefined
  /** The open PRs of the last good read, and each merged PR that a read gave. */
  let pulls = new Map<number, PullRequest>()
  /** The open issues of the last good read, and each closed issue that a read gave. */
  let issues = new Map<number, Issue>()
  let errors: TrackerState['errors'] = {}
  let lock = false
  let freeBytes: number | undefined
  let readAt: Partial<Record<SourceName, number>> = {}
  /** The time of the last read of each source with no error, for `goodAt` of the next error. */
  let cleanAt: Partial<Record<SourceName, number>> = {}
  /** The chats that the operator dismissed from needs you (`TrackerState.dismissed`). */
  let dismissed: Record<string, number> = {}
  /** The order of the tree on the page (`TrackerState.order`). A choice of the operator: a change of the folder keeps it. */
  let order: TreeOrder = 'map'
  /** The search text that an agent set (`TrackerState.search`). Empty is none. */
  let search = ''
  /** The local map file, when the last docs read took the map from it. Only this map can be written. */
  let mapFile: string | undefined
  const due: Record<SourceName, number> = { docs: 0, prs: 0, issues: 0, events: 0, sessions: 0, board: 0, machine: 0 }
  const running = new Set<SourceName>()
  let current: TrackerState = EMPTY_STATE
  /** The JSON of the stored state, after the first read of it. */
  let written: string | undefined
  let stopped = false
  /** An input of the tree changed since the last build. The time is an input too, so a build also runs each minute. */
  let changed = true
  let builtAt = 0
  /** The folder is known: from the stored state at this host start, or from `setRepo`. */
  let settled = false
  /**
   * After a host start with a stored folder, the sources that have not had their first read. The stored state stays
   * until each one had it, so a start shows no tree with half of its data, and a start with no change writes nothing.
   */
  let holding = new Set<SourceName>()
  let watcher: FSWatcher | undefined

  const failed = (source: SourceName, error: unknown): void => {
    const message = error instanceof Error ? error.message : String(error)
    if (errors[source]?.error !== message.slice(0, 500)) changed = true
    const goodAt = errors[source]?.goodAt ?? cleanAt[source]
    errors = { ...errors, [source]: { error: message.slice(0, 500), since: errors[source]?.since ?? Date.now(), ...(goodAt === undefined ? {} : { goodAt }) } }
  }
  /** Clear the error of a source. Its read time goes into `readAt` only after the state that holds its data is written. */
  const passed = (source: SourceName): void => {
    cleanAt[source] = Date.now()
    if (errors[source] === undefined) return
    const { [source]: _gone, ...rest } = errors
    errors = rest
    changed = true
  }

  /** The stored state, read with an update that throws, so nothing is written. The update waits for the stored state. */
  async function readStored(): Promise<TrackerState> {
    let stored: TrackerState = EMPTY_STATE
    try {
      await ctx.widgets.update<TrackerState>(SLUG, (state) => { stored = state; throw new Peek('read only') })
    } catch (error) {
      if (!(error instanceof Peek)) throw error
    }
    return stored
  }

  /** Write the repo file of the hook, whole, with one rename. */
  async function writeRepoFile(folder: string | null): Promise<void> {
    await mkdir(dataFolder(), { recursive: true })
    const temp = `${repoFile()}.tmp`
    await writeFile(temp, `${JSON.stringify({ repo: folder })}\n`)
    await rename(temp, repoFile())
  }

  /** Keep the repo file equal to `folder`. */
  async function syncRepoFile(folder: string): Promise<void> {
    let now: unknown
    try { now = (JSON.parse(await readFile(repoFile(), 'utf8')) as { repo?: unknown } | null)?.repo } catch { now = undefined }
    if (now !== folder) await writeRepoFile(folder)
  }

  // The four sources read at the same time. One publish runs at a time, so a parallel publish of the same state does
  // not write it again, and each caller returns only after the state that it saw is stored.
  let publishing: Promise<void> = Promise.resolve()
  function publish(): Promise<void> {
    const turn = publishing.then(publishNow)
    publishing = turn.catch(() => undefined)
    return turn
  }

  /** The state of the data that the collector holds now. A dismissal ends at the next event of its chat. */
  function buildState(now: number): TrackerState {
    if (repo === null) return { ...EMPTY_STATE, ...(order === 'map' ? {} : { order }), ...(search === '' ? {} : { search }) }
    const tree = buildTree({ repo, docs, prs: [...pulls.values()], issues: [...issues.values()], events: reader.all(), sessions, board, dismissed, mapWritable: mapFile !== undefined, now })
    const lastAt = new Map(tree.chats.map((chat) => [chat.id, chat.activityAt ?? chat.lastAt]))
    dismissed = Object.fromEntries(Object.entries(dismissed).filter(([id, at]) => (lastAt.get(id) ?? Infinity) <= at))
    return { repo, ...tree, prs: [...pulls.values()].sort((a, b) => b.number - a.number), issues: [...issues.values()].sort((a, b) => b.number - a.number), errors, lock, dismissed, ...(order === 'map' ? {} : { order }), ...(search === '' ? {} : { search }) }
  }

  /** Build the state, and write it only when a value changed (`tracker.collector`). */
  async function publishNow(): Promise<void> {
    if (stopped || !settled || holding.size > 0) return
    const now = Date.now()
    if (!changed && now - builtAt < REBUILD_MS) return
    changed = false
    builtAt = now
    const next = buildState(now)
    current = next
    const text = JSON.stringify(next)
    if (text === written) return
    await ctx.widgets.update<TrackerState>(SLUG, () => next, { by: 'tracker' })
    written = text
  }

  /** Read one source, and publish. One read of each source at a time. */
  async function read(source: SourceName): Promise<void> {
    // With no folder, the collector reads nothing: not the events, not the disk, not the lock.
    if (repo === null || running.has(source)) return
    running.add(source)
    due[source] = Date.now() + EVERY[source]
    const folder = repo
    /** The time of a read that gave data. It goes into `readAt` after the state with that data is written. */
    let stamp: number | undefined
    try {
      if (source === 'events') {
        if (await reader.read()) changed = true
        if (reader.rotateError === undefined) passed(source)
        else failed(source, reader.rotateError)
      } else if (source === 'sessions') {
        const got = await sessionsReader.read(folder, Date.now())
        if (repo !== folder) return
        if (JSON.stringify(got) !== JSON.stringify(sessions)) changed = true
        sessions = got
        passed(source)
      } else if (source === 'board') {
        const got = await readBoard(boardFile(dataHome()))
        if (repo !== folder) return
        if (JSON.stringify(got) !== JSON.stringify(board)) changed = true
        board = got
        passed(source)
      } else if (source === 'machine') {
        const disk = await statfs(homedir())
        freeBytes = disk.bavail * disk.bsize
        const held = await stat(machineLock()).then(() => true, () => false)
        if (held !== lock) changed = true
        lock = held
        passed(source)
      } else if (source === 'docs') {
        const result = await readDocs(folder, localMapFile())
        if (repo !== folder) return
        docs = result.docs
        mapFile = result.mapFile
        changed = true
        // A part that failed, such as git fetch, keeps its error, but the docs of the last fetch still count as read.
        if (result.problems.length > 0) failed('docs', new Error(result.problems.join('; ')))
        else passed('docs')
      } else if (source === 'issues') {
        const got = await readIssues(folder)
        if (repo !== folder) return
        const next = new Map<number, Issue>()
        for (const issue of issues.values()) if (issue.state === 'closed') next.set(issue.number, issue)
        // An issue that a read gives replaces the kept one: an issue can close, and open again.
        for (const issue of got) next.set(issue.number, issue)
        issues = next
        changed = true
        passed(source)
      } else {
        const got = await readPulls(folder)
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
      if (repo === folder) holding.delete(source)
    }
    await publish()
    if (stamp !== undefined && repo === folder) readAt[source] = stamp
  }

  /**
   * Use the folder `folder` from now on. The data of the old folder does not belong to it. `hold` keeps the stored state
   * until the first read of each source.
   */
  function switchTo(folder: string | null, known: readonly PullRequest[] = [], hold = false, keep: Pick<TrackerState, 'dismissed' | 'errors' | 'issues'> = { dismissed: {}, errors: {} }): void {
    repo = folder
    settled = true
    dismissed = { ...keep.dismissed }
    mapFile = undefined
    // The time of the last good read of each source of the stored state, so an error after a host start knows it.
    cleanAt = Object.fromEntries((Object.keys(keep.errors) as SourceName[]).flatMap((source) => { const at = keep.errors[source]?.goodAt; return at === undefined ? [] : [[source, at]] }))
    holding = new Set<SourceName>(hold && folder !== null ? ['docs', 'prs', 'issues', 'events', 'sessions', 'board', 'machine'] : [])
    changed = true
    docs = undefined
    pulls = new Map(known.map((pr) => [pr.number, pr]))
    issues = new Map((folder === null ? [] : keep.issues ?? []).map((issue) => [issue.number, issue]))
    errors = {}
    readAt = {}
    due.docs = 0
    due.prs = 0
    due.issues = 0
    due.events = 0
    due.sessions = 0
    due.board = 0
    sessions = []
    board = []
    due.machine = 0
  }

  /** The events file changes at each event of a chat. The folder is watched, so a new file is seen too. */
  async function startWatch(): Promise<void> {
    if (watcher !== undefined || stopped) return
    await mkdir(dataFolder(), { recursive: true })
    if (watcher !== undefined || stopped) return
    watcher = watch(dataFolder(), (_type, file) => {
      if (file === null || file === 'events.jsonl') read('events').catch((error: unknown) => { ctx.logger.warn('widget-tracker: the events read failed', error) })
    })
    watcher.on('error', (error) => {
      ctx.logger.warn('widget-tracker: the watch of the events folder ended', error)
      watcher = undefined
    })
  }

  async function tick(force = false): Promise<void> {
    if (stopped) return
    if (!settled) {
      // The first tick reads the stored state: its folder, and its merged PRs, so a unit stays done after a host start
      // before the first read of gh. The first compare is with the stored state, so a start with no
      // change writes nothing.
      const stored = await readStored()
      if (!settled) {
        written = JSON.stringify(stored)
        current = stored
        // The PRs of the last good read stay, open ones too: with GitHub down at a start, an open PR still keeps its unit
        // from done. The next good read replaces the open ones.
        order = stored.order === 'recent' ? 'recent' : 'map'
        search = stored.search ?? ''
        switchTo(stored.repo, stored.repo === null ? [] : stored.prs ?? [], true, { dismissed: stored.dismissed ?? {}, errors: stored.errors ?? {}, issues: stored.issues ?? [] })
        await publish()
        if (repo !== null) await syncRepoFile(repo)
      }
    }
    if (repo === null) return
    await startWatch()
    const now = Date.now()
    await Promise.all((Object.keys(due) as SourceName[]).filter((source) => force || due[source] <= now).map((source) => read(source)))
  }

  /** One map write at a time in this host. */
  let mapWriting: Promise<unknown> = Promise.resolve()

  /**
   * Write the local map file with `edit`. The write goes to the file that a link names, keeps the mode of the file, uses
   * a temp file of its own, and ends in one rename. When the file changed after the read, the write is refused.
   */
  function writeMap(file: string, edit: (text: string) => string): Promise<string> {
    const turn = mapWriting.then(async () => {
      const target = await realpath(file)
      const before = await readFile(target, 'utf8')
      const text = edit(before)
      const mode = (await stat(target)).mode & 0o777
      const temp = join(dirname(target), `.${basename(target)}.${String(Date.now())}-${Math.random().toString(36).slice(2, 10)}.tmp`)
      try {
        await writeFile(temp, text, { mode })
        await chmod(temp, mode)
        if (await readFile(target, 'utf8') !== before) throw new MapChangedError(`${target} changed while the tracker wrote it`)
        await rename(temp, target)
      } catch (error) {
        await unlink(temp).catch(() => undefined)
        throw error
      }
      return text
    })
    mapWriting = turn.catch(() => undefined)
    return turn
  }

  /** Write a state into the local map file, and take the new map. The caller writes the widget state. */
  async function changeMap(edit: (text: string) => string): Promise<{ ok: true, file: string } | TrackerRefusal> {
    if (repo === null || !settled || holding.size > 0) return { ok: false, code: 'not-ready', message: 'the tracker has not read the repository yet', nextStep: 'Wait for the first read, then try again.' }
    const file = mapFile
    if (file === undefined) return { ok: false, code: 'map-not-local', message: 'the map is docs/map.yml of origin/main, or no map was read', nextStep: 'Change docs/map.yml in a PR of the repository.' }
    let text: string
    try {
      text = await writeMap(file, edit)
    } catch (error) {
      if (error instanceof NotInMapError) return { ok: false, code: 'not-in-map', message: error.message, nextStep: `Add the spec to a facet of ${file}.` }
      if (error instanceof MapChangedError) return { ok: false, code: 'map-changed', message: error.message, nextStep: 'Try again: the tracker reads the new map first.' }
      return { ok: false, code: 'map-failed', message: error instanceof Error ? error.message : String(error) }
    }
    if (docs !== undefined) docs = { ...docs, map: parseMap(text, file) }
    changed = true
    return { ok: true, file }
  }

  /** Start a tick, and log a defect: a timer does not contain a rejection. */
  const start = (force = false): void => {
    tick(force).catch((error: unknown) => { ctx.logger.warn('widget-tracker: a read failed', error) })
  }

  ctx.widgets.register({
    slug: SLUG,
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
          const state: TrackerState = { ...EMPTY_STATE, ...w.state }
          const offline = offlineOf(state.errors)
          const view: TrackerView = { ...state, now: Date.now(), readAt: { ...readAt }, ...(freeBytes === undefined ? {} : { freeBytes }), ...(offline === undefined ? {} : { offline }) }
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
        name: 'setRepo',
        kind: 'mutation',
        args: repoInput,
        // The page sets the folder of the repository. An empty text clears it, and the collector then reads nothing.
        handler: async ({ repo: input }, w): Promise<{ ok: true, repo: string | null } | TrackerRefusal> => {
          const text = input.trim()
          let folder: string | null = null
          if (text !== '') {
            if (!isAbsolute(text)) return { ok: false, code: 'bad-path', message: `${text} is not an absolute folder` }
            folder = resolve(text)
            const found = await stat(folder).catch(() => undefined)
            if (found?.isDirectory() !== true) return { ok: false, code: 'bad-path', message: `${folder} is not a folder` }
          }
          await writeRepoFile(folder)
          if (folder !== repo || !settled) {
            switchTo(folder)
            const next: TrackerState = folder === null ? EMPTY_STATE : { ...EMPTY_STATE, repo: folder }
            await w.update(() => next)
            current = next
            written = JSON.stringify(next)
          }
          start(true)
          return { ok: true, repo: folder }
        },
      },
      {
        name: 'setSpecState',
        kind: 'mutation',
        args: specStateInput,
        // Mark done, Defer, or Drop: write the state of one spec into the local map file, in one rename, with its comments.
        handler: async ({ spec, state, why }, w): Promise<{ ok: true, spec: string, state: string, file: string } | TrackerRefusal> => {
          const result = await changeMap((text) => editMapState(text, { spec }, state, why))
          if (!result.ok) return result
          const next = buildState(Date.now())
          await w.update(() => next)
          current = next
          written = JSON.stringify(next)
          return { ok: true, spec, state, file: result.file }
        },
      },
      {
        name: 'setOrder',
        kind: 'mutation',
        args: orderInput,
        // The Order button of the page: the order of the map, or the newest update first. Only the page reads it.
        handler: async ({ order: next }, w): Promise<{ ok: true, order: TreeOrder }> => {
          order = next
          const { order: _old, ...rest } = current
          const state: TrackerState = next === 'map' ? rest : { ...rest, order: next }
          await w.update(() => state)
          current = state
          written = JSON.stringify(state)
          return { ok: true, order: next }
        },
      },
      {
        name: 'setSearch',
        kind: 'mutation',
        args: searchInput,
        // An agent shows the operator a part of the tree: the page puts the text in its search field. Empty clears it.
        // The page does not call it: a search typed in the page stays in the page.
        handler: async ({ search: next }, w): Promise<{ ok: true, search: string }> => {
          search = next.trim()
          const { search: _old, ...rest } = current
          const state: TrackerState = search === '' ? rest : { ...rest, search }
          await w.update(() => state)
          current = state
          written = JSON.stringify(state)
          return { ok: true, search }
        },
      },
      {
        name: 'dropPr',
        kind: 'mutation',
        args: dropPrInput,
        // Drop a PR of Loose ends: the map records it as dropped, with its why. The PR stays open on GitHub.
        handler: async ({ pr, why }, w): Promise<{ ok: true, pr: number, file: string } | TrackerRefusal> => {
          if (!current.prs.some((item) => item.number === pr && item.state === 'open')) return { ok: false, code: 'not-in-state', message: `the tracker names no open PR #${String(pr)}` }
          const result = await changeMap((text) => editMapState(text, { pr }, 'dropped', why))
          if (!result.ok) return result
          const next = buildState(Date.now())
          await w.update(() => next)
          current = next
          written = JSON.stringify(next)
          return { ok: true, pr, file: result.file }
        },
      },
      {
        name: 'dismiss',
        kind: 'mutation',
        args: dismissInput,
        // Take chats out of needs you in the tracker only, until their next event. The chats stay as they are.
        handler: async ({ chats: ids }, w): Promise<{ ok: true, dismissed: string[] } | TrackerRefusal> => {
          if (repo === null || !settled || holding.size > 0) return { ok: false, code: 'not-ready', message: 'the tracker has not read the repository yet', nextStep: 'Wait for the first read, then try again.' }
          const known = new Map(current.chats.map((chat) => [chat.id, chat.activityAt ?? chat.lastAt]))
          const missing = ids.filter((id) => !known.has(id))
          if (missing.length > 0) return { ok: false, code: 'not-in-state', message: `the tracker names no chat ${missing.join(', ')}` }
          dismissed = { ...dismissed, ...Object.fromEntries(ids.map((id) => [id, known.get(id) ?? 0])) }
          changed = true
          const next = buildState(Date.now())
          await w.update(() => next)
          current = next
          written = JSON.stringify(next)
          return { ok: true, dismissed: ids }
        },
      },
      {
        name: 'open',
        kind: 'mutation',
        args: openInput,
        handler: async ({ target }): Promise<{ ok: true, opened: string } | TrackerRefusal> => {
          if (!targetsOf(current).has(target)) return { ok: false, code: 'not-in-state', message: `the tracker names no link or file ${JSON.stringify(target)}` }
          if (process.platform !== 'darwin') return { ok: false, code: 'unsupported', message: 'open works only on macOS' }
          let opened = target
          if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
            if (repo === null) return { ok: false, code: 'not-in-state', message: 'the folder of the repository is not set' }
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
    const stop = ctx.interval(() => { start() }, TICK_MS)
    start()
    return () => {
      stopped = true
      stop()
      watcher?.close()
      watcher = undefined
    }
  }, 'widget-tracker: the collector')
}
