/**
 * The widget `canvas` (`canvas.widget`), a widget made the way an agent makes one. Its 2D mode is a Quickdraw board.
 * Quickdraw keeps its document as a flat map of plain JSON records ({ id, typeName, type, x, y, rot, z, props }), so
 * this host half builds the records of each agent call itself, with zod only. A call is then complete here, also while
 * the window is hidden, covered, or on another Space (`canvas.any_window`). The page only shows the records, and it
 * sends the edits of the operator back with the page-only mutation `sync`.
 * Quickdraw 0.3.0 has no arrow binding. The host keeps `from` and `to` in the props of an arrow, and it routes the
 * arrow again when a bound shape moves, by an agent (`update`) or by the operator (`sync`).
 */
import type { WidgetContext } from 'deepwidgets:widget'
import { z } from 'zod'

const SLUG = 'canvas'

type Props = Record<string, unknown>
interface Rec { id: string, typeName: 'shape' | 'asset', type?: string, x?: number, y?: number, rot?: number, z?: number, props?: Props, src?: string, w?: number, h?: number, [k: string]: unknown }
interface Board {
  records: Record<string, Rec>
  nextId: number
  /** Bumps on each agent write. */
  agentRev: number
  /** The count of the writes that the page sent for the operator. */
  userWrites: number
}
interface State {
  mode: '2d'
  board: Board
}

const initialState: State = { mode: '2d', board: { records: {}, nextId: 1, agentRev: 0, userWrites: 0 } }

// The palette of @quickdrawjs/core 0.3.0 (src/palette.js, light theme): a record names a color id, not a hex value.
const PALETTE: Record<string, [string, string]> = {
  'black': ['#1d1d1d', '#e8e8e8'], 'grey': ['#9fa8b2', '#eceef0'], 'light-violet': ['#e085f4', '#f9ebfc'],
  'violet': ['#ae3ec9', '#f0dcf5'], 'blue': ['#4263eb', '#dfe5fb'], 'light-blue': ['#4dabf7', '#e0f0fe'],
  'yellow': ['#f1ac4b', '#fcefdc'], 'orange': ['#e16919', '#fae5d5'], 'green': ['#099268', '#d3ebe3'],
  'light-green': ['#4cb05e', '#dff0e2'], 'light-red': ['#f87777', '#fde4e4'], 'red': ['#e03131', '#f9dcdc'],
}
const SIZES: Record<string, number> = { s: 2.5, m: 4, l: 6.5, xl: 10 }
const FONT_SIZES: Record<string, number> = { s: 20, m: 26, l: 36, xl: 48 }
const NOTE_W = 200
const GEOS = ['rectangle', 'ellipse', 'diamond', 'triangle', 'hexagon', 'star', 'cloud'] as const
const TYPES = [...GEOS, 'text', 'note', 'arrow', 'line', 'freedraw'] as const

const rgb = (hex: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim())
  if (m === null) return null
  const h = m[1]!.length === 3 ? m[1]!.split('').map((c) => c + c).join('') : m[1]!
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
const hsl = ([r, g, b]: [number, number, number]): [number, number, number] => {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  return [h * 60, s, l]
}
/** A color id, or the id nearest in hue to a hex value. A pale value (`which` 1, or lightness above 0.7) takes a light- id when one exists. */
function colorId(value: string, which: 0 | 1): string {
  if (value in PALETTE) return value
  const c = rgb(value)
  if (c === null) throw new Error(`color ${value}: give a hex value or one of ${Object.keys(PALETTE).join(', ')}`)
  const [h, s, l] = hsl(c)
  if (s < 0.15) return l < 0.45 ? 'black' : 'grey'
  const hueDist = (a: number): number => Math.min(Math.abs(a - h), 360 - Math.abs(a - h))
  const ranked = Object.entries(PALETTE).filter(([id]) => id !== 'black' && id !== 'grey')
    .map(([id, pair]) => ({ id, d: hueDist(hsl(rgb(pair[0])!)[0]) })).sort((a, b) => a.d - b.d)
  const near = ranked.filter((x) => x.d <= ranked[0]!.d + 15).map((x) => x.id)
  const pale = which === 1 || l > 0.7
  return near.find((id) => id.startsWith('light-') === pale) ?? near[0]!
}
const nearestKey = (table: Record<string, number>, value: number): string =>
  Object.entries(table).reduce((a, b) => (Math.abs(b[1] - value) < Math.abs(a[1] - value) ? b : a))[0]

/** Simple input: the same shape as the input of the Excalidraw board, so the two ports compare. */
const Input = z.looseObject({
  type: z.enum(TYPES),
  id: z.string().min(1).optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  angle: z.number().optional(),
  text: z.string().optional(),
  label: z.union([z.string(), z.looseObject({ text: z.string() })]).optional(),
  color: z.string().optional(),
  fill: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  points: z.array(z.tuple([z.number(), z.number()])).optional(),
  fontSize: z.number().positive().optional(),
  strokeWidth: z.number().positive().optional(),
  strokeStyle: z.enum(['solid', 'dashed', 'dotted', 'draw']).optional(),
})
type InputT = z.infer<typeof Input>

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const labelText = (l: InputT['label']): string | undefined => (l === undefined ? undefined : typeof l === 'string' ? l : l.text)

/** The page box of a record, for arrow routing. Text has no stored size, so its box is an estimate. */
function box(r: Rec): { x: number, y: number, w: number, h: number } {
  const p = r.props ?? {}
  const x = num(r.x)
  const y = num(r.y)
  switch (r.type) {
    case 'geo': case 'image': return { x, y, w: num(p.w, 1), h: num(p.h, 1) }
    case 'note': return { x, y, w: NOTE_W * num(p.scale, 1), h: NOTE_W * num(p.scale, 1) }
    case 'text': {
      const fs = (FONT_SIZES[String(p.size)] ?? 26) * num(p.scale, 1)
      const lines = String(p.text ?? '').split('\n')
      return { x, y, w: Math.max(8, ...lines.map((l) => l.length * fs * 0.55)), h: lines.length * fs * 1.32 }
    }
    case 'arrow': case 'line': return { x: x + Math.min(0, num(p.dx)), y: y + Math.min(0, num(p.dy)), w: Math.abs(num(p.dx)), h: Math.abs(num(p.dy)) }
    case 'draw': case 'highlight': {
      const pts = Array.isArray(p.pts) ? (p.pts as number[]) : []
      const xs = pts.filter((_v, i) => i % 3 === 0)
      const ys = pts.filter((_v, i) => i % 3 === 1)
      return { x: x + Math.min(0, ...xs), y: y + Math.min(0, ...ys), w: Math.max(0, ...xs) - Math.min(0, ...xs), h: Math.max(0, ...ys) - Math.min(0, ...ys) }
    }
    default: return { x, y, w: 1, h: 1 }
  }
}

/** Put an arrow between the boxes of `a` and `b`, clipped to their edges with a gap of 8. Gives x, y, dx, dy. */
function route(a: Rec, b: Rec): { x: number, y: number, dx: number, dy: number } {
  const A = box(a)
  const B = box(b)
  const [ax, ay] = [A.x + A.w / 2, A.y + A.h / 2]
  const [bx, by] = [B.x + B.w / 2, B.y + B.h / 2]
  const dx = bx - ax
  const dy = by - ay
  const len = Math.hypot(dx, dy) || 1
  const edge = (bb: typeof A, cx: number, cy: number, sign: number): [number, number] => {
    const t = Math.min(bb.w / 2 / (Math.abs(dx) || 1e-9), bb.h / 2 / (Math.abs(dy) || 1e-9))
    return [cx + sign * (dx * t + dx / len * 8), cy + sign * (dy * t + dy / len * 8)]
  }
  const [sx, sy] = edge(A, ax, ay, 1)
  const [ex, ey] = edge(B, bx, by, -1)
  return { x: sx, y: sy, dx: ex - sx || 0.01, dy: ey - sy || 0.01 }
}

const maxZ = (records: Record<string, Rec>): number => Object.values(records).reduce((m, r) => Math.max(m, num(r.z)), 0)
const labelId = (arrow: string): string => `${arrow}.label`

/** Route each arrow that is bound to one of `moved` again, and move its label. Changes `records` in place. */
function reroute(records: Record<string, Rec>, moved: Set<string>): string[] {
  const done: string[] = []
  for (const r of Object.values(records)) {
    if (r.type !== 'arrow' && r.type !== 'line') continue
    const p = r.props ?? {}
    const from = typeof p.from === 'string' ? records[p.from] : undefined
    const to = typeof p.to === 'string' ? records[p.to] : undefined
    if (from === undefined || to === undefined) continue
    if (!moved.has(from.id) && !moved.has(to.id) && !moved.has(r.id)) continue
    const g = route(from, to)
    records[r.id] = { ...r, x: g.x, y: g.y, props: { ...p, dx: g.dx, dy: g.dy, bend: 0 } }
    const l = records[labelId(r.id)]
    if (l !== undefined) {
      const b = box(l)
      records[l.id] = { ...l, x: g.x + g.dx / 2 - b.w / 2, y: g.y + g.dy / 2 - b.h / 2 }
    }
    done.push(r.id)
  }
  return done
}

/** Build the Quickdraw records of one simple input. An arrow with a label gives two records: the arrow and a text. */
function build(input: InputT, id: string, z0: number, records: Record<string, Rec>): Rec[] {
  const shape = (type: string, x: number, y: number, props: Props): Rec => ({ id, typeName: 'shape', type, x, y, rot: num(input.angle), z: z0, props })
  const size = input.strokeWidth === undefined ? 'm' : nearestKey(SIZES, input.strokeWidth)
  const stroke = input.color === undefined ? undefined : colorId(input.color, 0)
  const label = labelText(input.label)
  const need = (what: string): never => { throw new Error(`element ${id}: give ${what}`) }
  if ((GEOS as readonly string[]).includes(input.type)) {
    const color = stroke ?? (input.fill === undefined ? 'black' : colorId(input.fill, 1))
    return [shape('geo', input.x ?? need('x and y'), input.y ?? need('x and y'), {
      geo: input.type, w: input.width ?? 160, h: input.height ?? 80, color, size,
      dash: input.strokeStyle ?? 'draw', fill: input.fill === undefined ? 'none' : 'solid', font: 'draw',
      ...(label === undefined ? {} : { label }),
    })]
  }
  if (input.type === 'text') {
    const fs = input.fontSize ?? 26
    const key = nearestKey(FONT_SIZES, fs)
    return [shape('text', input.x ?? need('x and y'), input.y ?? need('x and y'), {
      text: input.text ?? need('text'), color: stroke ?? 'black', size: key, font: 'draw', autosize: true, scale: fs / FONT_SIZES[key]!,
    })]
  }
  if (input.type === 'note') {
    return [shape('note', input.x ?? need('x and y'), input.y ?? need('x and y'), { text: input.text ?? label ?? '', color: stroke ?? 'yellow', size: 'm', font: 'draw', scale: 1 })]
  }
  if (input.type === 'freedraw') {
    const pts = input.points ?? need('points: [[x, y], ...]')
    if (pts.length < 2) need('at least two points')
    const [x0, y0] = pts[0]!
    return [shape('draw', input.x ?? x0, input.y ?? y0, {
      pts: pts.flatMap(([px, py]) => [px - x0, py - y0, 0.5]), color: stroke ?? 'black', size, dash: input.strokeStyle ?? 'draw', done: true,
    })]
  }
  // arrow or line
  const from = input.from === undefined ? undefined : records[input.from] ?? need(`from: an existing id (${input.from} is unknown)`)
  const to = input.to === undefined ? undefined : records[input.to] ?? need(`to: an existing id (${input.to} is unknown)`)
  let g: { x: number, y: number, dx: number, dy: number }
  if (from !== undefined && to !== undefined && input.points === undefined) g = route(from, to)
  else {
    const last = input.points?.at(-1) ?? need('from and to, or x, y, and points: [[0, 0], [dx, dy]]')
    const first = input.points?.[0] ?? [0, 0]
    g = { x: (input.x ?? need('x and y')) + first[0], y: (input.y ?? need('x and y')) + first[1], dx: last[0] - first[0], dy: last[1] - first[1] }
  }
  const arrow = shape(input.type, g.x, g.y, {
    dx: g.dx, dy: g.dy, bend: 0, color: stroke ?? 'black', size, dash: input.strokeStyle === 'draw' || input.strokeStyle === undefined ? 'solid' : input.strokeStyle,
    ...(from === undefined ? {} : { from: from.id }), ...(to === undefined ? {} : { to: to.id }),
  })
  if (label === undefined) return [arrow]
  const fs = FONT_SIZES.s!
  const w = label.length * fs * 0.55
  const text: Rec = { id: labelId(id), typeName: 'shape', type: 'text', x: g.x + g.dx / 2 - w / 2, y: g.y + g.dy / 2 - fs * 0.66, rot: 0, z: z0 + 1, props: { text: label, color: stroke ?? 'black', size: 's', font: 'draw', autosize: true, scale: 1, labelOf: id } }
  return [arrow, text]
}

/** Build the records of a list of inputs, in order, so an arrow can bind to a shape of the same call. */
function buildAll(s: Board, inputs: InputT[], base: Record<string, Rec>): { records: Record<string, Rec>, ids: string[], nextId: number } {
  const records = { ...base }
  let nextId = s.nextId
  let z = maxZ(records)
  const ids: string[] = []
  for (const input of inputs) {
    let id = input.id
    if (id === undefined) { do id = `el${String(nextId++)}`; while (id in records) }
    if (id in records) throw new Error(`the id ${id} exists`)
    for (const r of build(input, id, ++z, records)) { records[r.id] = r; z = Math.max(z, num(r.z)) }
    ids.push(id)
  }
  return { records, ids, nextId }
}

const EDITABLE = ['x', 'y', 'width', 'height', 'angle', 'color', 'fill', 'text', 'label', 'fontSize', 'strokeStyle', 'strokeWidth', 'from', 'to'] as const
const Change = z.object({
  id: z.string(), x: z.number().optional(), y: z.number().optional(), width: z.number().positive().optional(), height: z.number().positive().optional(),
  angle: z.number().optional(), color: z.string().optional(), fill: z.string().optional(), text: z.string().optional(), label: z.string().optional(),
  fontSize: z.number().positive().optional(), strokeStyle: z.enum(['solid', 'dashed', 'dotted', 'draw']).optional(), strokeWidth: z.number().positive().optional(),
  from: z.string().optional(), to: z.string().optional(),
}).strict()

function applyChange(records: Record<string, Rec>, c: z.infer<typeof Change>): void {
  const r = records[c.id]
  if (r === undefined) throw new Error(`unknown id ${c.id}`)
  const p: Props = { ...r.props }
  const next: Rec = { ...r }
  if (c.x !== undefined) next.x = c.x
  if (c.y !== undefined) next.y = c.y
  if (c.angle !== undefined) next.rot = c.angle
  if (c.width !== undefined || c.height !== undefined) {
    if (r.type !== 'geo' && r.type !== 'image') throw new Error(`update ${c.id}: width and height apply to a shape or an image`)
    if (c.width !== undefined) p.w = c.width
    if (c.height !== undefined) p.h = c.height
  }
  if (c.color !== undefined) p.color = colorId(c.color, 0)
  if (c.fill !== undefined) { p.fill = 'solid'; if (c.color === undefined) p.color = colorId(c.fill, 1) }
  if (c.strokeStyle !== undefined) p.dash = c.strokeStyle
  if (c.strokeWidth !== undefined) p.size = nearestKey(SIZES, c.strokeWidth)
  if (c.text !== undefined) {
    if (r.type !== 'text' && r.type !== 'note') throw new Error(`update ${c.id}: text applies to a text or a note; give label for a shape`)
    p.text = c.text
  }
  if (c.fontSize !== undefined) { const key = nearestKey(FONT_SIZES, c.fontSize); p.size = key; p.scale = c.fontSize / FONT_SIZES[key]! }
  if (c.label !== undefined) {
    if (r.type === 'geo') p.label = c.label
    else if (r.type === 'arrow' || r.type === 'line') {
      const l = records[labelId(c.id)]
      if (l === undefined) throw new Error(`update ${c.id}: this arrow has no label; remove it and add it again with label`)
      records[l.id] = { ...l, props: { ...l.props, text: c.label } }
    } else throw new Error(`update ${c.id}: label applies to a shape or an arrow; give text for a text`)
  }
  for (const end of ['from', 'to'] as const) {
    const v = c[end]
    if (v === undefined) continue
    if (r.type !== 'arrow' && r.type !== 'line') throw new Error(`update ${c.id}: ${end} applies to an arrow`)
    if (records[v] === undefined) throw new Error(`update ${c.id}: ${end} ${v} is unknown`)
    p[end] = v
  }
  next.props = p
  records[c.id] = next
}

const stable = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x !== null && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Props).sort(([a], [b]) => a.localeCompare(b))) : x))
const geomOf = (r: Rec | undefined): string => (r === undefined ? '' : stable([r.x, r.y, r.rot, r.props?.w, r.props?.h, r.props?.dx, r.props?.dy, r.props?.text, r.props?.scale, r.props?.pts]))

const r0 = (n: unknown): string => String(Math.round(num(n)))
function line(r: Rec): string {
  if (r.typeName === 'asset') return `${r.id} asset ${r0(r.w)}x${r0(r.h)} src=${String(r.src ?? '').slice(0, 22)}...`
  const p = r.props ?? {}
  const b = box(r)
  const kind = r.type === 'geo' ? `geo:${String(p.geo)}` : String(r.type)
  const text = typeof p.label === 'string' ? ` "${p.label}"` : typeof p.text === 'string' ? ` "${p.text}"` : ''
  const ends = typeof p.from === 'string' || typeof p.to === 'string' ? ` ${String(p.from ?? '-')}->${String(p.to ?? '-')}` : ''
  const of = typeof p.labelOf === 'string' ? ` labelOf=${p.labelOf}` : ''
  return `${r.id} ${kind} at=${r0(b.x)},${r0(b.y)} size=${r0(b.w)}x${r0(b.h)}${text}${ends}${of} color=${String(p.color ?? '-')}`
}
const shapes = (s: Board): Rec[] => Object.values(s.records).filter((r) => r.typeName === 'shape').sort((a, b) => num(a.z) - num(b.z))

const GUIDE = `Canvas, the 2D mode: a Quickdraw whiteboard. Coordinates in page px, origin top left, y down.
Each call is complete in the widget: it builds the Quickdraw records here, so it works while the window is hidden.
add {elements:[...]} takes simple input:
  {type:"rectangle"|"ellipse"|"diamond"|"triangle"|"hexagon"|"star"|"cloud", x, y, width?=160, height?=80, label?:"text", color?, fill?, id?}
  {type:"text", x, y, text, fontSize?}   {type:"note", x, y, text, color?}
  {type:"arrow"|"line", from?:"<id>", to?:"<id>", label?, x?, y?, points?:[[0,0],[dx,dy]]}
  {type:"freedraw", points:[[x,y],...]}
  color and fill: a hex value (mapped to the nearest of 12 colors) or a color id: ${Object.keys(PALETTE).join(', ')}.
  One shape has one color: fill makes the body the pastel of that color. strokeStyle: solid|dashed|dotted|draw. strokeWidth: px.
  An arrow with from and to stays bound: when the agent or the user moves a bound shape, the widget routes the arrow again.
set {elements:[...]} replaces the board with the same input, or with full Quickdraw records (they have typeName).
update {changes:[{id, x?, y?, width?, height?, angle?, color?, fill?, text?, label?, fontSize?, strokeStyle?, strokeWidth?, from?, to?}]}.
remove {ids:[...]} (an arrow takes its label), clear {}.
mode {mode:"2d"} picks the mode. The 3D mode comes in a later version of the canvas.
Queries: tree (one line per record), get (full records; assets:true adds the image data).`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

const PROGRAM = `root = Card([Board(s)])
s = Query("get", {assets: true}, {count: 0, records: [], agentRev: 0, userWrites: 0})
`

const RecSchema = z.looseObject({ id: z.string().min(1), typeName: z.enum(['shape', 'asset']) })

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: 'Canvas',
    catalog: 'canvas@1',
    window: { layer: 'normal', width: 960, height: 640, resizable: true },
    program: PROGRAM,
    initialState,
    actions: [
      {
        name: 'add', kind: 'mutation', args: z.object({ elements: z.array(Input).min(1) }),
        handler: async ({ elements }, w) => {
          const { records, ids, nextId } = buildAll(w.state.board, elements, w.state.board.records)
          const s = await w.update((st) => ({ ...st, board: { ...st.board, records, nextId, agentRev: st.board.agentRev + 1 } }))
          return { added: ids, records: ids.flatMap((id) => [records[id]!, ...(records[labelId(id)] === undefined ? [] : [records[labelId(id)]!])]), rev: s.board.agentRev }
        },
      },
      {
        name: 'set', kind: 'mutation', args: z.object({ elements: z.array(z.looseObject({ type: z.string().optional(), id: z.string().optional(), typeName: z.string().optional() })) }),
        handler: async ({ elements }, w) => {
          const full = elements.filter((e) => e.typeName !== undefined).map((e) => RecSchema.parse(e) as Rec)
          const base = Object.fromEntries(full.map((r) => [r.id, r]))
          const simple = elements.filter((e) => e.typeName === undefined).map((e) => Input.parse(e))
          const { records, nextId } = buildAll({ ...w.state.board, nextId: 1 }, simple, base)
          const s = await w.update((st) => ({ ...st, board: { ...st.board, records, nextId, agentRev: st.board.agentRev + 1 } }))
          return { count: Object.keys(records).length, rev: s.board.agentRev }
        },
      },
      {
        name: 'update', kind: 'mutation', args: z.object({ changes: z.array(Change).min(1) }),
        handler: async ({ changes }, w) => {
          const records = { ...w.state.board.records }
          const moved = new Set<string>()
          for (const c of changes) {
            const before = geomOf(records[c.id])
            applyChange(records, c)
            if (geomOf(records[c.id]) !== before || c.from !== undefined || c.to !== undefined) moved.add(c.id)
          }
          const rerouted = reroute(records, moved)
          const s = await w.update((st) => ({ ...st, board: { ...st.board, records, agentRev: st.board.agentRev + 1 } }))
          return { updated: changes.map((c) => c.id), rerouted, records: [...new Set([...changes.map((c) => c.id), ...rerouted])].map((id) => records[id]), rev: s.board.agentRev }
        },
      },
      {
        name: 'remove', kind: 'mutation', args: z.object({ ids: z.array(z.string()).min(1) }),
        handler: async ({ ids }, w) => {
          const records = { ...w.state.board.records }
          const gone = ids.filter((id) => id in records)
          for (const id of gone) { delete records[id]; delete records[labelId(id)] }
          const unbound: string[] = []
          for (const r of Object.values(records)) {
            const p = r.props ?? {}
            if ((typeof p.from === 'string' && !(p.from in records)) || (typeof p.to === 'string' && !(p.to in records))) {
              const { from: _f, to: _t, ...rest } = p
              records[r.id] = { ...r, props: rest }
              unbound.push(r.id)
            }
          }
          const s = await w.update((st) => ({ ...st, board: { ...st.board, records, agentRev: st.board.agentRev + 1 } }))
          return { removed: gone, unknown: ids.filter((id) => !gone.includes(id)), unbound, rev: s.board.agentRev }
        },
      },
      {
        name: 'clear', kind: 'mutation',
        handler: async (_args, w) => {
          const s = await w.update((st) => ({ ...st, board: { ...st.board, records: {}, agentRev: st.board.agentRev + 1 } }))
          return { rev: s.board.agentRev }
        },
      },
      {
        // Called by the page only: the records that the user changed, and the ids that the user removed.
        name: 'sync', kind: 'mutation',
        args: z.object({ put: z.array(RecSchema), removed: z.array(z.string()) }),
        handler: async ({ put, removed }, w) => {
          const records = { ...w.state.board.records }
          const moved = new Set<string>()
          for (const raw of put) {
            const r = raw as Rec
            const before = records[r.id]
            const changed = geomOf(before) !== geomOf(r)
            let next = r
            // The user moved or bent a bound arrow: it is no longer bound.
            if (changed && before !== undefined && (r.type === 'arrow' || r.type === 'line') && (r.props?.from !== undefined || r.props?.to !== undefined)) {
              const { from: _f, to: _t, ...rest } = r.props ?? {}
              next = { ...r, props: rest }
            }
            records[r.id] = next
            if (changed && r.type !== 'arrow' && r.type !== 'line') moved.add(r.id)
          }
          for (const id of removed) delete records[id]
          const rerouted = reroute(records, moved)
          const s = await w.update((st) => ({ ...st, board: { ...st.board, records, userWrites: st.board.userWrites + 1 } }))
          return { count: Object.keys(s.board.records).length, rerouted }
        },
      },
      {
        name: 'get', kind: 'query', args: z.object({ assets: z.boolean().optional() }),
        handler: ({ assets }, w) => {
          const s = w.state.board
          const records = Object.values(s.records).map((r) => (r.typeName === 'asset' && assets !== true ? { ...r, src: `${String(r.src ?? '').slice(0, 40)}... (${String(String(r.src ?? '').length)} chars)` } : r))
          return { count: records.length, records, agentRev: s.agentRev, userWrites: s.userWrites }
        },
      },
      {
        name: 'tree', kind: 'query',
        handler: (_args, w) => {
          const s = w.state.board
          const assets = Object.values(s.records).filter((r) => r.typeName === 'asset')
          return { count: Object.keys(s.records).length, lines: [...shapes(s).map(line), ...assets.map(line)] }
        },
      },
      {
        name: 'mode', kind: 'mutation', args: z.object({ mode: z.enum(['2d']) }),
        handler: async ({ mode }, w) => {
          const s = await w.update((st) => ({ ...st, mode }))
          return { mode: s.mode }
        },
      },
      { name: 'guide', kind: 'query', handler: () => ({ guide: GUIDE, editable: EDITABLE }) },
    ],
  })
}
