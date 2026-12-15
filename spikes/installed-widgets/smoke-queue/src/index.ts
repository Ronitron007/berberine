/**
 * The widget `smoke-queue`: the queue of the machine smoke lock, and the switch of the operator that allows or blocks
 * smoke runs.
 *
 * Each agent takes the lock with `until mkdir /tmp/berberine-smoke.lock; do sleep 15; done` and frees it with `rmdir`
 * (`CLAUDE.md` `head.checks`). To block runs, the widget takes the lock itself, so each waiting loop keeps waiting and
 * no agent needs a change. The widget keeps the inode and the birth time of the folder that it made, and it removes
 * only that folder. When another run holds the lock at a block, the widget takes the lock as soon as that run frees it.
 * A loop polls every 15 s and the widget every 2 s, so the widget almost always wins that race, but not always.
 *
 * The queue comes from `ps`: a shell whose command has the `mkdir` of the lock is a waiter while its child is `sleep`,
 * else it runs. A `tools/smoke-*.mjs` process that no such shell started runs too.
 *
 * Tickets (`smoke_queue`): an agent files a ticket with `request`, the smoke master grants one ticket at a time, and
 * each requester reads its own result with `ticket`. While custody is on, the widget keeps the lock folder, so no loop
 * can take it. It frees the folder only for a release job (a `Runner.Worker` process) while no ticket is granted.
 */
import type { WidgetContext } from 'berberine:widget'
import { execFile } from 'node:child_process'
import { mkdir, readFile, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { z } from 'zod'

const SLUG = 'smoke-queue'
const LOCK = '/tmp/berberine-smoke.lock'
/** The owner file of a release run (`packaged_app.release_build`). */
const OWNER = '/tmp/berberine-smoke.lock.owner'
const TICK_MS = 2000
const PS = '/bin/ps'
const LOOP = /mkdir\s+["']?\/tmp\/berberine-smoke\.lock(?![\w.])/
const SCRIPT = /tools\/(smoke-[a-z-]+|widgets-mcp-port)\.mjs/
/** A check that boots the app or a host: while one runs, no grant, and a grant does not expire. */
const SMOKE = /^(\S*\/)?node(\s+-\S+)*\s+(\S*\/)?tools\/(smoke-[\w-]+|widgets-[\w-]+|canvas|connect-adapter|host-log|kit-charts|kit-service|page-rebuild|react-copies|rename-migration|ui-sdk-parts)\.mjs|^(\S*\/)?(node|pnpm)\s.*\bpackage:mac/
/** A job of the self-hosted runner, such as the release build, which takes the lock with its own `mkdir`. */
const RELEASE_JOB = /^\S*\/Runner\.Worker(\s|$)/
const KEEP_CLOSED = 20
const GRACE_MS = 5 * 60_000

interface Hold { ino: number, birth: number, at: number }
/** A daily no-ask window in local time, `HH:MM` to `HH:MM`. An end before the start runs past midnight. */
interface Window { start: string, end: string }
interface Run { pid: number, where: string, age: string, what: string }
type TicketStatus = 'queued' | 'granted' | 'done' | 'rejected' | 'cancelled' | 'expired'
interface Ticket {
  id: string
  by: string
  mode: 'master' | 'own'
  branch: string
  sha: string
  worktree?: string
  commands: string[]
  notes?: string
  minutes: number
  /** 0 is first. */
  priority: number
  status: TicketStatus
  at: number
  grantedAt?: number
  /** Since when `ps` shows no smoke run for this grant. Absent while one shows. */
  idleSince?: number
  endedAt?: number
  verdict?: 'pass' | 'fail' | 'error'
  report?: string
  reason?: string
}
interface State {
  /** The switch of the operator. */
  allowed: boolean
  /** The lock folder that the widget made to block runs. */
  hold: Hold | null
  /** free, blocked (the widget holds the lock), or held (a run holds it). */
  lock: 'free' | 'blocked' | 'held'
  lockText: string
  lockNote: string
  note: string
  waiting: Run[]
  running: Run[]
  /** The text of the chip. */
  chip: string
  /** The daily windows in which a chat can start a run without asking the operator. */
  windows?: Window[]
  /** True when runs are allowed and the time is in a window: a chat can run without asking. */
  noAsk?: boolean
  windowText?: string
  windowOptions?: string[]
  /** The open tickets and the last closed ones. A state from before the tickets has none of these keys. */
  tickets?: Ticket[]
  nextId?: number
  /** True: the widget keeps the lock folder, and runs go through tickets. */
  custody?: boolean
  /** The time of the last call of the smoke master, in ms. */
  masterSeen?: number | null
}

const INITIAL: State = {
  allowed: true, hold: null, lock: 'free', lockText: 'Free', lockNote: '', note: 'Agents can take the lock.',
  waiting: [], running: [], chip: 'allowed', windows: [], noAsk: false, windowText: 'None. Each chat asks you first.', windowOptions: [],
  tickets: [], nextId: 1, custody: false, masterSeen: null,
}

const isOpen = (t: Ticket): boolean => t.status === 'queued' || t.status === 'granted'
const grantedOf = (s: State): Ticket | undefined => (s.tickets ?? []).find((t) => t.status === 'granted')
/** The queued tickets in grant order: priority, then age. */
export const queuedOf = (s: State): Ticket[] => (s.tickets ?? []).filter((t) => t.status === 'queued')
  .sort((a, b) => a.priority - b.priority || a.at - b.at || Number(a.id.slice(1)) - Number(b.id.slice(1)))
/** The open tickets and the last `KEEP_CLOSED` closed ones, in their order. */
function trim(tickets: Ticket[]): Ticket[] {
  const keep = new Set(tickets.filter((t) => !isOpen(t)).sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0)).slice(-KEEP_CLOSED))
  return tickets.filter((t) => isOpen(t) || keep.has(t))
}
function find(s: State, id: string): Ticket {
  const t = (s.tickets ?? []).find((x) => x.id === id)
  if (t === undefined) throw new Error(`no ticket ${id}; the widget keeps the open tickets and the last ${String(KEEP_CLOSED)} closed ones`)
  return t
}
const edit = (s: State, id: string, fn: (t: Ticket) => Ticket): State => ({ ...s, tickets: trim((s.tickets ?? []).map((t) => (t.id === id ? fn(t) : t))) })

/** True when the widget must keep the lock folder. */
export function wantHold(s: State, releaseJob: boolean): boolean {
  return !s.allowed || (s.custody === true && !(releaseJob && grantedOf(s) === undefined))
}

export function ago(at: number | null | undefined, now: number): string {
  if (at === null || at === undefined) return 'never'
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return '< 1 min ago'
  if (minutes < 60) return `${String(minutes)} min ago`
  return `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min ago`
}

function chipOf(s: State, now: Date): string {
  const queued = queuedOf(s).length
  const head = s.allowed ? (inWindow(s.windows ?? [], now) ? 'no-ask' : 'allowed') : 'blocked'
  return `${head}${grantedOf(s) === undefined ? '' : ' · 1 granted'}${queued > 0 ? ` · ${String(queued)} queued` : ''}${s.waiting.length > 0 ? ` · ${String(s.waiting.length)} waiting` : ''}`
}
/** The chip of a state that a write changed. */
const fin = (s: State): State => ({ ...s, chip: chipOf(s, new Date()) })

const ticketOut = (s: State, t: Ticket, now: number): Record<string, unknown> => ({
  ...t,
  position: t.status === 'queued' ? queuedOf(s).indexOf(t) + 1 : null,
  allowed: s.allowed,
  masterSeen: ago(s.masterSeen, now),
  ...(t.status === 'granted' ? { env: 'BERBERINE_SMOKE_LOCK_HELD=1' } : {}),
})

/** The derived fields of the program. */
function view(s: State, now: number): Record<string, unknown> {
  const open = [...(grantedOf(s) === undefined ? [] : [grantedOf(s) as Ticket]), ...queuedOf(s)]
  const closed = (s.tickets ?? []).filter((t) => !isOpen(t)).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)).slice(0, 5)
  return {
    masterText: `Smoke master seen ${ago(s.masterSeen, now)}`,
    custodyText: s.custody === true ? 'Custody on: runs go through tickets.' : 'Custody off: agents take the lock by themselves.',
    queue: open.map((t) => ({ id: t.id, by: t.by, mode: t.mode, priority: `P${String(t.priority)}`, status: t.status })),
    results: closed.map((t) => ({ id: t.id, by: t.by, result: t.verdict ?? t.status })),
  }
}

/** What one tick saw on disk and in `ps`. */
interface Seen { hold: Hold | null, lock: State['lock'], lockText: string, lockNote: string, waiting: Run[], running: Run[], smokeRun: boolean }

/** The state after a tick: the fields of `seen`, and the expiry of a grant. It derives each other field from `s`. */
export function settle(s: State, seen: Seen, now: number): State {
  let tickets = s.tickets ?? []
  const g = grantedOf(s)
  if (g !== undefined) {
    // A ticket with serial runs has gaps, so only a long gap after the time limit ends its grant.
    const { idleSince: was, ...rest } = g
    const idleSince = seen.smokeRun ? undefined : was ?? now
    const next: Ticket = idleSince === undefined ? rest : { ...rest, idleSince }
    const expired = idleSince !== undefined && now - idleSince >= GRACE_MS && now - (g.grantedAt ?? now) > g.minutes * 60_000 + GRACE_MS
    tickets = tickets.map((t) => (t === g ? (expired ? { ...next, status: 'expired' as const, endedAt: now } : next) : t))
    if (expired) tickets = trim(tickets)
  }
  const { smokeRun: _smokeRun, ...fields } = seen
  const note = s.allowed
    ? (seen.lock === 'blocked' ? 'The widget holds the lock. File a ticket with request.' : seen.lock === 'free' ? 'Agents can take the lock.' : 'Agents take the lock in turn.')
    : (seen.lock === 'blocked' ? 'This widget holds the lock. Each agent waits until you allow runs.' : 'A run holds the lock. This widget takes it when that run ends.')
  return fin({ ...s, ...fields, note, tickets, nextId: s.nextId ?? 1, custody: s.custody ?? false, masterSeen: s.masterSeen ?? null, windows: s.windows ?? [], ...windowFields(s.windows ?? [], s.allowed, new Date(now)) })
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/
const MAX_WINDOWS = 6
const minutesOf = (hhmm: string): number => { const m = HHMM.exec(hhmm); return m === null ? -1 : Number(m[1]) * 60 + Number(m[2]) }
/** `1`, `06`, `1:30`, or `13:05` as `HH:MM`, or undefined when it is not a time of day. */
export function normalize(text: string): string | undefined {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*$/.exec(text)
  if (m === null) return undefined
  const h = Number(m[1])
  const min = m[2] === undefined ? 0 : Number(m[2])
  if (h > 23 || min > 59) return undefined
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}
const labelOf = (w: Window): string => `${w.start}–${w.end}`

/** True when the local time `now` is in one of `windows`. */
export function inWindow(windows: readonly Window[], now: Date): boolean {
  const t = now.getHours() * 60 + now.getMinutes()
  return windows.some((w) => {
    const a = minutesOf(w.start)
    const b = minutesOf(w.end)
    return a <= b ? t >= a && t < b : t >= a || t < b
  })
}

/** The derived fields of the windows. */
function windowFields(windows: readonly Window[], allowed: boolean, now: Date): Pick<State, 'noAsk' | 'windowText' | 'windowOptions'> {
  return {
    noAsk: allowed && inWindow(windows, now),
    windowText: windows.length === 0 ? 'None. Each chat asks you first.' : `Daily: ${windows.map(labelOf).join(', ')}`,
    windowOptions: windows.map(labelOf),
  }
}

const PROGRAM = `root = Card([CardHeader("Smoke queue", "The machine lock of app and smoke runs"), banner, Row([allowBtn, blockBtn]), Separator(), TextContent("No-ask hours", "small-heavy"), TextContent(s.windowText, "small"), Row([Select("From", hours, $start), Select("To", hours, $end), Button("Add", Action([@Run(addW), @Run(s)]), "secondary")]), rmSelect, Separator(), Stat("Lock", s.lockText, s.lockNote), TextContent(s.custodyText, "small"), TextContent(s.masterText, "small"), TextContent("Tickets", "small-heavy"), ticketList, TextContent("Last results", "small-heavy"), resultList, Separator(), TextContent("Running", "small-heavy"), runList, TextContent("Waiting", "small-heavy"), waitList])
s = Query("get", {}, {allowed: true, lock: "free", lockText: "Free", lockNote: "", note: "", waiting: [], running: [], chip: "", noAsk: false, windowText: "", windowOptions: [], custodyText: "", masterText: "", queue: [], results: []}, 2)
banner = !s.allowed ? Alert("Smoke runs blocked", s.note, "warning") : s.noAsk ? Alert("No-ask hours now", "A chat can start a smoke or app run without asking you.", "success") : Alert("Smoke runs allowed", "No run needs a question to you. " + s.note, "info")
$start = "01:00"
$end = "06:00"
hours = ["00:00", "01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00", "08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00"]
$rm = null
addW = Mutation("addWindow", {start: $start, end: $end})
rmW = Mutation("removeWindow", {label: $rm})
rmSelect = @Count(s.windowOptions) == 0 ? null : Select("Remove a window", s.windowOptions, $rm, Action([@Run(rmW), @Run(s)]), $rm)
allowBtn = Button("Allow", Action([@Run(allow), @Run(s)]), s.allowed ? "default" : "outline")
blockBtn = Button("Block", Action([@Run(block), @Run(s)]), s.allowed ? "outline" : "destructive")
allow = Mutation("allow", {confirm: true})
block = Mutation("block", {confirm: true})
runList = @Count(s.running) == 0 ? Empty("No run", "A smoke or app run that holds the lock shows here.") : List(@Each(s.running, "r", Row([TextContent(r.where + " · " + r.what), Badge(r.age, "secondary")])))
ticketList = @Count(s.queue) == 0 ? Empty("No ticket", "An agent files a ticket with request.") : List(@Each(s.queue, "t", Row([TextContent(t.id + " · " + t.by + " · " + t.mode), Badge(t.priority, "outline"), Badge(t.status, "secondary")])))
resultList = @Count(s.results) == 0 ? Empty("No result yet") : List(@Each(s.results, "r", Row([TextContent(r.id + " · " + r.by), Badge(r.result, "secondary")])))
waitList = @Count(s.waiting) == 0 ? Empty("No one waits", "An agent that waits for the lock shows here.") : List(@Each(s.waiting, "q", Row([TextContent(q.where), Badge(q.age, "outline")])))
`

/** Run a program with no shell. Gives its stdout, also when it exits non-zero (lsof does when a pid ended). */
function run(file: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 5000, maxBuffer: 4 << 20, encoding: 'utf8' }, (_error, stdout) => { resolve(stdout) })
  })
}

/** A file in the folder of the widget, so a plain `rmdir` of another agent fails. Its name tells why. */
const MARK = `${LOCK}/held-by-smoke-queue-do-not-remove`
const free = async (): Promise<void> => {
  await unlink(MARK).catch(() => {})
  await rmdir(LOCK)
}
const marked = (): Promise<boolean> => stat(MARK).then(() => true, () => false)

async function lockStat(): Promise<{ ino: number, birth: number } | null> {
  try {
    const st = await stat(LOCK)
    return st.isDirectory() ? { ino: st.ino, birth: st.birthtimeMs } : null
  } catch {
    return null
  }
}

const same = (a: { ino: number, birth: number } | null, b: Hold | null): boolean => a !== null && b !== null && a.ino === b.ino && a.birth === b.birth

/** `[[dd-]hh:]mm:ss` of `ps` as a short age. */
export function age(etime: string): string {
  const [days, rest] = etime.includes('-') ? etime.split('-') : ['0', etime]
  const parts = (rest ?? '').split(':').map(Number).reverse()
  const minutes = (parts[1] ?? 0) + (parts[2] ?? 0) * 60 + Number(days) * 1440
  if (minutes < 1) return '< 1 min'
  if (minutes < 60) return `${String(minutes)} min`
  return `${String(Math.floor(minutes / 60))} h ${String(minutes % 60)} min`
}

/** The worktree or folder name of a working folder. */
export function where(cwd: string): string {
  const match = /\/\.(?:claude\/)?worktrees\/([^/]+)/.exec(cwd)
  if (match?.[1] !== undefined) return match[1]
  const name = cwd.split('/').filter(Boolean).at(-1)
  return name ?? cwd
}

interface Proc { pid: number, ppid: number, etime: string, command: string }

export function parsePs(text: string): Proc[] {
  const out: Proc[] = []
  for (const line of text.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line)
    if (match === null) continue
    out.push({ pid: Number(match[1]), ppid: Number(match[2]), etime: match[3] ?? '', command: match[4] ?? '' })
  }
  return out
}

/** The waiters and the runs of the lock, from `ps`. */
export function classify(procs: Proc[]): { waiting: Proc[], running: (Proc & { what: string })[] } {
  const loops = procs.filter((p) => LOOP.test(p.command))
  const loopPids = new Set(loops.map((p) => p.pid))
  const parent = new Map(procs.map((p) => [p.pid, p.ppid]))
  /** The pids above `pid`, nearest first. */
  const above = (pid: number): number[] => {
    const out: number[] = []
    for (let at = parent.get(pid); at !== undefined && at > 1 && out.length < 32; at = parent.get(at)) out.push(at)
    return out
  }
  // A loop shell inside another loop shell (for example `zsh -c` under an `eval`) counts once, as the outer one.
  const outer = loops.filter((p) => !above(p.pid).some((pid) => loopPids.has(pid)))
  const waiting: Proc[] = []
  const running: (Proc & { what: string })[] = []
  for (const loop of outer) {
    const below = procs.filter((p) => above(p.pid).includes(loop.pid))
    if (below.length === 0 || below.some((p) => /^(\/bin\/)?sleep\b/.test(p.command))) waiting.push(loop)
    else running.push({ ...loop, what: SCRIPT.exec(loop.command)?.[1] ?? below.map((p) => SCRIPT.exec(p.command)?.[1]).find((x) => x !== undefined) ?? 'a run' })
  }
  for (const p of procs) {
    const script = SCRIPT.exec(p.command)
    if (script === null || !/\bnode\b/.test(p.command)) continue
    const up = above(p.pid)
    if (up.some((pid) => loopPids.has(pid))) continue
    if (procs.some((q) => up.includes(q.pid) && SCRIPT.test(q.command))) continue
    running.push({ ...p, what: script[1] ?? 'a run' })
  }
  return { waiting, running }
}

/** The smoke runs that `ps` shows. */
export const smokeRuns = (procs: readonly Proc[]): Proc[] => procs.filter((p) => SMOKE.test(p.command))
export const releaseJob = (procs: readonly Proc[]): boolean => procs.some((p) => RELEASE_JOB.test(p.command))

/** The working folder of each pid, from `lsof`. */
async function cwds(pids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  if (pids.length === 0) return out
  const text = await run('/usr/sbin/lsof', ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fpn'])
  let pid = 0
  for (const line of text.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1))
    else if (line.startsWith('n') && pid > 0) out.set(pid, line.slice(1))
  }
  return out
}

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  /** The last state that this bundle read or wrote. */
  let known: State | undefined
  let busy = false

  async function tick(): Promise<void> {
    if (busy) return
    busy = true
    try {
      known ??= await ctx.widgets.update<State>(SLUG, (s) => s)
      const procs = parsePs(await run(PS, ['-axo', 'pid=,ppid=,etime=,command=']))
      const want = wantHold(known, releaseJob(procs))
      let hold = known.hold
      let st = await lockStat()
      if (hold !== null && !same(st, hold)) hold = null
      // The marker shows that the folder is the widget's, also when a stop or an error lost the record.
      if (hold === null && st !== null && await marked()) hold = { ino: st.ino, birth: st.birth, at: Date.now() }
      if (want && hold === null && st === null) {
        try {
          await mkdir(LOCK)
          st = await lockStat()
          if (st !== null) hold = { ino: st.ino, birth: st.birth, at: Date.now() }
          // With no marker the folder is still the widget's, only not safe from a plain rmdir.
          await writeFile(MARK, '').catch((error: unknown) => { ctx.logger.warn('smoke-queue: could not mark the lock', error) })
          ctx.logger.info('smoke-queue: took the lock')
        } catch {
          // A run took the lock first. The next tick tries again.
        }
      }
      if (!want && hold !== null) {
        if (same(await lockStat(), hold)) await free()
        ctx.logger.info('smoke-queue: freed the lock')
        hold = null
        st = await lockStat()
      }
      const { waiting, running } = classify(procs)
      const dirs = await cwds([...waiting, ...running].map((p) => p.pid))
      const label = (p: Proc): string => where(dirs.get(p.pid) ?? '?')
      let owner = ''
      try { owner = (await readFile(OWNER, 'utf8')).trim() } catch { /* No release run. */ }

      const lock: State['lock'] = hold !== null ? 'blocked' : st !== null ? 'held' : 'free'
      const seen: Seen = {
        hold,
        lock,
        lockText: lock === 'blocked' ? 'Held by this widget' : lock === 'held' ? (owner === '' ? 'Held by a run' : 'Held by a release run') : 'Free',
        lockNote: lock === 'held' && running.length > 0 ? running.map(label).join(', ') : lock === 'held' && owner !== '' ? owner.slice(0, 80) : '',
        waiting: waiting.map((p) => ({ pid: p.pid, where: label(p), age: age(p.etime), what: 'waits' })),
        running: running.map((p) => ({ pid: p.pid, where: label(p), age: age(p.etime), what: p.what })),
        smokeRun: smokeRuns(procs).length > 0,
      }
      if (JSON.stringify(settle(known, seen, Date.now())) === JSON.stringify(known)) return
      // Derive from the stored state: a call can change it while this tick runs.
      known = await ctx.widgets.update<State>(SLUG, (s) => settle(s, seen, Date.now()))
    } finally {
      busy = false
    }
  }

  const later = (): void => { ctx.timeout(() => { tick().catch((error: unknown) => { ctx.logger.warn('smoke-queue: tick failed', error) }) }, 0) }

  ctx.widgets.register({
    slug: SLUG,
    title: 'Smoke queue',
    program: PROGRAM,
    window: { layer: 'normal', width: 340, height: 420, resizable: true, chip: 'chip' },
    initialState: INITIAL,
    actions: [
      { name: 'get', kind: 'query', handler: (_args, w) => ({ ...w.state, ...view(w.state, Date.now()) }) },
      {
        name: 'status',
        kind: 'query',
        handler: (_args, w) => ({
          allowed: w.state.allowed,
          noAsk: w.state.allowed && inWindow(w.state.windows ?? [], new Date()),
          windows: (w.state.windows ?? []).map(labelOf),
          lock: w.state.lock, waiting: w.state.waiting.length, running: w.state.running.length, note: w.state.note,
          custody: w.state.custody === true,
          queued: queuedOf(w.state).length,
          granted: grantedOf(w.state)?.id ?? null,
          masterSeen: ago(w.state.masterSeen, Date.now()),
          rule: 'Never mkdir or rmdir /tmp/berberine-smoke.lock. To run a smoke or app check, file a ticket with request, then wait with widget_await and read it with ticket. See CLAUDE.md head.smoke_queue. Only the operator calls allow, block, custody, addWindow, and removeWindow.',
        }),
      },
      {
        name: 'allow',
        kind: 'mutation',
        args: z.object({ confirm: z.literal(true) }),
        handler: async (_args, w) => {
          known = await w.update((s) => fin({ ...s, allowed: true, note: 'Allowed.', ...windowFields(s.windows ?? [], true, new Date()) }))
          later()
          return { allowed: true }
        },
      },
      {
        name: 'block',
        kind: 'mutation',
        args: z.object({ confirm: z.literal(true) }),
        handler: async (_args, w) => {
          known = await w.update((s) => fin({ ...s, allowed: false, note: 'Blocked. The widget takes the lock when it is free.', ...windowFields(s.windows ?? [], false, new Date()) }))
          later()
          return { allowed: false }
        },
      },
      {
        name: 'addWindow',
        kind: 'mutation',
        args: z.object({ start: z.string().max(8), end: z.string().max(8) }),
        handler: async (args, w) => {
          const start = normalize(args.start)
          const end = normalize(args.end)
          if (start === undefined || end === undefined) throw new Error('give the start and the end as an hour of the day, such as 1, 06, or 13:30')
          if (start === end) throw new Error('the start and the end are the same; give a window of at least one minute')
          const windows = w.state.windows ?? []
          if (windows.length >= MAX_WINDOWS) throw new Error(`there are ${String(MAX_WINDOWS)} windows; remove one first`)
          if (windows.some((x) => x.start === start && x.end === end)) return { windows: windows.map(labelOf) }
          const next = [...windows, { start, end }].sort((a, b) => minutesOf(a.start) - minutesOf(b.start))
          known = await w.update((s) => ({ ...s, windows: next, ...windowFields(next, s.allowed, new Date()) }))
          return { windows: next.map(labelOf) }
        },
      },
      {
        name: 'removeWindow',
        kind: 'mutation',
        args: z.object({ label: z.string().min(1) }),
        handler: async ({ label }, w) => {
          const next = (w.state.windows ?? []).filter((x) => labelOf(x) !== label)
          known = await w.update((s) => ({ ...s, windows: next, ...windowFields(next, s.allowed, new Date()) }))
          return { windows: next.map(labelOf) }
        },
      },
      {
        name: 'custody',
        kind: 'mutation',
        args: z.object({ on: z.boolean(), confirm: z.literal(true) }),
        handler: async ({ on }, w) => {
          const g = grantedOf(w.state)
          if (!on && g !== undefined) throw new Error(`${g.id} is granted; finish, reject, or cancel it before custody goes off`)
          known = await w.update((s) => fin({ ...s, custody: on }))
          later()
          return { custody: on }
        },
      },
      {
        name: 'request',
        kind: 'mutation',
        args: z.object({
          by: z.string().min(1).max(80),
          mode: z.enum(['master', 'own']),
          branch: z.string().min(1).max(200),
          sha: z.string().regex(/^[0-9a-f]{7,40}$/i),
          worktree: z.string().min(1).max(500).optional(),
          commands: z.array(z.string().min(1).max(500)).min(1).max(12),
          notes: z.string().max(1000).optional(),
          minutes: z.number().int().min(1).max(120),
        }),
        handler: async (args, w) => {
          const id = `T${String(w.state.nextId ?? 1)}`
          const ticket: Ticket = { ...args, id, priority: 2, status: 'queued', at: Date.now() }
          known = await w.update((s) => fin({ ...s, nextId: (s.nextId ?? 1) + 1, tickets: trim([...(s.tickets ?? []), ticket]) }))
          later()
          return {
            id,
            position: queuedOf(known).findIndex((t) => t.id === id) + 1,
            allowed: known.allowed,
            masterSeen: ago(known.masterSeen, Date.now()),
            next: `Run \`node ~/berberine-widgets/smoke-queue/wait.mjs ticket ${id}\` in a background shell. Or loop: widget_await with slugs ["smoke-queue"], kinds ["call"], actions ["grant", "finish", "reject", "cancel"], then call the query ticket with {id: "${id}"} after each round. Stop at done, rejected, cancelled, or expired.${args.mode === 'own' ? ' At granted, run your commands with BERBERINE_SMOKE_LOCK_HELD=1, then call finish.' : ''}`,
          }
        },
      },
      {
        name: 'ticket',
        kind: 'query',
        args: z.object({ id: z.string().min(1) }),
        handler: ({ id }, w) => ticketOut(w.state, find(w.state, id), Date.now()),
      },
      {
        name: 'queue',
        kind: 'query',
        handler: (_args, w) => {
          const now = Date.now()
          const g = grantedOf(w.state)
          return {
            queued: queuedOf(w.state).map((t) => ticketOut(w.state, t, now)),
            granted: g === undefined ? null : ticketOut(w.state, g, now),
            allowed: w.state.allowed,
            custody: w.state.custody === true,
            masterSeen: ago(w.state.masterSeen, now),
          }
        },
      },
      {
        name: 'prioritize',
        kind: 'mutation',
        args: z.object({ id: z.string().min(1), priority: z.number().int().min(0).max(3) }),
        handler: async ({ id, priority }, w) => {
          if (find(w.state, id).status !== 'queued') throw new Error(`${id} is not queued`)
          known = await w.update((s) => fin({ ...edit(s, id, (t) => ({ ...t, priority })), masterSeen: Date.now() }))
          return ticketOut(known, find(known, id), Date.now())
        },
      },
      {
        name: 'grant',
        kind: 'mutation',
        args: z.object({ id: z.string().min(1) }),
        handler: async ({ id }, w) => {
          if (!w.state.allowed) throw new Error('runs are blocked; only the operator can allow them')
          const t = find(w.state, id)
          if (t.status !== 'queued') throw new Error(`${id} is ${t.status}, not queued`)
          const g = grantedOf(w.state)
          if (g !== undefined) throw new Error(`${g.id} is granted; finish, reject, or cancel it first`)
          if (w.state.custody !== true) throw new Error('custody is off; the smoke master turns it on with custody {on: true, confirm: true}')
          if (!same(await lockStat(), w.state.hold)) throw new Error('the widget does not hold the lock folder now (a release job or another run has it); grant again when the widget holds it')
          const runs = smokeRuns(parsePs(await run(PS, ['-axo', 'pid=,ppid=,etime=,command='])))
          if (runs.length > 0) throw new Error(`a smoke run is visible in ps (pid ${runs.map((p) => String(p.pid)).join(', ')}); grant again when it ends`)
          const now = Date.now()
          known = await w.update((s) => fin({ ...edit(s, id, (x) => ({ ...x, status: 'granted', grantedAt: now })), masterSeen: now }))
          later()
          return ticketOut(known, find(known, id), now)
        },
      },
      {
        name: 'finish',
        kind: 'mutation',
        args: z.object({ id: z.string().min(1), verdict: z.enum(['pass', 'fail', 'error']), report: z.string().max(4000) }),
        handler: async ({ id, verdict, report }, w) => {
          const t = find(w.state, id)
          if (t.status !== 'granted') throw new Error(`${id} is ${t.status}; only a granted ticket can finish`)
          known = await w.update((s) => fin(edit(s, id, (x) => ({ ...x, status: 'done', verdict, report, endedAt: Date.now() }))))
          later()
          return ticketOut(known, find(known, id), Date.now())
        },
      },
      {
        name: 'reject',
        kind: 'mutation',
        args: z.object({ id: z.string().min(1), reason: z.string().min(1).max(1000) }),
        handler: async ({ id, reason }, w) => {
          const t = find(w.state, id)
          if (!isOpen(t)) throw new Error(`${id} is ${t.status} already`)
          const now = Date.now()
          known = await w.update((s) => fin({ ...edit(s, id, (x) => ({ ...x, status: 'rejected', reason, endedAt: now })), masterSeen: now }))
          later()
          return ticketOut(known, find(known, id), now)
        },
      },
      {
        name: 'cancel',
        kind: 'mutation',
        args: z.object({ id: z.string().min(1) }),
        handler: async ({ id }, w) => {
          const t = find(w.state, id)
          if (!isOpen(t)) throw new Error(`${id} is ${t.status} already`)
          known = await w.update((s) => fin(edit(s, id, (x) => ({ ...x, status: 'cancelled', endedAt: Date.now() }))))
          later()
          return ticketOut(known, find(known, id), Date.now())
        },
      },
      {
        name: 'beat',
        kind: 'mutation',
        handler: async (_args, w) => {
          known = await w.update((s) => ({ ...s, masterSeen: Date.now() }))
          return { masterSeen: ago(known.masterSeen, Date.now()) }
        },
      },
      {
        name: 'refresh',
        kind: 'mutation',
        handler: (_args, w) => { known = w.state; later(); return { started: true } },
      },
    ],
  })
  ctx.effect(() => () => {
    // At a stop, free the folder of the widget, unless runs are blocked or a granted run uses it.
    const s = known
    if (s === undefined || s.hold === null || !s.allowed || grantedOf(s) !== undefined) return
    const hold = s.hold
    lockStat().then(async (st) => { if (same(st, hold)) await free() }).catch((error: unknown) => { ctx.logger.warn('smoke-queue: could not free the lock', error) })
  }, 'smoke-queue lock')
  ctx.interval(() => { tick().catch((error: unknown) => { ctx.logger.warn('smoke-queue: tick failed', error) }) }, TICK_MS)
  later()
}
