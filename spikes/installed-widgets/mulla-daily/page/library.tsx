/**
 * Components of the Mulla Nasruddin widget: Story (text with paragraphs) and AudioClip (plays the discourse
 * recording from the story's timestamp). The page's CSP blocks remote media, so the host fetches a slice of the mp3
 * and the page decodes and plays it with Web Audio.
 */
import { action, defineComponent, useTriggerAction } from '@openuidev/react-lang'
import type { ActionPlan } from '@openuidev/react-lang'
import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'

const Story = defineComponent({
  name: 'Story',
  description: 'The story text. Blank lines separate paragraphs.',
  props: z.object({ text: z.string() }),
  component: ({ props }) => <div className="mulla-story text-[15px] leading-relaxed">{props.text}</div>,
})

const TopBar = defineComponent({
  name: 'TopBar',
  description: 'Fixed header with language tabs and navigation: heading, source, lang ("en" | "hi"), isRead, toEn, toHi, prev, home, next, mark actions, readCount.',
  props: z.object({
    heading: z.string(),
    source: z.string(),
    lang: z.string(),
    isRead: z.boolean().optional(),
    toEn: action().optional(),
    toHi: action().optional(),
    prev: action().optional(),
    home: action().optional(),
    next: action().optional(),
    mark: action().optional(),
    readCount: z.string().optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    const pick = (a: unknown, label: string): void => {
      if (a) void trigger(label, undefined, a as ActionPlan)
    }
    const tab = (on: boolean): string =>
      `h-7 rounded-md px-2.5 text-xs font-medium ${on ? 'bg-primary text-primary-foreground' : 'border border-border text-foreground'}`
    return (
      <div className="mulla-top sticky top-0 z-10 -mx-3 -mt-3 flex flex-col gap-1 border-b border-border bg-card px-3 pb-2 pt-3">
        <div className="flex items-center gap-2 pr-14">
          <button type="button" className={tab(props.lang !== 'hi')} onClick={() => pick(props.toEn, 'English')}>
            English
          </button>
          <button type="button" className={tab(props.lang === 'hi')} onClick={() => pick(props.toHi, 'Hindi')}>
            हिंदी
          </button>
          {props.isRead ? <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">Read before</span> : null}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="h-7 rounded-md px-2 text-xs hover:bg-muted" onClick={() => pick(props.prev, 'Prev')}>
            ‹ Prev
          </button>
          <button type="button" className="h-7 rounded-md border border-border px-2 text-xs" onClick={() => pick(props.home, 'Today')}>
            Today
          </button>
          <button type="button" className="h-7 rounded-md px-2 text-xs hover:bg-muted" onClick={() => pick(props.next, 'Next')}>
            Next ›
          </button>
          <button
            type="button"
            className={`h-7 rounded-md px-2 text-xs ${props.isRead ? 'bg-muted text-muted-foreground' : 'border border-border'}`}
            onClick={() => pick(props.mark, 'Mark read')}
          >
            {props.isRead ? 'Read ✓' : 'Mark read'}
          </button>
          {props.readCount ? <span className="ml-auto text-[11px] text-muted-foreground">{props.readCount}</span> : null}
        </div>
        <div className="text-sm font-semibold">{props.heading}</div>
        {props.source ? <div className="text-xs text-muted-foreground">{props.source}</div> : null}
      </div>
    )
  },
})

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}

function b64ToBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

interface ClipData {
  b64?: string
  start?: number
  cue?: number
  href?: string
  error?: string
}

const AudioClip = defineComponent({
  name: 'AudioClip',
  description: 'Player for the discourse audio. label, href (the mp3 link), data (the clip Mutation data), status (the clip Mutation status), load (action that runs the clip Mutation).',
  props: z.object({
    label: z.string(),
    href: z.string(),
    data: z.any().optional(),
    status: z.string().optional(),
    load: action().optional(),
    onPlay: action().optional(),
    onPause: action().optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    const ctxRef = useRef<AudioContext | null>(null)
    const srcRef = useRef<AudioBufferSourceNode | null>(null)
    const [buffer, setBuffer] = useState<AudioBuffer | null>(null)
    const [bufHref, setBufHref] = useState('')
    const [playing, setPlaying] = useState(false)
    const [wantPlay, setWantPlay] = useState(false)
    const [pos, setPos] = useState(0)
    const [err, setErr] = useState('')
    const [copied, setCopied] = useState(false)
    const startedAt = useRef(0)
    const offsetAt = useRef(0)
    const unwrap = (v: unknown): ClipData => {
      let x: unknown = v
      for (let i = 0; i < 4 && x !== null && typeof x === 'object'; i++) {
        const o = x as Record<string, unknown>
        if (typeof o.b64 === 'string' || typeof o.error === 'string') return o as ClipData
        if (typeof o.text === 'string') {
          try {
            x = JSON.parse(o.text)
            continue
          } catch {
            return {}
          }
        }
        x = o.result ?? o.data ?? o.structuredContent ?? (Array.isArray(o.content) ? o.content[0] : undefined)
      }
      if (typeof x === 'string') {
        try {
          return unwrap(JSON.parse(x))
        } catch {
          return {}
        }
      }
      return {}
    }
    const data = unwrap(props.data)
    const clipStart = typeof data.start === 'number' ? data.start : 0
    const fresh = data.href === props.href

    const report = (on: boolean): void => {
      const a = on ? props.onPlay : props.onPause
      if (a) void trigger(on ? 'Playing' : 'Paused', undefined, a as unknown as ActionPlan)
    }

    const stop = (): void => {
      if (srcRef.current) {
        try {
          srcRef.current.onended = null
          srcRef.current.stop()
        } catch {
          /* already stopped */
        }
        srcRef.current = null
      }
    }

    const playFrom = (buf: AudioBuffer, at: number): void => {
      const ctx = ctxRef.current
      if (!ctx) return
      stop()
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.connect(ctx.destination)
      src.onended = () => {
        if (srcRef.current === src) {
          setPlaying(false)
          report(false)
          offsetAt.current = 0
          srcRef.current = null
        }
      }
      src.start(0, Math.min(at, Math.max(0, buf.duration - 0.05)))
      srcRef.current = src
      startedAt.current = ctx.currentTime - at
      if (!srcRef.current || srcRef.current === src) report(true)
      setPlaying(true)
    }

    // A new story: drop the old audio.
    useEffect(() => {
      stop()
      setPlaying(false)
      setWantPlay(false)
      setPos(0)
      offsetAt.current = 0
      setErr('')
      setCopied(false)
      return () => stop()
    }, [props.href])

    // A clip arrived: decode it, and play if asked.
    useEffect(() => {
      if (!fresh) return
      if (data.error) {
        setErr(data.error)
        setWantPlay(false)
        return
      }
      if (!data.b64 || !ctxRef.current) return
      const ctx = ctxRef.current
      let live = true
      ctx
        .decodeAudioData(b64ToBuffer(data.b64))
        .then((buf) => {
          if (!live) return
          setBuffer(buf)
          setBufHref(`${props.href}@${clipStart}`)
          const cue = typeof data.cue === 'number' ? data.cue : 0
          offsetAt.current = cue
          setPos(cue)
          if (wantPlay) {
            playFrom(buf, cue)
            setWantPlay(false)
          }
        })
        .catch(() => {
          if (live) setErr('Could not decode this audio.')
        })
      return () => {
        live = false
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data.b64, data.error, fresh])

    // Clock.
    useEffect(() => {
      if (!playing) return
      let raf = 0
      const tick = (): void => {
        const ctx = ctxRef.current
        if (ctx) setPos(ctx.currentTime - startedAt.current)
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      return () => cancelAnimationFrame(raf)
    }, [playing])

    const haveBuf = buffer !== null && bufHref === `${props.href}@${clipStart}` && fresh
    const loading = props.status === 'loading' || (wantPlay && !haveBuf && !err)

    const onPlay = (): void => {
      setErr('')
      if (!ctxRef.current) ctxRef.current = new AudioContext()
      ctxRef.current.resume().catch(() => undefined)
      if (playing) {
        offsetAt.current = ctxRef.current.currentTime - startedAt.current
        stop()
        setPlaying(false)
        report(false)
        return
      }
      if (haveBuf && buffer) {
        playFrom(buffer, offsetAt.current)
        return
      }
      setWantPlay(true)
      if (props.load) void trigger('Load audio', undefined, props.load as unknown as ActionPlan)
    }

    const seek = (d: number): void => {
      if (!haveBuf || !buffer) return
      const ctx = ctxRef.current
      const cur = playing && ctx ? ctx.currentTime - startedAt.current : offsetAt.current
      const next = Math.max(0, Math.min(buffer.duration - 0.1, cur + d))
      offsetAt.current = next
      setPos(next)
      if (playing) playFrom(buffer, next)
    }

    const seekTo = (t: number): void => {
      if (!haveBuf || !buffer) return
      const next = Math.max(0, Math.min(buffer.duration - 0.1, t))
      offsetAt.current = next
      setPos(next)
      if (playing) playFrom(buffer, next)
    }

    if (!props.href) return null
    const dur = haveBuf && buffer ? buffer.duration : 0
    const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0
    return (
      <div className="mulla-player sticky bottom-0 z-10 -mx-3 -mb-3 flex flex-col gap-1.5 border-t border-border bg-card px-3 pb-3 pt-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPlay}
            className="h-7 min-w-16 rounded-md bg-primary px-2 text-xs font-medium text-primary-foreground"
          >
            {loading ? 'Loading…' : playing ? 'Pause' : 'Play'}
          </button>
          {[-60, -15, 15, 60].map((d) => (
            <button key={d} type="button" onClick={() => seek(d)} disabled={!haveBuf} className="h-7 rounded-md px-1 text-xs text-muted-foreground disabled:opacity-40">
              {d < 0 ? '−' : '+'}
              {Math.abs(d) >= 60 ? `${Math.abs(d) / 60}m` : `${Math.abs(d)}s`}
            </button>
          ))}
          <span className="ml-auto text-xs tabular-nums text-muted-foreground">
            {haveBuf ? `${fmt(clipStart + pos)}` : props.label}
          </span>
        </div>
        {haveBuf ? (
          <div
            className="h-2 w-full cursor-pointer overflow-hidden rounded bg-muted"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              seekTo(((e.clientX - r.left) / r.width) * dur)
            }}
          >
            <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
        ) : null}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{haveBuf ? props.label : ''}</span>
          <button
            type="button"
            className="ml-auto underline"
            onClick={() => {
              void trigger('Open talk', undefined, { type: 'open_url', params: { url: props.href } })
            }}
          >
            Open talk ↗
          </button>
          <button
            type="button"
            className="underline"
            onClick={() => {
              navigator.clipboard
                .writeText(props.href)
                .then(() => {
                  setCopied(true)
                })
                .catch(() => undefined)
            }}
          >
            {copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>
        {err ? <div className="text-xs text-destructive">{err}</div> : null}
        {props.status === 'error' ? <div className="text-xs text-destructive">Audio request failed.</div> : null}
        {wantPlay && !haveBuf ? (
          <div className="text-[11px] text-muted-foreground">
            status: {String(props.status)} · data: {JSON.stringify(props.data ?? null).slice(0, 120)} · fresh: {String(fresh)}
          </div>
        ) : null}
      </div>
    )
  },
})

export const library = widgetLibrary.extend({
  components: {
    add: [
      { component: Story, slots: ['Card.children'] },
      { component: TopBar, slots: ['Card.children'] },
      { component: AudioClip, slots: ['Card.children'] },
    ],
  },
})
