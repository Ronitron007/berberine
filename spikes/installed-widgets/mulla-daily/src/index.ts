/**
 * Mulla Nasruddin — one story a day, from Osho's English and Hindi discourses.
 * The story changes on its own at local midnight. Prev / Next browse; Today returns.
 */
import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'
import { STORIES } from './stories'

const SLUG = 'mulla-daily'
const EPOCH = Date.UTC(2026, 11, 9)

type Lang = 'en' | 'hi'

interface State {
  day: number
  offset: number
  lang: Lang
  read: number[]
  chip?: string
}

/** A fixed shuffle so English and Hindi stories mix and books don't cluster. */
function makeOrder(lang: Lang): number[] {
  const order: number[] = []
  STORIES.forEach((row, i) => {
    if (row[0] === lang) order.push(i)
  })
  const n = order.length
  let seed = 0x9e3779b9
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = seed
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const tmp = order[i]
    order[i] = order[j]
    order[j] = tmp
  }
  return order
}

const ORDERS: Record<Lang, number[]> = { en: makeOrder('en'), hi: makeOrder('hi') }

function today(): number {
  const d = new Date()
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 86400000)
}

function current(state: State): { idx: number; pos: number; n: number; offset: number; lang: Lang } {
  const day = today()
  const offset = state.day === day ? state.offset : 0
  const lang: Lang = state.lang === 'hi' ? 'hi' : 'en'
  const order = ORDERS[lang]
  const n = order.length
  const pos = (((day + offset) % n) + n) % n
  return { idx: order[pos], pos, n, offset, lang }
}

function readList(state: State): number[] {
  return Array.isArray(state.read) ? state.read : []
}

function view(state: State): Record<string, string | number | boolean> {
  const { idx, pos, n, offset, lang } = current(state)
  const read = readList(state)
  const isRead = read.includes(idx)
  const readInLang = read.filter((i) => STORIES[i] !== undefined && STORIES[i][0] === lang).length
  const [, book, chapter, date] = STORIES[idx]
  const audio = STORIES[idx][5]
  const url = STORIES[idx][6]
  const sec = STORIES[idx][7]
  const text = STORIES[idx][4]
  const source = [book, chapter, date].filter((x) => x.length > 0).join(' · ')
  return {
    heading: offset === 0 ? 'Mulla Nasruddin · today' : 'Mulla Nasruddin',
    source,
    text,
    position: `${pos + 1} / ${n}`,
    isRead,
    readLabel: isRead ? 'Read ✓' : 'Mark read',
    readVariant: isRead ? 'secondary' : 'outline',
    readCount: `Read ${readInLang} of ${n}`,
    hasAudio: audio.length > 0,
    audio,
    href: url.length > 0 ? `${url}#t=${Math.max(0, sec - 20)}` : '',
    offset,
    lang,
    enVariant: lang === 'en' ? 'default' : 'outline',
    hiVariant: lang === 'hi' ? 'default' : 'outline',
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function toBase64(bytes: Uint8Array): string {
  const parts: string[] = []
  let chunk = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0
    const n = (a << 16) | (b << 8) | c
    chunk += B64[(n >> 18) & 63] + B64[(n >> 12) & 63]
    chunk += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '='
    chunk += i + 2 < bytes.length ? B64[n & 63] : '='
    if (chunk.length > 65536) {
      parts.push(chunk)
      chunk = ''
    }
  }
  parts.push(chunk)
  return parts.join('')
}

const LEAD = 20
const IDLE = "Today's story"

function short(t: string): string {
  return t.length > 28 ? `${t.slice(0, 27)}…` : t
}
const CLIP = 300

async function fetchClip(state: State, signal: AbortSignal): Promise<Record<string, string | number>> {
  const { idx } = current(state)
  const row = STORIES[idx]
  const url = row[6]
  const sec = row[7]
  const len = row[8]
  const size = row[9]
  if (url.length === 0 || len <= 0 || size <= 0) return { error: 'No audio for this story.', href: '' }
  const href = `${url}#t=${Math.max(0, sec - LEAD)}`
  const estimated = row[5].includes('~')
  const start = Math.max(0, sec - (estimated ? 330 : LEAD + 10))
  const cue = Math.max(0, sec - LEAD - start)
  const bps = size / len
  const from = Math.floor(start * bps)
  const to = Math.min(size - 1, Math.floor((start + (estimated ? 660 : CLIP)) * bps))
  const res = await fetch(url, { headers: { Range: `bytes=${from}-${to}` }, signal, redirect: 'follow' })
  if (!res.ok) return { error: `Audio server said ${res.status}.`, href }
  const buf = new Uint8Array(await res.arrayBuffer())
  return { b64: toBase64(buf), start, cue, href }
}

const PROGRAM = `root = Card([TopBar(s.heading, s.source, s.lang, s.isRead, Action([@Run(setEn), @Run(s)]), Action([@Run(setHi), @Run(s)]), Action([@Run(prev), @Run(s)]), Action([@Run(home), @Run(s)]), Action([@Run(next), @Run(s)]), Action([@Run(toggleRead), @Run(s)]), s.readCount), Story(s.text), s.hasAudio ? AudioClip(s.audio, s.href, clip.data, clip.status, Action([@Run(clip)]), Action([@Run(playOn)]), Action([@Run(playOff)])) : null])
s = Query("story", {}, {heading: "Mulla Nasruddin", source: "", text: "", position: "", offset: 0, lang: "en", enVariant: "default", hiVariant: "outline", isRead: false, readLabel: "Mark read", readVariant: "outline", readCount: "", hasAudio: false, audio: "", href: ""}, 600)
clip = Mutation("clip", {})
playOn = Mutation("setPlaying", {on: true})
playOff = Mutation("setPlaying", {on: false})
toggleRead = Mutation("toggleRead", {})
setEn = Mutation("setLang", {lang: "en"})
setHi = Mutation("setLang", {lang: "hi"})
prev = Mutation("move", {by: -1})
next = Mutation("move", {by: 1})
home = Mutation("home", {})
`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: 'Mulla Nasruddin',
    program: PROGRAM,
    catalog: 'mulla-daily@1',
    window: { layer: 'normal', width: 420, height: 520, resizable: true, chip: 'chip' },
    initialState: { day: today(), offset: 0, lang: 'en', read: [], chip: IDLE } satisfies State as State,
    actions: [
      { name: 'story', kind: 'query', handler: (_args, w) => view(w.state) },
      {
        name: 'move',
        kind: 'mutation',
        args: z.object({ by: z.number().int().default(1) }),
        handler: ({ by }, w) =>
          w.update((st) => {
            const day = today()
            const base = st.day === day ? st.offset : 0
            return { ...st, day, offset: base + (by ?? 1), lang: st.lang === 'hi' ? 'hi' : 'en', read: readList(st), chip: IDLE }
          }),
      },
      {
        name: 'home',
        kind: 'mutation',
        handler: (_args, w) => w.update((st) => ({ ...st, day: today(), offset: 0, lang: st.lang === 'hi' ? 'hi' : 'en', read: readList(st), chip: IDLE })),
      },
      {
        name: 'clip',
        kind: 'mutation',
        timeoutMs: 45000,
        handler: (_args, w) => fetchClip(w.state, w.signal),
      },
      {
        name: 'setPlaying',
        kind: 'mutation',
        args: z.object({ on: z.boolean().default(false) }),
        handler: ({ on }, w) =>
          w.update((st) => {
            const { idx } = current(st)
            const label = short(STORIES[idx][1])
            return { ...st, chip: on === true ? `▶ ${label}` : `⏸ ${label}` }
          }),
      },
      {
        name: 'toggleRead',
        kind: 'mutation',
        handler: (_args, w) =>
          w.update((st) => {
            const { idx } = current(st)
            const read = readList(st)
            const next = read.includes(idx) ? read.filter((i) => i !== idx) : [...read, idx]
            return { ...st, read: next }
          }),
      },
      {
        name: 'setLang',
        kind: 'mutation',
        args: z.object({ lang: z.enum(['en', 'hi']).default('en') }),
        handler: ({ lang }, w) => w.update((st) => ({ ...st, day: today(), offset: 0, lang: lang ?? 'en', read: readList(st), chip: IDLE })),
      },
    ],
  })
}
