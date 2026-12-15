/**
 * The page of the 3D Visualizer: one component, Viz. It draws the scene with the WebGL viewer of gl.ts and lists the
 * history beside it. An agent draws by calling setScene. A click sends show, del, dismiss, or a verify verdict
 * through $op and the act mutation.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { action, defineComponent, reactive, useStateField, useTriggerAction } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { Viewer, type SceneData, type TimelineEntry } from './gl'
import { placeLabels, type Anchor } from './labels'
import { enforced, judge, type VerifyScene } from './verify'
import { retime } from './rig'

type TriggerPlan = Parameters<ReturnType<typeof useTriggerAction>>[2]
/** Send one operation. False when an operation is still running, so the caller must send it again. */
type Send = (op: string) => boolean

interface Job { id: number; status: 'idle' | 'working' | 'error'; prompt: string; mode: string; started: number; error: string; model: string; detail?: boolean; stage?: string }
interface Info { prompt: string; model: string; secs: number; usd: number | null; at: number; mode: string }
interface HistoryRow { id: number; prompt: string; title: string; at: number; usd: number | null; mode: string }
interface View {
  t: 'view'; hasKey: boolean; model: string; detail: boolean; auto: string | null; job: Job; rev: number
  scene: SceneData | null; info: Info | null; history: HistoryRow[]
  check?: { id: number; scene: SceneData | null; error: string | null; token: string | null } | null
  notice?: { kind: 'refused' | 'warned'; text: string } | null
  ask?: Asked | null
}
/** The last question about a part of the scene on screen, and its answer. */
interface Asked { id: number; part: number; question: string; status: 'working' | 'done' | 'failed'; text: string; usd: number | null }
/** True for a background dark enough to need light labels. */
function dark(bg: string | null): boolean {
  const m = bg ? /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(bg) : null
  if (!m) return false
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x as string, 16))
  return 0.299 * (r as number) + 0.587 * (g as number) + 0.114 * (b as number) < 128
}

/**
 * The console functions of the page, on window:
 *   setScene(scene)  send the scene to the host, which runs normalize. The page then runs verify on it, and the scene
 *                    shows only if it passes. It returns a Promise: await it. A failure rejects with the message.
 *                    With window.VERIFY = false, the scene shows anyway and each failure goes to the console as a warning.
 *   getScene()       a copy of the scene on screen, or null.
 *   retime(scene, s) a copy of the scene with every key scaled so that the last key lands at s seconds.
 * The host action setScene takes the same path for an agent.
 */
const latest: { view: View | null; send: Send | null } = { view: null, send: null }
interface ConsoleResult { ok: true; warnings: string[] }
const waiting = new Map<string, { resolve: (r: ConsoleResult) => void; reject: (e: Error) => void }>()
let nextToken = 1

/** Send an operation as soon as the page sends nothing else, for up to 5 s. */
async function sendWhenFree(op: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (latest.send?.(op)) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('[visualizer-3d] the page sent nothing for 5 s, so the scene did not go to the host. Call setScene again.')
}

function consoleSetScene(scene: unknown): Promise<ConsoleResult> {
  if (!latest.send) return Promise.reject(new Error('[visualizer-3d] the page is not mounted yet. Wait one second, then call setScene again.'))
  const token = `c${nextToken++}`
  return new Promise<ConsoleResult>((resolve, reject) => {
    waiting.set(token, { resolve, reject })
    sendWhenFree(`stage:${token}:${JSON.stringify(scene)}`).catch((e: unknown) => {
      waiting.delete(token)
      reject(e instanceof Error ? e : new Error(String(e)))
    })
  })
}

function getScene(): SceneData | null {
  const s = latest.view?.scene ?? null
  return s ? (JSON.parse(JSON.stringify(s)) as SceneData) : null
}

declare global {
  interface Window { setScene: typeof consoleSetScene; getScene: typeof getScene; retime: (scene: SceneData, seconds: number) => SceneData; VERIFY?: unknown }
}
window.setScene = consoleSetScene
window.getScene = getScene
window.retime = (scene, seconds) => retime(scene as unknown as Parameters<typeof retime>[0], seconds) as unknown as SceneData

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

function Stage({ scene, rev }: { scene: SceneData | null; rev: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const tagBox = useRef<HTMLDivElement>(null)
  const viewer = useRef<Viewer | null>(null)
  const [failed, setFailed] = useState('')
  const hoverRef = useRef(-1)
  const pickedRef = useRef(-1)
  const [turn, setTurn] = useState(true)
  const turnRef = useRef(false)
  turnRef.current = turn
  const [showLabels, setShowLabels] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [done, setDone] = useState(false)
  const [idx, setIdx] = useState(-1)
  const clockRef = useRef(0)
  const playRef = useRef(false)
  const idxRef = useRef(-2)
  const captionRef = useRef(false)
  const scrubRef = useRef<HTMLInputElement>(null)
  const timeRef = useRef<HTMLSpanElement>(null)
  const [speed, setSpeed] = useState(1)
  const speedRef = useRef(1)
  speedRef.current = speed
  const [looping, setLooping] = useState(false)
  const loopRef = useRef(false)
  loopRef.current = looping
  const labelsRef = useRef(true)
  labelsRef.current = showLabels

  useEffect(() => {
    const c = canvas.current, w = wrap.current
    if (!c || !w) return
    let v: Viewer
    try {
      v = new Viewer(c)
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e))
      return
    }
    viewer.current = v
    let raf = 0, last = performance.now(), t = 0
    const sizeUp = () => v.resize(w.clientWidth, w.clientHeight, window.devicePixelRatio || 1)
    sizeUp()
    const ro = new ResizeObserver(sizeUp)
    ro.observe(w)

    const dbl = () => v.reset()
    c.addEventListener('dblclick', dbl)
    // Hover outlines a part. A click without a drag picks it, a click on the background drops the pick.
    const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    let down: { x: number; y: number } | null = null
    const move = (e: PointerEvent) => {
      if (e.buttons !== 0) return
      const p = at(e)
      hoverRef.current = v.pick(p.x, p.y)
      c.style.cursor = hoverRef.current >= 0 ? 'pointer' : ''
    }
    const press = (e: PointerEvent) => { down = at(e) }
    const lift = (e: PointerEvent) => {
      const p = at(e)
      if (down && Math.hypot(p.x - down.x, p.y - down.y) < 5) {
        const i = v.pick(p.x, p.y)
        pickedRef.current = i
      }
      down = null
    }
    const leave = () => { hoverRef.current = -1 }
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerdown', press)
    c.addEventListener('pointerup', lift)
    c.addEventListener('pointerleave', leave)

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      t += dt
      if (playRef.current && v.duration > 0) {
        clockRef.current += dt * speedRef.current
        if (clockRef.current >= v.duration) {
          if (loopRef.current) clockRef.current %= v.duration
          else { clockRef.current = v.duration; playRef.current = false; setPlaying(false); setDone(true) }
        }
      }
      v.clock = clockRef.current
      v.playing = playRef.current
      v.setTurn(turnRef.current && !playRef.current)
      v.setHot(hoverRef.current, pickedRef.current)
      v.update()
      if (v.duration > 0) {
        if (scrubRef.current && document.activeElement !== scrubRef.current) scrubRef.current.value = String(clockRef.current)
        if (timeRef.current) timeRef.current.textContent = `${clockRef.current.toFixed(1)} / ${v.duration.toFixed(1)} s`
        const i = v.entryAt(clockRef.current)
        if (i !== idxRef.current) { idxRef.current = i; setIdx(i) }
      }
      if (v.dirty || v.animated) {
        v.draw(t)
        const box = tagBox.current
        if (box && labelsRef.current) {
          const labels = box.querySelectorAll<HTMLElement>('.viz-tag')
          const lines = box.querySelectorAll<SVGLineElement>('line')
          const dots = box.querySelectorAll<SVGCircleElement>('circle')
          const shown: { i: number; a: Anchor }[] = []
          v.tags.forEach((tag, i) => {
            const el = labels[i], line = lines[i], dot = dots[i]
            if (!el || !line || !dot) return
            if (el.textContent !== tag.text) el.textContent = tag.text
            const p = v.project(tag.at)
            const off = tag.hidden || !p || p.x < 0 || p.y < 0 || p.x > box.clientWidth || p.y > box.clientHeight
            el.style.display = off ? 'none' : ''
            line.style.display = off ? 'none' : ''
            dot.style.display = off ? 'none' : ''
            if (p && !off) shown.push({ i, a: { x: p.x, y: p.y, w: el.offsetWidth, h: el.offsetHeight } })
          })
          const spots = placeLabels(shown.map((s) => s.a), box.clientWidth, box.clientHeight, v.span(), { top: 56, bottom: captionRef.current ? 80 : 12 })
          shown.forEach(({ i, a }, k) => {
            const spot = spots[k], el = labels[i], line = lines[i], dot = dots[i]
            if (!spot || !el || !line || !dot) return
            el.style.transform = `translate(${Math.round(spot.left)}px, ${Math.round(spot.top)}px)`
            line.setAttribute('x1', String(Math.round(spot.lineX)))
            line.setAttribute('y1', String(Math.round(spot.lineY)))
            line.setAttribute('x2', String(Math.round(a.x)))
            line.setAttribute('y2', String(Math.round(a.y)))
            dot.setAttribute('cx', String(Math.round(a.x)))
            dot.setAttribute('cy', String(Math.round(a.y)))
          })
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      c.removeEventListener('dblclick', dbl)
      c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerdown', press)
      c.removeEventListener('pointerup', lift)
      c.removeEventListener('pointerleave', leave)
      v.dispose()
      viewer.current = null
    }
  }, [])

  const [tags, setTags] = useState<string[]>([])
  const [tl, setTl] = useState<{ entries: TimelineEntry[]; duration: number; loop: boolean }>({ entries: [], duration: 0, loop: false })
  useEffect(() => {
    clockRef.current = 0
    playRef.current = false
    setPlaying(false)
    setDone(false)
    idxRef.current = -2
  }, [rev])
  const entry = idx >= 0 ? tl.entries[idx] : undefined
  const caption = entry?.caption ?? null
  const plate = entry?.precaution ?? scene?.precaution ?? null
  const [caps, setCaps] = useState<{ cur: string | null; prev: string | null; n: number }>({ cur: null, prev: null, n: 0 })
  useEffect(() => { setCaps((c) => (c.cur === caption ? c : { cur: caption, prev: c.cur, n: c.n + 1 })) }, [caption])
  captionRef.current = caps.cur !== null
  const play = () => {
    if (playing) { playRef.current = false; setPlaying(false); return }
    if (done || clockRef.current >= tl.duration) clockRef.current = 0
    if (clockRef.current === 0 && !tl.loop) viewer.current?.reset()
    playRef.current = true
    setPlaying(true)
    setDone(false)
  }
  /** Put the clock at t. Play goes on if it was on. */
  const seek = (t: number) => {
    clockRef.current = Math.max(0, Math.min(tl.duration, t))
    setDone(clockRef.current >= tl.duration && !looping)
    if (viewer.current) viewer.current.dirty = true
  }
  const starts = tl.entries.map((e) => e.t0)
  /** The start of the chapter before the one on screen. Within 0.5 s of a start, Back goes one chapter further. */
  const back = () => seek([...starts].reverse().find((t) => t < clockRef.current - 0.5) ?? 0)
  const next = () => { const t = starts.find((x) => x > clockRef.current + 0.01); if (t !== undefined) seek(t) }
  const onKey = (e: KeyboardEvent) => {
    if (tl.duration <= 0 || (e.target as HTMLElement).closest('input, textarea, select')) return
    if (e.key === ' ') { e.preventDefault(); play() }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (e.shiftKey) seek(clockRef.current - 1); else back() }
    else if (e.key === 'ArrowRight') { e.preventDefault(); if (e.shiftKey) seek(clockRef.current + 1); else next() }
  }
  useEffect(() => {
    const v = viewer.current
    if (!v) return
    v.setScene(scene ?? { title: '', notes: '', background: null, objects: [], links: [] })
    hoverRef.current = -1
    pickedRef.current = -1
    setTags(v.tags.map((t) => t.text))
    setTl({ entries: v.entries, duration: v.duration, loop: v.loop })
    setLooping(v.loop)
    loopRef.current = v.loop
    // A scene that moves with no timeline plays its loop at once. A scene with chapters waits for Play.
    if (v.loop) { playRef.current = true; setPlaying(true) }
    // rev names the scene: a new scene on screen gets a new camera, a poll of the same scene does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, failed])

  return (
    <div ref={wrap} className={`${dark(scene?.background ?? null) ? 'viz-stage viz-dark' : 'viz-stage'}${tl.duration > 0 ? ' viz-timed' : ''}`} tabIndex={0} onKeyDown={onKey}>
      <canvas ref={canvas} className="viz-canvas" />
      <div ref={tagBox} className="viz-tags" aria-hidden style={{ display: showLabels ? '' : 'none' }}>
        <svg className="viz-lines">
          {tags.map((_, i) => <line key={`l${rev}-${i}`} />)}
          {tags.map((_, i) => <circle key={`d${rev}-${i}`} r={4} />)}
        </svg>
        {tags.map((t, i) => <span key={`${rev}-${i}`} className="viz-tag">{t}</span>)}
      </div>
      {caps.prev && <p key={`p${caps.n}`} className="viz-cap viz-cap-out">{caps.prev}</p>}
      {caps.cur && <p key={`c${caps.n}`} className="viz-cap viz-cap-in">{caps.cur}</p>}
      {plate && <p className="viz-plate">{plate}</p>}
      {!failed && scene && tl.duration > 0 && (
        <div className="viz-tl" aria-label="Animation timeline">
          <button type="button" className={playing ? 'viz-on' : ''} onClick={play} title="Play or pause (Space)">{playing ? 'Pause' : done ? 'Replay' : 'Play'}</button>
          {starts.length > 1 && <button type="button" onClick={back} title="The chapter before (Left arrow)">Back</button>}
          {starts.length > 1 && <button type="button" onClick={next} title="The next chapter (Right arrow)">Next</button>}
          <div className="viz-track">
            {tl.entries.map((e, i) => (
              <button
                key={`${rev}-${i}`}
                type="button"
                className={i === idx ? 'viz-chap viz-chap-on' : 'viz-chap'}
                style={{ left: `${(e.t0 / tl.duration) * 100}%`, width: `${((((tl.entries[i + 1]?.t0 ?? tl.duration) - e.t0) / tl.duration) * 100)}%` }}
                title={e.caption ?? `Chapter ${i + 1}`}
                onClick={() => seek(e.t0)}
              >
                {i + 1}
              </button>
            ))}
            <input
              ref={scrubRef}
              className="viz-scrub"
              type="range"
              min={0}
              max={tl.duration}
              step={0.01}
              defaultValue={0}
              aria-label="Animation time"
              onInput={(e) => {
                playRef.current = false
                setPlaying(false)
                seek(Number(e.currentTarget.value))
              }}
            />
          </div>
          <span ref={timeRef} className="viz-time">0.0 s</span>
          <select className="viz-speed" value={speed} onChange={(e) => setSpeed(Number(e.currentTarget.value))} aria-label="Speed">
            {[0.1, 0.25, 0.5, 1, 2].map((x) => <option key={x} value={x}>{x}×</option>)}
          </select>
          <button type="button" className={looping ? 'viz-on' : ''} onClick={() => setLooping(!looping)} title="Play again from the start at the end">Loop</button>
        </div>
      )}
      {failed && <p className="viz-empty">The 3D view cannot start here: {failed}</p>}
      {!failed && !scene && <p className="viz-empty">No scene yet. An agent draws one with setScene.</p>}
      {!failed && scene && (
        <div className="viz-tools">
          <button type="button" onClick={() => viewer.current?.reset()}>Reset view</button>
          <button type="button" className={turn ? 'viz-on' : ''} onClick={() => setTurn(!turn)}>Turn</button>
          {tags.length > 0 && (
            <button type="button" className={showLabels ? 'viz-on' : ''} onClick={() => { setShowLabels(!showLabels); if (viewer.current) viewer.current.dirty = true }}>Labels</button>
          )}
        </div>
      )}
    </div>
  )
}

function App({ v, send }: { v: View; send: Send }) {
  latest.view = v
  latest.send = send
  // A check of setScene: run verify and send the verdict. A send that does not go out runs again at the next poll.
  const judged = useRef(new Set<number>())
  useEffect(() => {
    const c = v.check
    if (!c || judged.current.has(c.id)) return
    // A scene that normalize refused has no scene, only the error.
    const verdict = c.scene ? judge(c.scene as unknown as VerifyScene, enforced()) : { ok: false, error: c.error ?? 'normalize refused the scene', debug: false }
    if (!send(`verdict:${c.id}:${JSON.stringify(verdict)}`)) return
    judged.current.add(c.id)
    const w = c.token ? waiting.get(c.token) : undefined
    if (!w || !c.token) return
    waiting.delete(c.token)
    if (verdict.ok || verdict.debug) w.resolve({ ok: true, warnings: verdict.ok ? [] : [verdict.error] })
    else w.reject(new Error(verdict.error))
  })
  return (
    <div className="viz-app">
      <div className="viz-body">
        <div className="viz-main">
          {v.notice?.kind === 'warned' && (
            <details className="viz-warn">
              <summary>Shown with {plural(v.notice.text.split('\n').filter((l) => l.startsWith('- ')).length, 'problem')} that verify found <button type="button" onClick={() => send('dismiss')}>Close</button></summary>
              <pre>{v.notice.text}</pre>
            </details>
          )}
          {v.notice?.kind === 'refused' && (
            <div className="viz-notice viz-notice-refused" role="alert">
              <strong>setScene refused the new scene. The scene on screen did not change.</strong>
              <pre>{v.notice.text}</pre>
              <button type="button" onClick={() => send('dismiss')}>Close</button>
            </div>
          )}
          <Stage scene={v.scene} rev={v.rev} />
          {v.scene && (
            <div className="viz-caption">
              <strong>{v.scene.title}</strong>
              {v.scene.notes && <span> {v.scene.notes}</span>}
              <span className="viz-meta"> {plural(v.scene.objects.length, 'part')}, {plural(v.scene.links.length, 'link')}. Drag to turn, scroll to zoom, right-drag to move. Space plays the timeline.</span>
            </div>
          )}
        </div>
        <aside className="viz-rail" aria-label="History">
          <p className="viz-rail-h">History</p>
          {v.history.length === 0 ? (
            <p className="viz-empty-rail">No scenes yet.</p>
          ) : (
            <ul className="viz-history">
              {v.history.map((h) => (
                <li key={h.id} className={h.id === v.rev ? 'viz-current' : ''}>
                  <button type="button" className="viz-pick" onClick={() => send(`show:${h.id}`)} title={h.prompt}>
                    <strong>{h.title}</strong>
                    {h.prompt && <span> {h.prompt.slice(0, 72)}</span>}
                  </button>
                  <button type="button" aria-label={`Remove ${h.title}`} onClick={() => send(`del:${h.id}`)}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  )
}

const Viz = defineComponent({
  name: 'Viz',
  description: 'The 3D Visualizer screen: a renderer and a history. view: the answer of the view query. op: a $variable that gets one operation before act runs. act: runs the act mutation, then the view query.',
  props: z.object({ view: z.any(), op: reactive(z.string().nullable().optional()), act: action().optional() }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    const op = useStateField('viz:op', props.op)
    const busy = useRef(false)
    const send: Send = (next) => {
      if (busy.current) return false
      busy.current = true
      op.setValue(next)
      void Promise.resolve(trigger('Viz', undefined, props.act as TriggerPlan)).finally(() => { busy.current = false })
      return true
    }
    const v = props.view as View | { t: 'loading' } | undefined
    if (!v || v.t !== 'view') return <p className="text-sm text-muted-foreground">Loading</p>
    return <App v={v} send={send} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Viz, slots: ['Card.children'] }] },
})
