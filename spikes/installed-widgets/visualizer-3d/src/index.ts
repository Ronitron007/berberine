/**
 * 3D Visualizer: the page draws a scene of simple solids in 3D and keeps a history of scenes. An agent draws with
 * setScene. A Claude model can still build a scene through the widget bus (see model.ts and bus.ts).
 *
 * The request runs in the background: `act` opens a job and returns at once, the answer lands with
 * ctx.widgets.update, and the page polls `view` every second. A scene request can take a minute, longer than the
 * time limit of one action.
 *
 * Actions
 *   view      the screen: the job, the scene on screen and the history (no scenes)
 *   models    the Claude models by the alias of the Claude Code CLI, then the Venice text models with prices
 *   act       one operation of the page, see reduce in state.ts
 *   setScene  for an agent: put a scene that it wrote on screen.
 *
 * Widget bus: other widgets ask for a build through Claude Bridge (see bus.ts). The inbox is read each second.
 *   build  { prompt, change? }  start a build, or a change of the scene on screen. The answers to the request are
 *          accepted { job, detail, model }, progress { stage }, then done { title, parts, chapters, warned } or failed { error }.
 *   status {}                   the job and the title of the scene on screen The open page runs verify on it first, see page/verify.ts
 */
import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'
import { normalize, type Obj, type Scene } from './scene'
import { animateFixPrompt, animatePrompt, ANIMATE_SCHEMA, ANIMATE_SYSTEM, blame, fixPrompt, GROUP_SCHEMA, GROUP_SYSTEM, groupPrompt, merge, PLAN_PROMPT, PLAN_SCHEMA, readAnimation, readGroup, readPlan, type Plan } from './plan'
import { fail, finish, initialState, progress, put, recover, reduce, refuse, shown, type Notice, type Start, type State, type Verdict } from './state'
import { askJson, askPart, ModelError, DEFAULT_MODEL, generateScene, HAS_VENICE, MODELS, pickModel, spent, VENICE, type Read } from './model'
import { veniceModels } from './venice'
import { BRIDGE_TOKEN } from './bridgetoken'
import { Bus, type BusMsg, type BusOp } from './bus'

const SLUG = 'visualizer-3d'
const bridgeReady = BRIDGE_TOKEN.trim() !== ''
const ready = (model: string) => pickModel(model).startsWith(VENICE) ? HAS_VENICE : bridgeReady
const BUS_OPS: BusOp[] = [
  { name: 'build', description: 'Build a 3D scene of anything from a prompt, with parts you can click and an animation timeline. args { prompt: string, change?: boolean }: change true changes the scene on screen instead of a new one. Answers: accepted, progress, then done or failed.', args: { prompt: 'string', change: 'boolean?' } },
  { name: 'status', description: 'The current job and the scene on screen. args {}.', args: {} },
]
/** A slow Venice model writes one scene in about 3 minutes, so a build with fix rounds needs room. */
const JOB_LIMIT_MS = 900_000
/** How many group requests run at the same time. */
const PARALLEL = 4
/** How long setScene waits for the page to send the verdict of verify. */
const VERIFY_WAIT_MS = 12_000
/** How many times a job sends a scene that fails verify back to the model. */
const FIX_ROUNDS = 2
const FIX_PROMPT = `The checker of the viewer refused this scene. Fix every problem in the list below. Move, resize or re-parent the parts named in each problem, so that solid parts touch but do not overlap. A part fixed onto another part, such as a blade on a hub, sits next to it, not inside it. Keep every other part as it is.`

const PROGRAM = `root = Card([app])
$op = ""
v = Query("view", {}, {t: "loading"}, 1)
act = Mutation("act", {op: $op})
app = Viz(v, $op, Action([@Run(act), @Run(v)]))
`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const running = new Map<number, AbortController>()

  function message(e: unknown, ac: AbortController): string {
    if (ac.signal.aborted) return `The model gave no answer in time. Try a faster model, the Quick build or a smaller scene.`
    if (e instanceof ModelError) return e.message
    return `The request failed: ${e instanceof Error ? e.message : String(e)}`
  }

  /**
   * The scenes that setScene sent and that wait for the page to run verify, by check id. They live here, not in the
   * state, because setScene is a query and a query cannot write. The act mutation that brings the verdict writes the result.
   */
  /** quiet: a check of a scene that a job made. Its verdict goes only to the job, which fixes the scene or shows it. */
  interface Check { id: number; scene: Scene | null; error: string | null; token: string | null; prompt: string; quiet: boolean; done: (v: Verdict) => void }
  const checks = new Map<number, Check>()
  let nextCheck = 1
  /**
   * The last question about a part, for the scene with id rev. It lives here, not in the state: it is a passing answer,
   * not part of the history.
   */
  interface Asked { id: number; rev: number; part: number; question: string; status: 'working' | 'done' | 'failed'; text: string; usd: number | null }
  let asked: Asked | null = null
  let askAbort: AbortController | null = null

  async function ask(a: Asked, scene: Scene, model: string): Promise<void> {
    askAbort?.abort()
    const ac = new AbortController()
    askAbort = ac
    const stop = ctx.timeout(() => ac.abort(), 120_000)
    try {
      const text = await askPart({ model: pickModel(model), scene, part: a.part, question: a.question, signal: ac.signal })
      if (asked?.id === a.id) asked = { ...a, status: 'done', text, usd: spent(ac.signal) }
    } catch (e) {
      if (asked?.id === a.id) asked = { ...a, status: 'failed', text: message(e, ac) }
    } finally {
      stop()
    }
  }

  /** The notice of a check that got no verdict. It lives here for the same reason, until the next scene or Close. */
  let orphan: Notice | null = null

  /** The verdict of the open page on a scene, or null when no page answers in time. */
  async function pageVerify(scene: Scene): Promise<Verdict | null> {
    const id = nextCheck++
    let stop = () => {}
    const verdict = await new Promise<Verdict | null>((resolve) => {
      checks.set(id, { id, scene, error: null, token: null, prompt: '', quiet: true, done: resolve })
      stop = ctx.timeout(() => resolve(null), VERIFY_WAIT_MS)
    })
    stop()
    checks.delete(id)
    return verdict
  }

  interface Built { scene: Scene; usd: number | null; left: string | null }
  const stage = (start: Start, text: string) => {
    tell(start.job.id, 'progress', { stage: text })
    return ctx.widgets.update<State>(SLUG, (s) => progress(s, start.job.id, text))
  }

  const bus = new Bus(SLUG, BRIDGE_TOKEN)
  /** The widget that asked for each job over the bus, and the id of its request. */
  const callers = new Map<number, { to: string; re: number }>()
  /** Answer the widget that asked for a job, if one did. */
  const tell = (job: number, op: string, args: unknown) => {
    const c = callers.get(job)
    if (c) bus.send(c.to, op, args, c.re).catch((e) => ctx.logger.warn('bus', String(e)))
  }

  async function onMessage(m: BusMsg): Promise<void> {
    if (m.re !== null) return
    const reply = (op: string, args: unknown) => bus.send(m.from, op, args, m.id).catch((e) => ctx.logger.warn('bus', String(e)))
    const a = (m.args ?? {}) as Record<string, unknown>
    if (m.op === 'status') {
      let st: State | null = null
      await ctx.widgets.update<State>(SLUG, (s) => { st = s; return s })
      const s = st as State | null
      return void reply('status', { job: s?.job.status ?? 'idle', stage: s?.job.stage ?? '', prompt: s?.job.prompt ?? '', scene: s ? shown(s)?.scene.title ?? null : null })
    }
    if (m.op !== 'build') return void reply('failed', { error: `The 3D Visualizer has no op ${m.op}. It has build and status.` })
    const prompt = typeof a.prompt === 'string' ? a.prompt.trim().slice(0, 4000) : ''
    if (!prompt) return void reply('failed', { error: 'The request has no prompt.' })
    const change = a.change === true
    const out: { start: Start | null; busy: boolean } = { start: null, busy: false }
    await ctx.widgets.update<State>(SLUG, (s) => {
      out.busy = s.job.status === 'working'
      const r = reduce(s, `${change ? 'refine' : 'gen'}:${prompt}`, Date.now(), ready(s.model))
      out.start = r.start
      return r.state
    })
    const start = out.start as Start | null
    if (!start) return void reply('failed', { error: out.busy ? 'The 3D Visualizer is busy with another build. Ask again when it ends.' : change ? 'The 3D Visualizer has no scene on screen to change.' : 'The 3D Visualizer did not start the build.' })
    callers.set(start.job.id, { to: m.from, re: m.id })
    await reply('accepted', { job: start.job.id, detail: start.job.detail === true, model: pickModel(start.job.model) })
    run(start).catch((e) => ctx.logger.warn('scene job', String(e)))
  }

  if (bridgeReady) {
    let reading = false
    ctx.interval(() => {
      if (reading) return
      reading = true
      bus.poll()
        .then(async (list) => { for (const m of list) await onMessage(m) })
        .catch(() => undefined)
        .finally(() => { reading = false })
    }, 1000)
    const announce = () => void bus.announce('3D Visualizer', BUS_OPS).catch(() => undefined)
    announce()
    ctx.interval(announce, 30_000)
  }

  /**
   * The Quick build: one request for the whole scene. The page runs verify on each answer. A failed scene goes back to
   * the model with the problems, at most FIX_ROUNDS times. With no open window there is no verdict, and the scene shows.
   */
  async function quick(start: Start, model: string, ac: AbortController): Promise<Built> {
    const ask = (prompt: string, current: Scene | null) => generateScene({ model, prompt, current, signal: ac.signal })
    await stage(start, 'Building the scene')
    let r = await ask(start.job.prompt, start.current)
    let left: string | null = null
    for (let round = 0; round <= FIX_ROUNDS && !ac.signal.aborted; round++) {
      await stage(start, 'Checking the scene')
      const verdict = await pageVerify(r.scene)
      left = verdict && !verdict.ok ? verdict.error : null
      if (left === null || round === FIX_ROUNDS) break
      await stage(start, `Fixing the scene, round ${round + 1}`)
      r = await ask(`${FIX_PROMPT}\n\n${left}`, r.scene)
    }
    return { scene: r.scene, usd: null, left: left === null ? null : `verify still finds problems after ${FIX_ROUNDS} fixes:\n${left}` }
  }

  /**
   * The Detailed build, see plan.ts: a plan of groups, one request for each group (PARALLEL at a time), then verify. Each
   * problem goes back only to the groups it names. A group whose request fails is left out, and the notice says so.
   */
  async function detailed(start: Start, model: string, ac: AbortController): Promise<Built> {
    const prompt = start.job.prompt
    const call = async <T>(system: string, user: string, schema: object, read: Read<T>): Promise<T> => (await askJson({ model, system, user, schema, read, signal: ac.signal })).value
    await stage(start, 'Planning the parts')
    const plan: Plan = await call(PLAN_PROMPT, prompt, PLAN_SCHEMA, readPlan)
    const n = plan.groups.length
    const parts: Obj[][] = plan.groups.map(() => [])
    const failed = new Map<number, string>()
    let built = 0
    await stage(start, `Building ${n} groups: 0 of ${n}`)
    await pool([...plan.groups.keys()], async (k) => {
      const g = plan.groups[k]!
      try {
        parts[k] = await call(GROUP_SYSTEM, groupPrompt(plan, g, prompt), GROUP_SCHEMA, readGroup)
      } catch (e) {
        if (ac.signal.aborted) throw e
        failed.set(k, `${g.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
      built++
      await stage(start, `Building ${n} groups: ${built} of ${n}`)
    })
    if (failed.size === n) throw new ModelError(`Every group failed. ${[...failed.values()][0] ?? ''}`)
    let scene = merge(plan, parts)
    let left: string | null = null
    for (let round = 0; round <= FIX_ROUNDS && !ac.signal.aborted; round++) {
      await stage(start, 'Checking the model')
      const verdict = await pageVerify(scene)
      const found = verdict && !verdict.ok ? blame(plan, verdict.error) : null
      left = found && found.kept.length > 0 ? found.kept.join('\n') : null
      if (found === null || left === null || round === FIX_ROUNDS) break
      const bad = [...found.groups].filter(([k]) => !failed.has(k))
      if (bad.length === 0) break
      await stage(start, `Fixing ${bad.length} of ${n} groups, round ${round + 1}`)
      await pool(bad, async ([k, lines]) => {
        const g = plan.groups[k]!
        try {
          parts[k] = await call(GROUP_SYSTEM, fixPrompt(plan, g, prompt, parts[k] ?? [], lines), GROUP_SCHEMA, readGroup)
        } catch (e) {
          if (ac.signal.aborted) throw e
        }
      })
      scene = merge(plan, parts)
    }
    const moved = await animate(start, scene, model, ac)
    if (moved.scene) scene = moved.scene
    const notes = [
      ...(failed.size > 0 ? [`These groups failed and are not in the model:\n${[...failed.values()].map((x) => `- ${x}`).join('\n')}`] : []),
      ...(left !== null ? [`verify still finds problems after ${FIX_ROUNDS} fixes:\n${left}`] : []),
      ...(moved.note !== null ? [moved.note] : []),
    ]
    return { scene, usd: null, left: notes.length > 0 ? notes.join('\n\n') : null }
  }

  /**
   * The motion pass: Claude gets the finished parts and gives spins, drives and a timeline. A motion that verify refuses
   * goes back once with the problems. A motion that still fails shows with a note. No usable motion keeps the still model.
   */
  async function animate(start: Start, still: Scene, model: string, ac: AbortController): Promise<{ scene: Scene | null; note: string | null }> {
    const ask = (user: string) => askJson({ model, system: ANIMATE_SYSTEM, user, schema: ANIMATE_SCHEMA, read: readAnimation(still), signal: ac.signal })
    try {
      await stage(start, 'Adding the motion')
      let moving = (await ask(animatePrompt(still, start.job.prompt))).value
      for (let round = 0; round <= 1; round++) {
        await stage(start, 'Checking the motion')
        const verdict = await pageVerify(moving)
        if (!verdict || verdict.ok) return { scene: moving, note: null }
        if (round === 1) return { scene: moving, note: `verify finds problems in the motion:\n${verdict.error}` }
        await stage(start, 'Fixing the motion')
        moving = (await ask(animateFixPrompt(still, start.job.prompt, moving, verdict.error))).value
      }
      return { scene: moving, note: null }
    } catch (e) {
      if (ac.signal.aborted) throw e
      return { scene: null, note: `The motion pass failed, so the model shows still: ${e instanceof Error ? e.message : String(e)}` }
    }
  }

  /** Run work for each item, PARALLEL at a time. The first error stops the start of new work and is thrown. */
  async function pool<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
    let next = 0
    const lane = async () => { while (next < items.length) await work(items[next++] as T) }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, lane))
  }

  async function run(start: Start): Promise<void> {
    const ac = new AbortController()
    running.set(start.job.id, ac)
    const stop = ctx.timeout(() => ac.abort(), JOB_LIMIT_MS)
    try {
      const modelId = pickModel(start.job.model)
      const r = start.job.detail ? await detailed(start, modelId, ac) : await quick(start, modelId, ac)
      const notice: Notice | null = r.left === null ? null : { kind: 'warned', text: r.left }
      await ctx.widgets.update<State>(SLUG, (s) => {
        const done = finish(s, start.job.id, r.scene, Date.now(), modelId, r.usd ?? spent(ac.signal))
        return done === s || notice === null ? done : { ...done, notice }
      })
      orphan = null
      tell(start.job.id, 'done', { title: r.scene.title, notes: r.scene.notes, parts: r.scene.objects.length, chapters: r.scene.timeline?.map((e) => e.caption).filter(Boolean) ?? [], warned: r.left })
    } catch (e) {
      // A cancel has already set the job to idle, so fail() drops this.
      await ctx.widgets.update<State>(SLUG, (s) => fail(s, start.job.id, message(e, ac)))
      tell(start.job.id, 'failed', { error: message(e, ac) })
    } finally {
      stop()
      running.delete(start.job.id)
      callers.delete(start.job.id)
    }
  }

  ctx.widgets.register({
    slug: SLUG,
    title: '3D Visualizer',
    catalog: 'visualizer-3d@2',
    program: PROGRAM,
    window: { layer: 'normal', width: 820, height: 640, resizable: true, chip: 'chip' },
    initialState: initialState(),
    actions: [
      {
        name: 'view',
        kind: 'query',
        handler: (_args, w) => {
          const s = w.state as State
          const e = shown(s)
          return {
            t: 'view',
            hasKey: ready(s.model),
            model: s.model,
            detail: s.detail !== false,
            auto: DEFAULT_MODEL,
            job: s.job,
            rev: e?.id ?? 0,
            scene: e?.scene ?? null,
            info: e ? { prompt: e.prompt, model: e.model, secs: e.secs, usd: e.usd, at: e.at, mode: e.mode } : null,
            history: s.history.map((h) => ({ id: h.id, prompt: h.prompt, title: h.scene.title, at: h.at, usd: h.usd, mode: h.mode })),
            check: [...checks.values()].map((c) => ({ id: c.id, scene: c.scene, error: c.error, token: c.token }))[0] ?? null,
            notice: s.notice ?? orphan,
            ask: asked && asked.rev === (e?.id ?? 0) ? asked : null,
          }
        },
      },
      {
        name: 'models',
        kind: 'query',
        timeoutMs: 12_000,
        handler: async () => {
          const claude = MODELS.map((m) => ({ ...m, provider: 'claude', inUsd: null, outUsd: null, traits: [], privacy: '' }))
          if (!HAS_VENICE) return { models: claude, auto: DEFAULT_MODEL, error: null, venice: false }
          try {
            const list = await veniceModels(AbortSignal.timeout(8000))
            const venice = [...list].sort((a, b) => a.id.localeCompare(b.id)).map((m) => ({ id: `${VENICE}${m.id}`, name: m.name, provider: 'venice', inUsd: m.inUsd, outUsd: m.outUsd, traits: m.traits, privacy: m.privacy }))
            return { models: [...claude, ...venice], auto: DEFAULT_MODEL, error: null, venice: true }
          } catch (e) {
            return { models: claude, auto: DEFAULT_MODEL, error: `The Venice model list did not load: ${e instanceof Error ? e.message : String(e)}`, venice: true }
          }
        },
      },
      {
        name: 'act',
        kind: 'mutation',
        // A stage op carries a whole scene, so an op can be long.
        args: z.object({ op: z.string().min(1).max(500_000) }),
        handler: async ({ op }, w) => {
          // verdict:<check id>:<json> is the answer of the page to a check of setScene. This mutation writes the result.
          const v = /^verdict:(\d+):(.*)$/s.exec(op)
          if (v) {
            const answer = parseVerdict(v[2] ?? '')
            const c = answer ? checks.get(Number(v[1])) : undefined
            if (!answer || !c) return { ok: false, started: false }
            checks.delete(c.id)
            if (c.quiet) { c.done(answer); return { ok: true, started: false } }
            orphan = null
            const scene = c.scene
            if (scene && (answer.ok || answer.debug)) {
              const notice: Notice | null = answer.ok ? null : { kind: 'warned', text: answer.error }
              await w.update((s: State) => put(s, scene, c.prompt, Date.now(), notice))
            } else {
              await w.update((s: State) => refuse(s, answer.error))
            }
            c.done(answer)
            return { ok: true, started: false }
          }
          // stage:<token>:<json> comes from window.setScene in the console. It makes a check like the setScene action, and the
          // page runs verify on it. A scene that normalize refuses becomes a check with the error, so the console hears it.
          const g = /^stage:([\w-]{1,40}):(.*)$/s.exec(op)
          if (g) {
            const r = normalize(parseJson(g[2] ?? ''))
            const id = nextCheck++
            checks.set(id, { id, scene: r.ok ? r.scene : null, error: r.ok ? null : r.error, token: g[1] ?? null, prompt: 'Sent from the console', quiet: false, done: () => {} })
            return { ok: true, started: false }
          }
          // ask:<part index>:<question> asks the model about one part of the scene on screen.
          const q = /^ask:(\d+):(.*)$/s.exec(op)
          if (q) {
            const s = w.state as State
            const on = shown(s)
            const part = Number(q[1])
            const question = (q[2] ?? '').trim().slice(0, 500) || 'What is this part, and what does it do?'
            if (!on || !on.scene.objects[part] || !ready(s.model)) return { ok: false, started: false }
            asked = { id: (asked?.id ?? 0) + 1, rev: on.id, part, question, status: 'working', text: '', usd: null }
            ask(asked, on.scene, s.model).catch((err) => ctx.logger.warn('ask', String(err)))
            return { ok: true, started: true }
          }
          // A new scene on screen, or Close, ends the notice of a check that got no verdict.
          if (op === 'dismiss' || op.startsWith('show:')) orphan = null
          if (op === 'cancel') {
            const s = w.state as State
            running.get(s.job.id)?.abort()
          }
          const out: { start: Start | null } = { start: null }
          await w.update((s: State) => {
            const r = reduce(s, op, Date.now(), ready(s.model))
            out.start = r.start
            return r.state
          })
          if (out.start) run(out.start).catch((e) => ctx.logger.warn('scene job', String(e)))
          return { ok: true, started: out.start !== null }
        },
      },
      {
        name: 'setScene',
        // A query, not a mutation: mutations run one at a time, and the verdict comes back as an act mutation while
        // setScene waits. A query cannot write, so the act mutation of the verdict puts the scene on screen.
        kind: 'query',
        args: z.object({ scene: z.unknown(), prompt: z.string().max(3000).optional() }),
        timeoutMs: VERIFY_WAIT_MS + 5_000,
        handler: async ({ scene, prompt }) => {
          const r = normalize(scene)
          if (!r.ok) return { ok: false, error: r.error }
          // The page runs verify, because verify needs three.js. The scene shows only after the verdict.
          const id = nextCheck++
          let stop = () => {}
          const verdict = await new Promise<Verdict | null>((resolve) => {
            checks.set(id, { id, scene: r.scene, error: null, token: null, prompt: prompt ?? '', quiet: false, done: resolve })
            stop = ctx.timeout(() => resolve(null), VERIFY_WAIT_MS)
          })
          stop()
          checks.delete(id)
          if (!verdict) {
            const text = `verify did not run: the widget window sent no verdict in ${VERIFY_WAIT_MS / 1000} s. Open the window, then send the scene again.`
            orphan = { kind: 'refused', text }
            throw new Error(text)
          }
          if (!verdict.ok && !verdict.debug) throw new Error(verdict.error)
          return { ok: true, objects: r.scene.objects.length, links: r.scene.links.length, warnings: verdict.ok ? [] : [verdict.error] }
        },
      },
    ],
  })

  // No request survives a restart, so a job that still says "working" must end.
  ctx.timeout(() => {
    ctx.widgets.update<State>(SLUG, recover).catch((e) => ctx.logger.warn('recover', String(e)))
  }, 50)
}

/** The verdict that the page sends, or null when the text is not one. */
function parseVerdict(text: string): Verdict | null {
  try {
    const v = JSON.parse(text) as Partial<Verdict>
    if (typeof v.ok !== 'boolean') return null
    return { ok: v.ok, error: typeof v.error === 'string' ? v.error : '', debug: v.debug === true }
  } catch {
    return null
  }
}

/** The value of a JSON text, or null when the text is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}
