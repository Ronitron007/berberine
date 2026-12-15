/**
 * The widget `music`: a live-coding music widget on Strudel (https://strudel.cc), for an agent and the operator together.
 * The state holds the Strudel code. The host half evaluates each new code with the Strudel pattern functions and
 * refuses code that does not give a playable pattern, so an agent call is complete here while the window is hidden.
 * The page plays the pattern with Web Audio and sends the edits of the operator back with the page-only mutation
 * `operator`. Neither half uses `eval`: `live.ts` walks the syntax tree (the page policy blocks `eval` and `Function`).
 */
import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'
import * as strudel from './vendor/strudel.js'
import { createLive, LiveError, type AstNode } from './live'

const SLUG = 'music'
/** Strudel's own default: one cycle in 2 s. */
const DEFAULT_CPS = 0.5
const MAX_LOG = 40
const MAX_CODE = 20_000
/** The cycles that the check of a new code queries. A pattern can change from cycle to cycle. */
const PROBE_CYCLES = 4
/** The most events in 1/64 of a cycle. A denser pattern would stall the page and the host. */
const MAX_DENSITY = 256

/**
 * The sounds that the page can play with no network and no AudioWorklet. The page policy (`connect-src 'self'`,
 * `script-src 'self'`) blocks the sample banks of Strudel (raw.githubusercontent.com and others) and the AudioWorklets of
 * superdough, which it loads from a `data:` URL. Thus samples such as "bd", and supersaw, pulse, bytebeat, and goabd,
 * do not play.
 */
const SOUNDS = ['sine', 'sin', 'triangle', 'tri', 'square', 'sqr', 'sawtooth', 'saw', 'sbd', 'white', 'pink', 'brown', 'crackle', 'zzfx', 'z_sine', 'z_sawtooth', 'z_triangle', 'z_square', 'z_tan', 'z_noise'] as const
/** The controls whose effect runs in an AudioWorklet, for the reason above. */
const WORKLET_CONTROLS = ['coarse', 'crush', 'shape', 'stretch', 'transient', 'djf'] as const

interface LogEntry { at: number, by: 'agent' | 'operator', text: string }
interface Block { index: number, label: string, muted: boolean }
interface Knobs {
  /** Low-pass filter cutoff in Hz (12000 = off/code default). */
  lpf: number
  /** Low-pass filter resonance Q (0 = off/code default). */
  lpq: number
  /** High-pass filter cutoff in Hz (20 = off/code default). */
  hpf: number
  /** Reverb room amount 0..1 (0 = code default). */
  room: number
  /** Delay send amount 0..0.85 (0 = code default). */
  delay: number
  /** Pattern speed multiplier 0.5..2 (1 = normal). */
  speed: number
  /** Master output gain multiplier 0..1.5 (1 = normal). */
  gain: number
}
const DEFAULT_KNOBS: Knobs = { lpf: 12000, lpq: 0, hpf: 20, room: 0, delay: 0, speed: 1, gain: 1 }
const KnobsPatch = z.object({
  lpf: z.number().min(120).max(12000).optional(),
  lpq: z.number().min(0).max(15).optional(),
  hpf: z.number().min(20).max(4000).optional(),
  room: z.number().min(0).max(1).optional(),
  delay: z.number().min(0).max(0.85).optional(),
  speed: z.number().min(0.5).max(2).optional(),
  gain: z.number().min(0).max(1.5).optional(),
  reset: z.boolean().optional(),
}).strict()

interface State {
  code: string
  cps: number
  playing: boolean
  /** True when the last end of the sound was a pause: the notes that started ring to their end. A stop cuts them. */
  paused?: boolean
  blocks: Block[]
  /** Live performance knobs applied on top of the pattern without editing the code. */
  knobs?: Knobs
  /** Bumps on each change of the code. */
  rev: number
  log: LogEntry[]
}

const EXAMPLE = `// Ctrl+Enter evaluates. Each $: block plays at once; _$: mutes a block.
setcpm(120/4)
$: s("sbd*4").gain(.9)
$: s("white*8").decay(.04).gain("[.15 .3]*4")
$: note("<c2 c2 eb2 g1>*2").s("sawtooth").lpf(600).decay(.2).sustain(0)
$: n("<0 2 4 [6 4]>*2").scale("C4:minor").s("triangle").room(.3).gain(.5)
`

const parse = (code: string): AstNode => strudel.parse(code, { ecmaVersion: 'latest', sourceType: 'script', locations: true })
strudel.miniAllStrings()
const scope: Record<string, unknown> = { ...(strudel as unknown as Record<string, unknown>) }
delete scope.parse
const live = createLive({ parse, scope, isPattern: strudel.isPattern, stack: strudel.stack })

interface Hap { value: unknown, hasOnset: () => boolean }
interface Pattern { queryArc: (begin: number, end: number) => Hap[] }

/** The facts of a code that evaluated: its blocks, its tempo, and what the first cycles play. */
interface Checked { cps: number | undefined, blocks: Block[], events: number, sounds: string[] }

/** The label of each `$:` block of `code`, in order, with its place in the code. */
function labels(code: string): { label: string, start: number }[] {
  const tree = parse(code)
  return (tree.body as AstNode[]).filter((s) => s.type === 'LabeledStatement').map((s) => ({ label: (s.label as { name: string }).name, start: s.start }))
}

/** Evaluate `code` and query its first cycles. Throws an error that names the line and the next step. */
function check(code: string): Checked {
  if (code.length > MAX_CODE) throw new Error(`the code has ${String(code.length)} characters; the limit is ${String(MAX_CODE)}`)
  const result = live(code)
  const pattern = result.pattern as Pattern
  let events = 0
  const sounds = new Set<string>()
  const query = (begin: number, end: number): Hap[] => {
    try {
      return pattern.queryArc(begin, end)
    } catch (error) {
      throw new Error(`the pattern failed when it played: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (query(0, 1 / 64).length > MAX_DENSITY) throw new Error(`the pattern has more than ${String(MAX_DENSITY)} events in 1/64 of a cycle; make it slower`)
  for (const hap of query(0, PROBE_CYCLES)) {
    if (!hap.hasOnset()) continue
    events++
    const v = hap.value
    if (v === null || typeof v !== 'object') throw new Error(`an event has the value ${JSON.stringify(v)}, which is no sound; wrap it, as in note("c3 e3") or s("sine")`)
    const value = v as Record<string, unknown>
    const s = typeof value.s === 'string' ? value.s : value.s === undefined ? 'triangle' : String(value.s)
    sounds.add(s)
    for (const control of WORKLET_CONTROLS) if (value[control] !== undefined) throw new Error(`the control ${control} needs an AudioWorklet, which the widget page cannot load; remove .${control}(...)`)
  }
  const unknown = [...sounds].filter((s) => !(SOUNDS as readonly string[]).includes(s))
  if (unknown.length > 0) throw new Error(`the sound ${unknown.join(', ')} is not built in. The page cannot fetch samples; use one of ${SOUNDS.join(', ')}`)
  const blocks = labels(code).map(({ label }, index) => ({ index, label, muted: label.startsWith('_') }))
  return { cps: result.cps, blocks, events, sounds: [...sounds] }
}

/** Run `check`, and give a refusal with the error and a next step. */
function checked(code: string): Checked {
  try {
    return check(code)
  } catch (error) {
    const message = error instanceof LiveError || error instanceof Error ? error.message : String(error)
    throw new Error(`the code was refused: ${message}. Next step: fix the code and call setCode again (call guide for the format). The widget still plays the code that it had.`)
  }
}

/** The code with its tempo line set to `cps`: the first setcps or setcpm call is replaced, or a line goes on top. */
function withCps(code: string, cps: number): string {
  const line = `setcps(${String(Number(cps.toFixed(6)))})`
  const found = /^[ \t]*set(?:cps|cpm|Cps)\([^)\n]*\)[ \t]*;?[ \t]*$/m.exec(code)
  return found === null ? `${line}\n${code}` : code.slice(0, found.index) + line + code.slice(found.index + found[0].length)
}

/** The code with the `$:` block at `index` muted (`_` before its label) or not. */
function withMute(code: string, index: number, muted: boolean): string {
  const found = labels(code)[index]
  if (found === undefined) throw new Error(`the code has no $: block ${String(index)}; the blocks are 0 to ${String(labels(code).length - 1)}`)
  if (found.label.startsWith('_') === muted) return code
  return muted ? `${code.slice(0, found.start)}_${code.slice(found.start)}` : code.slice(0, found.start) + code.slice(found.start + 1)
}

const Patch = z.object({
  cps: z.number().positive().max(10).optional().describe('cycles per second; 0.5 is one cycle in 2 s'),
  cpm: z.number().positive().max(600).optional().describe('cycles per minute; cps = cpm / 60'),
  mute: z.array(z.number().int().min(0)).optional().describe('the indexes of the $: blocks to mute'),
  unmute: z.array(z.number().int().min(0)).optional().describe('the indexes of the $: blocks to play again'),
}).strict()

/** The new code of a patch. */
function patched(code: string, p: z.infer<typeof Patch>): { code: string, what: string[] } {
  let next = code
  const what: string[] = []
  const cps = p.cps ?? (p.cpm === undefined ? undefined : p.cpm / 60)
  if (cps !== undefined) { next = withCps(next, cps); what.push(`tempo ${String(Math.round(cps * 60 * 100) / 100)} cpm`) }
  for (const i of p.mute ?? []) { next = withMute(next, i, true); what.push(`muted block ${String(i)}`) }
  for (const i of p.unmute ?? []) { next = withMute(next, i, false); what.push(`unmuted block ${String(i)}`) }
  if (what.length === 0) throw new Error('give cps, cpm, mute, or unmute')
  return { code: next, what }
}

const logged = (log: LogEntry[], by: LogEntry['by'], text: string): LogEntry[] => [...log, { at: Date.now(), by, text }].slice(-MAX_LOG)

/** The new state after a code change that passed `check`. */
function withCode(st: State, code: string, c: Checked, by: LogEntry['by'], text: string): State {
  return { ...st, code, cps: c.cps ?? DEFAULT_CPS, blocks: c.blocks, rev: st.rev + 1, log: logged(st.log, by, text) }
}

const mergeKnobs = (cur: Knobs | undefined, patch: z.infer<typeof KnobsPatch>): Knobs => {
  const base = patch.reset === true ? { ...DEFAULT_KNOBS } : { ...DEFAULT_KNOBS, ...cur }
  if (patch.lpf !== undefined) base.lpf = patch.lpf
  if (patch.lpq !== undefined) base.lpq = patch.lpq
  if (patch.hpf !== undefined) base.hpf = patch.hpf
  if (patch.room !== undefined) base.room = patch.room
  if (patch.delay !== undefined) base.delay = patch.delay
  if (patch.speed !== undefined) base.speed = patch.speed
  if (patch.gain !== undefined) base.gain = patch.gain
  return base
}

const view = (s: State): State & { knobs: Knobs, sounds: readonly string[] } => ({ ...s, knobs: { ...DEFAULT_KNOBS, ...s.knobs }, sounds: SOUNDS })

const GUIDE = `Music: live coding with Strudel (strudel.cc, a JavaScript port of TidalCycles). The widget holds one Strudel code.
setCode {code, note?} evaluates the code and refuses it with the error when it gives no playable pattern. note goes into the change log.
getCode gives the code, the tempo, the $: blocks, playing, and the change log. play starts the sound. pause stops new notes, and each note that started rings to its end. stop cuts the sound at once (hush).
patch {cps?, cpm?, mute?:[block], unmute?:[block]} edits the code: the setcps line, or "_" before the label of a $: block.
A cycle is one bar. Each string is mini-notation, a sequence that fills one cycle:
  "a b c"  three steps   "a ~ b"  a rest   "[a b] c"  a and b share one step   "a*4"  repeat in one step
  "<a b c>"  one per cycle   "a, b"  play together   "a(3,8)"  Euclid: 3 hits over 8 steps   "a:2"  variant
Functions: note("c3 e3") or n("0 2 4").scale("C4:minor") give pitches; s("sawtooth") picks the sound.
  Effects: .lpf(800) .hpf(200) .gain(.5) .room(.3) .delay(.25) .pan(sine) .decay(.1) .sustain(0) .attack(.01) .release(.2)
  Time: .fast(2) .slow(2) .every(4, x => x.rev()) .sometimes(x => x.fast(2)) .add(note(12)); signals sine, saw, rand, perlin.
  setcpm(120/4) sets 120 beats a minute in 4/4 (30 cycles a minute). stack(a, b) layers patterns; $: puts each block on its own line.
Sounds: only these are built in (no samples, no network): ${SOUNDS.join(', ')}.
Drums from synths and noises (add .sustain(0) so each hit dies away):
  kick:   note("c1*4").s("sine").decay(.2).sustain(0)   or with a pitch drop: note("c2*4").s("sine").penv(24).pdecay(.04).decay(.25).sustain(0)   or s("sbd*4")
  snare:  s("~ pink ~ pink").hpf(900).decay(.12).sustain(0).gain(.6), layered with note("~ g2 ~ g2").s("triangle").decay(.07).sustain(0)
  clap:   s("~ white ~ white").bpf(1500).decay(.08).sustain(0).gain(.5)
  hats:   s("white*8").hpf(7000).decay(.03).sustain(0).gain(.4); open hat: s("~ white").fast(4).hpf(6000).decay(.2).sustain(0).gain(.25)
Not available: samples(), sample banks such as "bd" or "piano", supersaw, pulse, and the controls ${WORKLET_CONTROLS.join(', ')}.
Example 1, a melody:  note("c4 e4 g4 <b4 a4>").s("triangle").room(.3)
Example 2, a beat:
  $: s("sbd*4")
  $: s("white*8").decay(.04).gain(.3)
Example 3, a bass line under a chord change:
  setcpm(110/4)
  $: note("<c2 a1 f1 g1>*4").s("sawtooth").lpf(sine.range(300, 1200).slow(4)).decay(.15).sustain(0)
  $: note("<[c4,e4,g4] [a3,c4,e4] [f3,a3,c4] [g3,b3,d4]>").s("square").gain(.2).release(.5)
The subset: chains, strings, numbers, arrays, objects, arrow functions, const, let, and $: blocks. No loops, no imports.`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

const PROGRAM = `root = Card([Music(s)])
s = Query("getCode", {}, {code: "", cps: 0.5, playing: false, blocks: [], knobs: {lpf: 12000, lpq: 0, hpf: 20, room: 0, delay: 0, speed: 1, gain: 1}, rev: 0, log: [], sounds: []})
`

const initialChecked = check(EXAMPLE)
const initialState: State = { code: EXAMPLE, cps: initialChecked.cps ?? DEFAULT_CPS, playing: false, blocks: initialChecked.blocks, knobs: DEFAULT_KNOBS, rev: 0, log: [] }

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: 'Music',
    catalog: 'music@1',
    window: { layer: 'normal', width: 640, height: 560, resizable: true, chip: 'playing' },
    program: PROGRAM,
    initialState,
    actions: [
      { name: 'getCode', kind: 'query', handler: (_args, w) => view(w.state) },
      { name: 'guide', kind: 'query', handler: () => ({ guide: GUIDE, sounds: SOUNDS }) },
      {
        name: 'setCode', kind: 'mutation',
        args: z.object({ code: z.string().min(1), note: z.string().max(120).optional().describe('what changed, for the change log') }),
        handler: async ({ code, note }, w) => {
          const c = checked(code)
          const s = await w.update((st) => withCode(st, code, c, 'agent', note ?? 'set the code'))
          return { rev: s.rev, cps: s.cps, blocks: s.blocks, events: c.events, sounds: c.sounds, playing: s.playing }
        },
      },
      {
        name: 'patch', kind: 'mutation', args: Patch,
        handler: async (p, w) => {
          const { code, what } = patched(w.state.code, p)
          const c = checked(code)
          const s = await w.update((st) => withCode(st, code, c, 'agent', what.join(', ')))
          return { rev: s.rev, cps: s.cps, blocks: s.blocks, code: s.code }
        },
      },
      {
        name: 'play', kind: 'mutation',
        handler: async (_args, w) => {
          const s = await w.update((st) => (st.playing ? st : { ...st, playing: true, paused: false, log: logged(st.log, 'agent', 'play') }))
          return { playing: s.playing, rev: s.rev }
        },
      },
      {
        name: 'pause', kind: 'mutation',
        handler: async (_args, w) => {
          const s = await w.update((st) => (st.playing ? { ...st, playing: false, paused: true, log: logged(st.log, 'agent', 'pause') } : st))
          return { playing: s.playing, paused: s.paused === true, rev: s.rev }
        },
      },
      {
        name: 'stop', kind: 'mutation',
        handler: async (_args, w) => {
          const s = await w.update((st) => (st.playing || st.paused === true ? { ...st, playing: false, paused: false, log: logged(st.log, 'agent', 'stop') } : st))
          return { playing: s.playing, rev: s.rev }
        },
      },
      {
        name: 'setKnobs', kind: 'mutation', args: KnobsPatch,
        handler: async (k, w) => {
          const s = await w.update((st) => ({ ...st, knobs: mergeKnobs(st.knobs, k) }))
          return { knobs: s.knobs ?? DEFAULT_KNOBS }
        },
      },
      {
        // Called by the page only: an evaluation (Ctrl+Enter), play, pause, or stop, or a patch from the controls of the operator.
        // `base` is the rev that the edit of the operator started from; an agent change after it is named in the log.
        name: 'operator', kind: 'mutation',
        args: z.object({
          op: z.enum(['code', 'play', 'pause', 'stop', 'patch', 'knobs']),
          code: z.string().min(1).optional(),
          base: z.number().int().optional(),
          patch: Patch.optional(),
          knobs: KnobsPatch.optional(),
        }),
        handler: async ({ op, code, base, patch, knobs }, w) => {
          if (op === 'knobs') {
            const s = await w.update((st) => ({ ...st, knobs: mergeKnobs(st.knobs, knobs ?? {}) }))
            return { knobs: s.knobs ?? DEFAULT_KNOBS }
          }
          if (op === 'play' || op === 'pause' || op === 'stop') {
            const s = await w.update((st) => {
              if (op === 'play') return st.playing ? st : { ...st, playing: true, paused: false, log: logged(st.log, 'operator', op) }
              if (op === 'pause') return st.playing ? { ...st, playing: false, paused: true, log: logged(st.log, 'operator', op) } : st
              return st.playing || st.paused === true ? { ...st, playing: false, paused: false, log: logged(st.log, 'operator', op) } : st
            })
            return { playing: s.playing, rev: s.rev }
          }
          let next: string
          let text: string
          if (op === 'code') {
            if (code === undefined) throw new Error('give code')
            next = code
            text = base !== undefined && base !== w.state.rev ? 'evaluated the code over an agent change' : 'evaluated the code'
          } else {
            if (patch === undefined) throw new Error('give patch')
            const p = patched(w.state.code, patch)
            next = p.code
            text = p.what.join(', ')
          }
          const c = checked(next)
          const s = await w.update((st) => withCode(st, next, c, 'operator', text))
          return { rev: s.rev, cps: s.cps, blocks: s.blocks, events: c.events }
        },
      },
    ],
  })
}
