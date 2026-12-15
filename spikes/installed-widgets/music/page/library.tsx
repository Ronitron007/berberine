/**
 * The music page: transport controls, live master oscilloscope / spectrum / pattern loop plotter, tactile rotary knob
 * deck (Tempo, Low Pass, Reso, High Pass, Reverb, Delay, Speed, Volume) that modulates the Strudel pattern live
 * without editing code, track mute pads, collapsible CodeMirror 6 editor, and change log.
 * Neither half uses `eval`.
 */
import { defineComponent } from '@openuidev/react-lang'
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { javascript } from '@codemirror/lang-javascript'
import { z } from 'zod'
import * as core from '@strudel/core'
import * as mini from '@strudel/mini'
import * as tonal from '@strudel/tonal'
import {
  getSuperdoughAudioController,
  initAudio,
  registerSynthSounds,
  registerZZFXSounds,
  setSuperdoughAudioController,
  webaudioRepl,
  type StrudelRepl,
} from '@strudel/webaudio'
import { parse } from 'acorn'
import { widgetLibrary } from '@berberine/shell/library'
import { createLive, type AstNode } from './live.ts'
import { ToolsContext, type CallTool } from './tools.ts'

interface Block { index: number, label: string, muted: boolean }
interface LogEntry { at: number, by: 'agent' | 'operator', text: string }
interface Knobs {
  lpf: number
  lpq: number
  hpf: number
  room: number
  delay: number
  speed: number
  gain: number
}
interface Answer {
  code: string
  cps: number
  playing: boolean
  paused?: boolean
  blocks: Block[]
  knobs?: Partial<Knobs>
  rev: number
  log: LogEntry[]
  sounds: string[]
}

const DEFAULT_KNOBS: Knobs = { lpf: 12000, lpq: 0, hpf: 20, room: 0, delay: 0, speed: 1, gain: 1 }
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))
const normalizeKnobs = (raw?: Partial<Knobs>): Knobs => ({
  lpf: clamp(typeof raw?.lpf === 'number' ? raw.lpf : DEFAULT_KNOBS.lpf, 120, 12000),
  lpq: clamp(typeof raw?.lpq === 'number' ? raw.lpq : DEFAULT_KNOBS.lpq, 0, 15),
  hpf: clamp(typeof raw?.hpf === 'number' ? raw.hpf : DEFAULT_KNOBS.hpf, 20, 4000),
  room: clamp(typeof raw?.room === 'number' ? raw.room : DEFAULT_KNOBS.room, 0, 1),
  delay: clamp(typeof raw?.delay === 'number' ? raw.delay : DEFAULT_KNOBS.delay, 0, 0.85),
  speed: clamp(typeof raw?.speed === 'number' ? raw.speed : DEFAULT_KNOBS.speed, 0.5, 2),
  gain: clamp(typeof raw?.gain === 'number' ? raw.gain : DEFAULT_KNOBS.gain, 0, 1.5),
})

mini.miniAllStrings()
registerSynthSounds()
registerZZFXSounds()
const scope: Record<string, unknown> = { ...(core as Record<string, unknown>), ...(mini as Record<string, unknown>), ...(tonal as Record<string, unknown>) }
const live = createLive({
  parse: (code) => parse(code, { ecmaVersion: 'latest', sourceType: 'script', locations: true }) as unknown as AstNode,
  scope, isPattern: core.isPattern, stack: core.stack,
})

/**
 * Audio lifecycle: superdough caches its `SuperdoughAudioController` singleton on the first AudioContext and never
 * resets it when `setAudioContext` swaps contexts. Closing an AudioContext on stop without resetting the controller
 * breaks every subsequent play with InvalidAccessError. Always reset the controller on both halt and creation, and
 * tap `destinationGain` into a master AnalyserNode for the live scope/spectrum plots.
 */
let scheduler: StrudelRepl | null = null
let activeCtx: AudioContext | null = null
let masterAnalyser: AnalyserNode | null = null

function ensureAudio(): { repl: StrudelRepl, ctx: AudioContext, analyser: AnalyserNode } {
  if (scheduler === null || activeCtx === null || activeCtx.state === 'closed') {
    setSuperdoughAudioController(null)
    const ctx = new AudioContext()
    activeCtx = ctx
    scheduler = webaudioRepl({ audioContext: ctx })
    masterAnalyser = null
  }
  if (masterAnalyser === null || masterAnalyser.context !== activeCtx) {
    const ctrl = getSuperdoughAudioController()
    const analyser = activeCtx.createAnalyser()
    analyser.fftSize = 1024
    analyser.smoothingTimeConstant = 0.78
    ctrl.output.destinationGain?.connect(analyser)
    masterAnalyser = analyser
  }
  return { repl: scheduler, ctx: activeCtx, analyser: masterAnalyser }
}

function halt(): void {
  masterAnalyser = null
  if (scheduler !== null) {
    scheduler.stop()
    scheduler = null
  }
  setSuperdoughAudioController(null)
  if (activeCtx !== null) {
    const old = activeCtx
    activeCtx = null
    if (old.state !== 'closed') void old.close().catch(() => undefined)
  }
}

/** Chain active performance knobs onto the evaluated Strudel pattern without altering the source code. */
function applyKnobs(pattern: unknown, k: Knobs): core.StrudelPattern | null {
  if (!core.isPattern(pattern)) return null
  let p = pattern
  if (k.lpf < 11750) p = p.lpf(Math.round(k.lpf))
  if (k.lpq > 0.15) p = p.lpq(Math.round(k.lpq * 10) / 10)
  if (k.hpf > 24) p = p.hpf(Math.round(k.hpf))
  if (k.room > 0.01) p = p.room(Number(k.room.toFixed(2)))
  if (k.delay > 0.01) p = p.delay(Number(k.delay.toFixed(2))).delaytime(0.25).delayfeedback(0.45)
  if (Math.abs(k.speed - 1) > 0.015) p = p.fast(Number(k.speed.toFixed(2)))
  if (Math.abs(k.gain - 1) > 0.015) p = p.postgain(Number(k.gain.toFixed(2)))
  return p
}

function failure(answer: unknown): string | null {
  const a = answer as { isError?: boolean, content?: { text?: string }[] } | null
  if (a?.isError !== true) return null
  const text = a.content?.[0]?.text ?? 'the call failed'
  try {
    const body = JSON.parse(text) as { error?: { message?: string }, message?: string }
    return body.error?.message ?? body.message ?? text
  } catch {
    return text
  }
}

function toggleComment(text: string, start: number, end: number): { text: string, start: number, end: number } {
  const from = text.lastIndexOf('\n', start - 1) + 1
  const stop = end > start && text[end - 1] === '\n' ? end - 1 : end
  let to = text.indexOf('\n', stop)
  if (to === -1) to = text.length
  const lines = text.slice(from, to).split('\n')
  const filled = lines.filter((l) => l.trim() !== '')
  const remove = filled.length > 0 && filled.every((l) => /^\s*\/\//.test(l))
  const indent = Math.min(...filled.map((l) => l.length - l.trimStart().length), Number.POSITIVE_INFINITY)
  const out = lines.map((l) => {
    if (l.trim() === '') return l
    if (remove) return l.replace(/^(\s*)\/\/ ?/, '$1')
    const at = Number.isFinite(indent) ? indent : 0
    return `${l.slice(0, at)}// ${l.slice(at)}`
  })
  const block = out.join('\n')
  return { text: text.slice(0, from) + block + text.slice(to), start: from, end: from + block.length }
}

const ICON = {
  play: { d: 'M7 4.5v15l12-7.5z', fill: true },
  pause: { d: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', fill: true },
  stop: { d: 'M6 6h12v12H6z', fill: true },
  evaluate: { d: 'M20 5v7a3 3 0 0 1-3 3H6m4-4-4 4 4 4', fill: false },
  comment: { d: 'm18 16 4-4-4-4M6 8l-4 4 4 4m8.5-12-5 16', fill: false },
  code: { d: 'm16 18 6-6-6-6M8 6l-6 6 6 6', fill: false },
  reset: { d: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5', fill: false },
  sound: { d: 'M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7', fill: false },
  muted: { d: 'M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6', fill: false },
} as const
function Icon({ name }: { name: keyof typeof ICON }) {
  const { d, fill } = ICON[name]
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill={fill ? 'currentColor' : 'none'}
      stroke={fill ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  )
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180
  const x1 = cx + r * Math.cos(rad(startDeg))
  const y1 = cy + r * Math.sin(rad(startDeg))
  const x2 = cx + r * Math.cos(rad(endDeg))
  const y2 = cy + r * Math.sin(rad(endDeg))
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0
  const sweep = endDeg >= startDeg ? 1 : 0
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

interface RotaryKnobProps {
  label: string
  value: number
  min: number
  max: number
  defaultValue: number
  log?: boolean
  bipolar?: boolean
  active: boolean
  format: (v: number) => string
  onChange: (v: number) => void
  onCommit: (v: number) => void
  testId: string
}

function RotaryKnob({ label, value, min, max, defaultValue, log, bipolar, active, format, onChange, onCommit, testId }: RotaryKnobProps) {
  const drag = useRef<{ startY: number, startNorm: number, moved: boolean } | null>(null)
  const latest = useRef(value)
  latest.current = value

  const toNorm = useCallback((v: number): number => {
    const c = clamp(v, min, max)
    if (log === true && min > 0) return Math.log(c / min) / Math.log(max / min)
    return (c - min) / (max - min)
  }, [min, max, log])

  const fromNorm = useCallback((n: number): number => {
    const c = clamp(n, 0, 1)
    if (log === true && min > 0) return min * Math.pow(max / min, c)
    return min + c * (max - min)
  }, [min, max, log])

  const norm = toNorm(value)
  const defNorm = toNorm(defaultValue)
  const angle = -135 + norm * 270
  const defAngle = -135 + defNorm * 270

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startY: e.clientY, startNorm: norm, moved: false }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d === null) return
    const dy = d.startY - e.clientY
    if (Math.abs(dy) > 1) d.moved = true
    const scale = e.shiftKey ? 420 : 150
    const next = fromNorm(d.startNorm + dy / scale)
    latest.current = next
    onChange(next)
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d === null) return
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (d.moved) onCommit(latest.current)
  }
  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault()
    const step = (e.shiftKey ? 0.01 : 0.035) * (e.deltaY < 0 ? 1 : -1)
    const next = fromNorm(norm + step)
    latest.current = next
    onChange(next)
    onCommit(next)
  }
  const onDoubleClick = () => {
    latest.current = defaultValue
    onChange(defaultValue)
    onCommit(defaultValue)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let delta = 0
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') delta = e.shiftKey ? 0.01 : 0.05
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') delta = e.shiftKey ? -0.01 : -0.05
    else if (e.key === 'Backspace' || e.key === '0') { onDoubleClick(); e.preventDefault(); return }
    else return
    e.preventDefault()
    const next = fromNorm(norm + delta)
    onChange(next)
    onCommit(next)
  }

  const startArc = bipolar === true ? defAngle : -135
  const hasArc = Math.abs(angle - startArc) > 1.2

  return (
    <div className={active ? 'knob active' : 'knob'} data-brne={testId}>
      <div
        className="knob-dial"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.round(value * 100) / 100}
        title={`${label}: drag up/down, scroll, or double-click to reset`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
      >
        <svg viewBox="0 0 56 56" width="48" height="48" aria-hidden="true">
          <path d={arcPath(28, 28, 22, -135, 135)} className="knob-track" />
          {hasArc && <path d={arcPath(28, 28, 22, startArc, angle)} className="knob-arc" />}
          <circle cx="28" cy="28" r="15.5" className="knob-cap" />
          <g transform={`rotate(${angle.toFixed(1)} 28 28)`}>
            <line x1="28" y1="28" x2="28" y2="15.5" className="knob-needle" />
          </g>
        </svg>
      </div>
      <span className="knob-label">{label}</span>
      <span className="knob-val">{format(value)}</span>
    </div>
  )
}

type ScopeMode = 'split' | 'scope' | 'loop'
const LANE_COLORS = ['#fb923c', '#2dd4bf', '#facc15', '#f472b6', '#60a5fa', '#a78bfa']

interface LoopEvent {
  begin: number
  end: number
  lane: string
  note: string
  midi: number | null
  cutoff?: number
  gain: number
}

const NOTE_SEMI: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
function noteToMidi(n: string): number | null {
  const m = /^([a-gA-G])([#b]?)(-?\d+)$/.exec(n.trim())
  if (m === null) {
    const num = Number(n)
    return Number.isFinite(num) ? num : null
  }
  const base = NOTE_SEMI[m[1]!.toLowerCase()]
  if (base === undefined) return null
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0
  return (Number(m[3]) + 1) * 12 + base + acc
}

function queryLoopEvents(pattern: core.StrudelPattern | null, startCycle: number, spanCycles: number): { events: LoopEvent[], lanes: string[] } {
  if (pattern === null) return { events: [], lanes: [] }
  try {
    const haps = pattern.queryArc(startCycle, startCycle + spanCycles)
    const events: LoopEvent[] = []
    const laneSet = new Set<string>()
    for (const h of haps) {
      if (!h.hasOnset()) continue
      const v = h.value
      if (v === null || typeof v !== 'object') continue
      const sound = typeof v.s === 'string' ? v.s : 'triangle'
      const note = typeof v.note === 'string' || typeof v.note === 'number' ? String(v.note) : ''
      const midi = note ? noteToMidi(note) : null
      const begin = Number(h.part.begin.valueOf())
      const end = Math.max(begin + 0.03, Number((h.whole?.end ?? h.part.end).valueOf()))
      const cutoff = typeof v.cutoff === 'number' ? v.cutoff : undefined
      const gain = typeof v.gain === 'number' ? v.gain : 0.8
      // Split melodic layers into bass vs mid/lead so stacked synths don't cover each other.
      const lane = midi === null ? sound : midi < 48 ? `${sound} low` : `${sound} hi`
      laneSet.add(lane)
      events.push({ begin, end, lane, note, midi, cutoff, gain })
    }
    return { events, lanes: [...laneSet].slice(0, 6) }
  } catch {
    return { events: [], lanes: [] }
  }
}

function drawScopePanel(
  ctx2d: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  timeBuf: Float32Array<ArrayBuffer>,
  freqBuf: Uint8Array<ArrayBuffer>,
  hasSignal: boolean,
): number {
  ctx2d.save()
  ctx2d.beginPath()
  ctx2d.rect(x, y, w, h)
  ctx2d.clip()

  // Center zero line + faint grid
  ctx2d.strokeStyle = 'rgba(255,255,255,0.07)'
  ctx2d.lineWidth = 1
  ctx2d.beginPath()
  ctx2d.moveTo(x, y + h * 0.5)
  ctx2d.lineTo(x + w, y + h * 0.5)
  ctx2d.stroke()

  // Subtle spectrum bars behind waveform
  const bars = Math.max(16, Math.min(48, Math.floor(w / 6)))
  const barW = w / bars
  const maxBin = Math.min(freqBuf.length, 220)
  for (let i = 0; i < bars; i++) {
    const startBin = Math.floor(Math.pow(i / bars, 1.55) * maxBin)
    const endBin = Math.max(startBin + 1, Math.floor(Math.pow((i + 1) / bars, 1.55) * maxBin))
    let peak = 0
    for (let b = startBin; b < endBin && b < freqBuf.length; b++) {
      if (freqBuf[b]! > peak) peak = freqBuf[b]!
    }
    const norm = peak / 255
    const bh = norm * (h - 14)
    if (bh > 0.5) {
      ctx2d.fillStyle = `rgba(251, 146, 60, ${(0.12 + norm * 0.24).toFixed(2)})`
      ctx2d.fillRect(x + i * barW + 1, y + h - bh, Math.max(1, barW - 2), bh)
    }
  }

  // Zero-crossing triggered oscilloscope waveform
  let rms = 0
  for (let i = 0; i < timeBuf.length; i++) rms += timeBuf[i]! * timeBuf[i]!
  rms = Math.sqrt(rms / timeBuf.length)

  let trigger = 0
  if (hasSignal) {
    const half = Math.floor(timeBuf.length / 2)
    for (let i = 1; i < half; i++) {
      if (timeBuf[i - 1]! <= 0 && timeBuf[i]! > 0) { trigger = i; break }
    }
  }
  const samples = Math.min(320, timeBuf.length - trigger)
  ctx2d.strokeStyle = hasSignal ? '#fb923c' : 'rgba(251,146,60,0.35)'
  ctx2d.lineWidth = 1.6
  ctx2d.beginPath()
  for (let i = 0; i < samples; i++) {
    const px = x + (i / Math.max(1, samples - 1)) * w
    const s = hasSignal ? clamp(timeBuf[trigger + i]!, -1, 1) : 0
    const py = y + h * 0.5 - s * (h * 0.42)
    if (i === 0) ctx2d.moveTo(px, py)
    else ctx2d.lineTo(px, py)
  }
  ctx2d.stroke()

  ctx2d.fillStyle = 'rgba(255,255,255,0.45)'
  ctx2d.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx2d.fillText('OUT SCOPE', x + 6, y + 12)
  ctx2d.restore()
  return rms
}

function drawLoopPanel(
  ctx2d: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pattern: core.StrudelPattern | null,
  nowCycle: number,
  playing: boolean,
  spanCycles: number,
): void {
  ctx2d.save()
  ctx2d.beginPath()
  ctx2d.rect(x, y, w, h)
  ctx2d.clip()

  const baseCycle = Math.floor(Math.max(0, nowCycle) / spanCycles) * spanCycles
  const { events, lanes } = queryLoopEvents(pattern, baseCycle, spanCycles)
  const padTop = 16
  const padBot = 6
  const innerH = Math.max(16, h - padTop - padBot)

  // Beat grid lines
  const divs = spanCycles * 4
  for (let i = 0; i <= divs; i++) {
    const gx = x + (i / divs) * w
    ctx2d.strokeStyle = i % 4 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)'
    ctx2d.lineWidth = 1
    ctx2d.beginPath()
    ctx2d.moveTo(gx, y + padTop)
    ctx2d.lineTo(gx, y + h - padBot)
    ctx2d.stroke()
  }

  // Lane rows + scheduled events
  const laneCount = Math.max(1, lanes.length)
  const laneH = innerH / laneCount
  const cutoffPts: { px: number, py: number }[] = []

  for (let li = 0; li < lanes.length; li++) {
    const ly = y + padTop + li * laneH
    ctx2d.fillStyle = 'rgba(255,255,255,0.32)'
    ctx2d.font = '600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx2d.fillText(lanes[li]!, x + 5, ly + Math.min(11, laneH - 2))
  }

  for (const ev of events) {
    const li = Math.max(0, lanes.indexOf(ev.lane))
    const col = LANE_COLORS[li % LANE_COLORS.length]!
    const rx = x + ((ev.begin - baseCycle) / spanCycles) * w
    const rw = Math.max(3, ((Math.min(baseCycle + spanCycles, ev.end) - ev.begin) / spanCycles) * w - 1.5)
    const ry = y + padTop + li * laneH + 2
    const rh = Math.max(4, laneH - 4)
    const hitNow = playing && nowCycle >= ev.begin && nowCycle <= ev.end
    ctx2d.fillStyle = col
    ctx2d.globalAlpha = hitNow ? 0.92 : clamp(0.28 + ev.gain * 0.42, 0.28, 0.72)
    ctx2d.fillRect(rx, ry, rw, rh)
    if (hitNow) {
      ctx2d.globalAlpha = 0.9
      ctx2d.strokeStyle = '#ffffff'
      ctx2d.lineWidth = 1
      ctx2d.strokeRect(rx + 0.5, ry + 0.5, Math.max(1, rw - 1), Math.max(1, rh - 1))
    }
    ctx2d.globalAlpha = 1
    if (ev.note && rw > 20 && rh >= 10) {
      ctx2d.fillStyle = '#141311'
      ctx2d.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx2d.fillText(ev.note, rx + 3, ry + rh - 2)
    }
    if (ev.cutoff !== undefined) {
      const cNorm = clamp(Math.log(clamp(ev.cutoff, 120, 12000) / 120) / Math.log(12000 / 120), 0, 1)
      cutoffPts.push({ px: rx + rw * 0.5, py: y + padTop + (1 - cNorm) * innerH })
    }
  }

  // Filter cutoff curve overlay across the cycle
  if (cutoffPts.length >= 2) {
    cutoffPts.sort((a, b) => a.px - b.px)
    ctx2d.strokeStyle = 'rgba(250, 204, 21, 0.72)'
    ctx2d.lineWidth = 1.25
    ctx2d.setLineDash([3, 2])
    ctx2d.beginPath()
    cutoffPts.forEach((pt, idx) => { if (idx === 0) ctx2d.moveTo(pt.px, pt.py); else ctx2d.lineTo(pt.px, pt.py) })
    ctx2d.stroke()
    ctx2d.setLineDash([])
  }

  // Playhead cursor
  if (playing) {
    const phase = ((nowCycle - baseCycle) % spanCycles + spanCycles) % spanCycles
    const px = x + (phase / spanCycles) * w
    ctx2d.strokeStyle = '#ffffff'
    ctx2d.lineWidth = 1.5
    ctx2d.beginPath()
    ctx2d.moveTo(px, y + padTop - 2)
    ctx2d.lineTo(px, y + h - padBot + 2)
    ctx2d.stroke()
  }

  ctx2d.fillStyle = 'rgba(255,255,255,0.45)'
  ctx2d.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx2d.fillText(`LOOP · C${String(baseCycle + 1)}–${String(baseCycle + spanCycles)}${cutoffPts.length >= 2 ? ' · LPF' : ''}`, x + 6, y + 12)
  ctx2d.restore()
}

function AudioVisualizer({
  pattern,
  playing,
  ctxState,
  onUnlock,
}: {
  pattern: core.StrudelPattern | null
  playing: boolean
  ctxState: string
  onUnlock: () => void
}) {
  const [mode, setMode] = useState<ScopeMode>('split')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const patRef = useRef(pattern)
  patRef.current = pattern
  const playingRef = useRef(playing)
  playingRef.current = playing

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const ctx2d = canvas.getContext('2d')
    if (ctx2d === null) return
    const timeBuf = new Float32Array(new ArrayBuffer(1024 * 4))
    const freqBuf = new Uint8Array(new ArrayBuffer(512))
    let raf = 0

    const draw = () => {
      const dpr = window.devicePixelRatio || 1
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (w > 0 && h > 0) {
        const bw = Math.round(w * dpr)
        const bh = Math.round(h * dpr)
        if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh }
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx2d.fillStyle = '#161513'
        ctx2d.fillRect(0, 0, w, h)

        const analyser = masterAnalyser
        let hasSignal = false
        if (analyser !== null && playingRef.current && activeCtx?.state === 'running') {
          analyser.getFloatTimeDomainData(timeBuf)
          analyser.getByteFrequencyData(freqBuf)
          hasSignal = true
        } else {
          timeBuf.fill(0)
          freqBuf.fill(0)
        }
        const nowCycle = scheduler?.scheduler?.now() ?? 0

        if (mode === 'scope') {
          drawScopePanel(ctx2d, 0, 0, w, h, timeBuf, freqBuf, hasSignal)
        } else if (mode === 'loop') {
          drawLoopPanel(ctx2d, 0, 0, w, h, patRef.current, nowCycle, playingRef.current, 2)
        } else {
          const mid = Math.floor(w * 0.44)
          drawScopePanel(ctx2d, 0, 0, mid - 1, h, timeBuf, freqBuf, hasSignal)
          ctx2d.fillStyle = 'rgba(255,255,255,0.12)'
          ctx2d.fillRect(mid - 1, 0, 1, h)
          drawLoopPanel(ctx2d, mid, 0, w - mid, h, patRef.current, nowCycle, playingRef.current, 1)
        }
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf) }
  }, [mode])

  const suspended = playing && ctxState === 'suspended'

  return (
    <div className="music-scope" data-brne="music-scope">
      <canvas ref={canvasRef} className="music-scope-canvas" />
      <div className="music-scope-tabs">
        {suspended && (
          <button type="button" className="scope-pill warn" onClick={onUnlock}>Tap for sound</button>
        )}
        {(['split', 'scope', 'loop'] as const).map((m) => (
          <button key={m} type="button" className={mode === m ? 'scope-pill on' : 'scope-pill'} onClick={() => { setMode(m) }}>
            {m === 'split' ? 'Both' : m === 'scope' ? 'Scope' : 'Loop'}
          </button>
        ))}
      </div>
    </div>
  )
}

const editorTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '12px', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', lineHeight: '18px' },
  '.cm-gutters': { backgroundColor: 'var(--muted)', color: 'var(--muted-foreground)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--muted) 60%, transparent)' },
})

const bpmOf = (cps: number): number => Math.round(cps * 240 * 10) / 10
const timeOf = (at: number): string => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const fmtHz = (hz: number, offCond: boolean): string => (offCond ? 'OFF' : hz >= 1000 ? `${(hz / 1000).toFixed(1)}k` : `${String(Math.round(hz))}Hz`)
const fmtPct = (v: number, offZero: boolean): string => (offZero && v < 0.01 ? 'CODE' : `${String(Math.round(v * 100))}%`)

function MusicView({ answer, call }: { answer: Answer, call: CallTool | null }) {
  const [draft, setDraft] = useState(answer.code)
  const [edited, setEdited] = useState(false)
  const [baseRev, setBaseRev] = useState(answer.rev)
  const [error, setError] = useState<string | null>(null)
  const [audioNote, setAudioNote] = useState<string | null>(null)
  const [ctxState, setCtxState] = useState<string>('idle')
  const [busy, setBusy] = useState(false)
  const [showCode, setShowCode] = useState(true)
  const [liveBpm, setLiveBpm] = useState(() => clamp(bpmOf(answer.cps), 40, 240))
  const [knobs, setKnobs] = useState<Knobs>(() => normalizeKnobs(answer.knobs))
  const draggingBpm = useRef(false)
  const draggingFx = useRef(false)
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const quiet = useRef(false)
  const onText = useRef<(text: string) => void>(() => undefined)
  onText.current = (text) => { setDraft(text); setEdited(true) }
  const pushTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const hostKnobs = useMemo(() => normalizeKnobs(answer.knobs), [answer.knobs])
  const hostKnobsKey = `${hostKnobs.lpf}|${hostKnobs.lpq}|${hostKnobs.hpf}|${hostKnobs.room}|${hostKnobs.delay}|${hostKnobs.speed}|${hostKnobs.gain}`

  useEffect(() => {
    if (!draggingFx.current) setKnobs(hostKnobs)
  }, [hostKnobsKey])
  useEffect(() => {
    if (!draggingBpm.current) setLiveBpm(clamp(bpmOf(answer.cps), 40, 240))
  }, [answer.cps])

  useEffect(() => {
    if (!showCode || host.current === null) return
    const v = new EditorView({
      doc: draft,
      parent: host.current,
      extensions: [basicSetup, javascript(), editorTheme,
        EditorView.updateListener.of((u) => { if (u.docChanged && !quiet.current) onText.current(u.state.doc.toString()) })],
    })
    view.current = v
    return () => { v.destroy(); view.current = null }
  }, [showCode])

  useEffect(() => {
    const v = view.current
    if (v === null) return
    const now = v.state.doc.toString()
    if (now === draft) return
    quiet.current = true
    v.dispatch({ changes: { from: 0, to: now.length, insert: draft } })
    quiet.current = false
  }, [draft])

  useEffect(() => {
    if (!edited) { setDraft(answer.code); setBaseRev(answer.rev) }
  }, [answer.code, answer.rev, edited])

  // Parse and evaluate host code once per code change so knob turns never re-parse the AST.
  const evaluated = useMemo(() => {
    if (!answer.code) return { pattern: null as unknown, cps: answer.cps, err: null as string | null }
    try {
      const r = live(answer.code)
      return { pattern: r.pattern, cps: r.cps ?? answer.cps, err: null as string | null }
    } catch (e) {
      return { pattern: null as unknown, cps: answer.cps, err: e instanceof Error ? e.message : String(e) }
    }
  }, [answer.code, answer.cps])

  const shapedForPlot = useMemo(() => applyKnobs(evaluated.pattern, knobs), [evaluated.pattern, knobs])

  const knobsRef = useRef(knobs)
  knobsRef.current = knobs
  const bpmRef = useRef(liveBpm)
  bpmRef.current = liveBpm
  const evalRef = useRef(evaluated)
  evalRef.current = evaluated
  const playingRef = useRef(answer.playing)
  playingRef.current = answer.playing

  const unlockAudio = useCallback(() => {
    if (activeCtx !== null && activeCtx.state === 'suspended') {
      void activeCtx.resume().then(() => {
        setCtxState(activeCtx?.state ?? 'idle')
        if (activeCtx?.state === 'running') setAudioNote(null)
      }).catch(() => undefined)
    }
  }, [])

  const pushLivePattern = useCallback((nextKnobs: Knobs, nextBpm?: number) => {
    if (!playingRef.current || evalRef.current.pattern === null) return
    clearTimeout(pushTimer.current)
    pushTimer.current = setTimeout(() => {
      if (!playingRef.current || evalRef.current.pattern === null || scheduler === null) return
      if (nextBpm !== undefined) scheduler.setCps(nextBpm / 240)
      const shaped = applyKnobs(evalRef.current.pattern, nextKnobs)
      if (shaped !== null) void scheduler.setPattern(shaped, true).catch(() => undefined)
    }, 45)
  }, [])

  // Follow host playback state, code, and tempo.
  useEffect(() => {
    if (!answer.playing) {
      if (answer.paused === true) { scheduler?.pause(); setCtxState('paused') }
      else { halt(); setCtxState('idle') }
      return
    }
    if (evaluated.err !== null) {
      setAudioNote(`the code of the host did not evaluate in the page: ${evaluated.err}`)
      return
    }
    if (evaluated.pattern === null) return
    const { repl, ctx } = ensureAudio()
    repl.setCps(bpmRef.current / 240)
    const shaped = applyKnobs(evaluated.pattern, knobsRef.current)
    if (shaped === null) return
    let cancelled = false
    void initAudio({ disableWorklets: true }).then(async () => {
      if (cancelled) return
      if (ctx.state === 'suspended') {
        try { await ctx.resume() } catch { /* autoplay gesture needed */ }
      }
      if (cancelled) return
      await repl.setPattern(shaped, true)
      setCtxState(ctx.state)
      setAudioNote(ctx.state === 'running' ? null : 'Sound is waiting for a click: tap anywhere or press Play.')
    }).catch((e: unknown) => {
      if (!cancelled) setAudioNote(`the sound did not start: ${e instanceof Error ? e.message : String(e)}`)
    })
    return () => { cancelled = true }
  }, [answer.code, answer.cps, answer.playing, answer.paused, evaluated])

  useEffect(() => {
    if (!answer.playing || draggingFx.current) return
    pushLivePattern(hostKnobs)
  }, [hostKnobsKey, answer.playing, pushLivePattern])

  useEffect(() => () => { clearTimeout(pushTimer.current); halt() }, [])

  const send = useCallback(async (args: Record<string, unknown>, quietBusy = false): Promise<boolean> => {
    if (call === null) { setError('the page has no connection to the host'); return false }
    if (!quietBusy) setBusy(true)
    try {
      const why = failure(await call({ name: 'operator', arguments: args }))
      setError(why)
      return why === null
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      if (!quietBusy) setBusy(false)
    }
  }, [call])

  const updateKnob = useCallback(<K extends keyof Knobs>(key: K, val: number) => {
    unlockAudio()
    draggingFx.current = true
    setKnobs((prev) => {
      const next = { ...prev, [key]: val }
      knobsRef.current = next
      pushLivePattern(next)
      return next
    })
  }, [pushLivePattern, unlockAudio])

  const commitKnob = useCallback(<K extends keyof Knobs>(key: K, val: number) => {
    draggingFx.current = false
    const rounded = key === 'lpf' || key === 'hpf' ? Math.round(val) : Math.round(val * 100) / 100
    setKnobs((prev) => {
      const next = { ...prev, [key]: rounded }
      knobsRef.current = next
      pushLivePattern(next)
      return next
    })
    void send({ op: 'knobs', knobs: { [key]: rounded } }, true)
  }, [pushLivePattern, send])

  const resetKnobs = useCallback(() => {
    unlockAudio()
    draggingFx.current = false
    setKnobs(DEFAULT_KNOBS)
    knobsRef.current = DEFAULT_KNOBS
    pushLivePattern(DEFAULT_KNOBS)
    void send({ op: 'knobs', knobs: { reset: true } }, true)
  }, [pushLivePattern, send, unlockAudio])

  const onBpmChange = useCallback((v: number) => {
    unlockAudio()
    draggingBpm.current = true
    const rounded = Math.round(v)
    setLiveBpm(rounded)
    bpmRef.current = rounded
    if (playingRef.current && scheduler !== null) scheduler.setCps(rounded / 240)
  }, [unlockAudio])

  const onBpmCommit = useCallback((v: number) => {
    draggingBpm.current = false
    const rounded = Math.round(v)
    setLiveBpm(rounded)
    bpmRef.current = rounded
    if (rounded !== Math.round(bpmOf(answer.cps))) {
      void send({ op: 'patch', patch: { cpm: rounded / 4 } }, true)
    }
  }, [answer.cps, send])

  const evaluate = useCallback(() => {
    unlockAudio()
    const code = view.current?.state.doc.toString() ?? draft
    try {
      live(code)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return
    }
    void send({ op: 'code', code, base: baseRev }).then((ok) => { if (ok) setEdited(false) })
  }, [draft, baseRev, send, unlockAudio])

  const play = useCallback(() => {
    // Create and resume the AudioContext directly inside the user click gesture.
    const { ctx } = ensureAudio()
    void ctx.resume().then(() => {
      setCtxState(ctx.state)
      if (ctx.state === 'running') setAudioNote(null)
    }).catch(() => undefined)
    if (answer.playing) return
    void send({ op: 'play' })
  }, [answer.playing, send])
  const pause = useCallback(() => { void send({ op: 'pause' }) }, [send])
  const stop = useCallback(() => { void send({ op: 'stop' }) }, [send])

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey)) return
    if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); evaluate() }
    if (event.key === '.') { event.preventDefault(); event.stopPropagation(); stop() }
  }

  const comment = () => {
    const v = view.current
    if (v === null) return
    const { from, to } = v.state.selection.main
    const text = v.state.doc.toString()
    const next = toggleComment(text, from, to)
    v.dispatch({ changes: { from: 0, to: text.length, insert: next.text }, selection: { anchor: next.start, head: next.end } })
    v.focus()
  }

  const newer = edited && answer.rev !== baseRev
  const status = answer.playing ? 'playing' : answer.paused === true ? 'paused' : 'stopped'
  const anyFx = knobs.lpf < 11750 || knobs.lpq > 0.15 || knobs.hpf > 24 || knobs.room > 0.01 || knobs.delay > 0.01 || Math.abs(knobs.speed - 1) > 0.015 || Math.abs(knobs.gain - 1) > 0.015

  return (
    <div className="music" data-brne="music" onPointerDown={unlockAudio}>
      <div className="music-bar">
        {answer.playing
          ? <button type="button" className="music-btn on" onClick={pause} disabled={busy} title="Pause: the notes ring out" aria-label="Pause" data-brne="music-pause"><Icon name="pause" /></button>
          : <button type="button" className="music-btn" onClick={play} disabled={busy} title="Play" aria-label="Play" data-brne="music-play"><Icon name="play" /></button>}
        <button type="button" className="music-btn" onClick={stop} disabled={busy} title="Stop: cut the sound (Cmd+.)" aria-label="Stop" data-brne="music-stop"><Icon name="stop" /></button>
        <button type="button" className="music-btn" onClick={evaluate} disabled={busy} title="Evaluate (Cmd+Enter)" aria-label="Evaluate" data-brne="music-eval"><Icon name="evaluate" /></button>
        <button type="button" className="music-btn" onMouseDown={(e) => { e.preventDefault() }} onClick={comment} disabled={busy || !showCode} title="Comment selected lines (Cmd+/)" aria-label="Comment" data-brne="music-comment"><Icon name="comment" /></button>
        <button type="button" className={showCode ? 'music-btn on-subtle' : 'music-btn'} onClick={() => { setShowCode((v) => !v) }} title={showCode ? 'Hide code' : 'Show code'} aria-label="Toggle code" data-brne="music-toggle-code">
          <Icon name="code" /> <span>Code</span>
        </button>
        <button type="button" className={anyFx ? 'music-btn drop-ready' : 'music-btn'} onClick={resetKnobs} disabled={!anyFx} title="Snap all FX knobs back to neutral (instant drop)" data-brne="music-reset-knobs">
          <Icon name="reset" /> <span>Drop</span>
        </button>
        <span className="music-state">{status} · rev {answer.rev}{edited ? ' · edited' : ''}</span>
      </div>

      <AudioVisualizer pattern={shapedForPlot} playing={answer.playing} ctxState={ctxState} onUnlock={unlockAudio} />

      <div className="music-rack" data-brne="music-knobs">
        <RotaryKnob label="Tempo" value={liveBpm} min={50} max={220} defaultValue={120} active={answer.playing}
          format={(v) => `${String(Math.round(v))}`} onChange={onBpmChange} onCommit={onBpmCommit} testId="knob-bpm" />
        <RotaryKnob label="Low Pass" value={knobs.lpf} min={120} max={12000} defaultValue={12000} log active={knobs.lpf < 11750}
          format={(v) => fmtHz(v, v >= 11750)} onChange={(v) => { updateKnob('lpf', v) }} onCommit={(v) => { commitKnob('lpf', v) }} testId="knob-lpf" />
        <RotaryKnob label="Reso" value={knobs.lpq} min={0} max={15} defaultValue={0} active={knobs.lpq > 0.15}
          format={(v) => (v <= 0.15 ? 'OFF' : v.toFixed(1))} onChange={(v) => { updateKnob('lpq', v) }} onCommit={(v) => { commitKnob('lpq', v) }} testId="knob-lpq" />
        <RotaryKnob label="High Pass" value={knobs.hpf} min={20} max={4000} defaultValue={20} log active={knobs.hpf > 24}
          format={(v) => fmtHz(v, v <= 24)} onChange={(v) => { updateKnob('hpf', v) }} onCommit={(v) => { commitKnob('hpf', v) }} testId="knob-hpf" />
        <RotaryKnob label="Reverb" value={knobs.room} min={0} max={1} defaultValue={0} active={knobs.room > 0.01}
          format={(v) => fmtPct(v, true)} onChange={(v) => { updateKnob('room', v) }} onCommit={(v) => { commitKnob('room', v) }} testId="knob-room" />
        <RotaryKnob label="Delay" value={knobs.delay} min={0} max={0.85} defaultValue={0} active={knobs.delay > 0.01}
          format={(v) => fmtPct(v, true)} onChange={(v) => { updateKnob('delay', v) }} onCommit={(v) => { commitKnob('delay', v) }} testId="knob-delay" />
        <RotaryKnob label="Speed" value={knobs.speed} min={0.5} max={2} defaultValue={1} bipolar active={Math.abs(knobs.speed - 1) > 0.015}
          format={(v) => `${v.toFixed(2)}x`} onChange={(v) => { updateKnob('speed', v) }} onCommit={(v) => { commitKnob('speed', v) }} testId="knob-speed" />
        <RotaryKnob label="Volume" value={knobs.gain} min={0} max={1.5} defaultValue={1} bipolar active={Math.abs(knobs.gain - 1) > 0.015}
          format={(v) => fmtPct(v, false)} onChange={(v) => { updateKnob('gain', v) }} onCommit={(v) => { commitKnob('gain', v) }} testId="knob-gain" />
      </div>

      {answer.blocks.length > 0 && (
        <div className="music-blocks" data-brne="music-blocks">
          {answer.blocks.map((b) => (
            <button key={b.index} type="button" className={b.muted ? 'music-chip muted' : 'music-chip live'} disabled={busy}
              title={b.muted ? 'Unmute track' : 'Mute track'} aria-label={`${b.muted ? 'Unmute' : 'Mute'} block ${String(b.index)}`}
              onClick={() => { void send({ op: 'patch', patch: b.muted ? { unmute: [b.index] } : { mute: [b.index] } }) }}>
              <span className="music-led" aria-hidden="true" />
              <Icon name={b.muted ? 'muted' : 'sound'} />
              <span>{b.label === '$' ? `Track ${String(b.index + 1)}` : b.label || `Track ${String(b.index + 1)}`}</span>
            </button>
          ))}
        </div>
      )}

      {newer && (
        <div className="music-note" data-brne="music-newer">
          The agent changed the code while you edited.
          <button type="button" className="music-link" onClick={() => { setEdited(false) }}>Load it</button>
        </div>
      )}
      {error !== null && <div className="music-error" data-brne="music-error">{error}</div>}
      {audioNote !== null && <div className="music-note" data-brne="music-audio">{audioNote}</div>}

      {showCode && <div className="music-editor" ref={host} onKeyDownCapture={onKey} data-brne="music-code" />}

      {answer.log.length > 0 && (
        <ol className="music-log" data-brne="music-log">
          {[...answer.log].reverse().slice(0, 5).map((e, i) => (
            <li key={`${String(e.at)}-${String(i)}`}><span className="music-time">{timeOf(e.at)}</span> <b>{e.by}</b> {e.text}</li>
          ))}
        </ol>
      )}
    </div>
  )
}

const Music = defineComponent({
  name: 'Music',
  description: 'The live-coding music console with live scope/loop plots and rotary knobs. answer: the answer of the query getCode.',
  props: z.object({ answer: z.any() }),
  component: ({ props }) => {
    const call = useContext(ToolsContext)
    const answer = props.answer as Answer | null | undefined
    if (answer === null || answer === undefined || typeof answer.code !== 'string') return <p className="text-xs text-muted-foreground">Loading the music.</p>
    return <MusicView answer={answer} call={call} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Music, slots: ['Card.children'] }] },
})
