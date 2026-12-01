/**
 * Canvas widget (spike): a 3D scene of parts and a 2D board of items. The agent drives it with widget_call.
 * The host half keeps the state, runs the actions, and answers tree, get, guide, and 2D measure.
 * The 3D measure runs in the page (three.js + three-mesh-bvh), which stores its report with the mutation `report`.
 */
import type { WidgetContext } from 'deepwidgets:widget'
import { z } from 'zod'

const SLUG = 'canvas'

const vec3 = z.tuple([z.number(), z.number(), z.number()])
const vec2 = z.tuple([z.number(), z.number()])
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const axis = z.enum(['x', 'y', 'z'])
const look = { color: color.optional(), opacity: z.number().min(0).max(1).optional() }

const partId = z.string().min(1).regex(/^[^.\s]+$/)
const BoxP = z.object({ id: partId, shape: z.literal('box'), size: vec3, pos: vec3, rot: vec3.optional(), ...look })
const CylP = z.object({ id: partId, shape: z.literal('cylinder'), r: z.number().positive(), h: z.number().positive(), rTop: z.number().min(0).optional(), axis: axis.optional(), pos: vec3, rot: vec3.optional(), ...look })
const ConeP = z.object({ id: partId, shape: z.literal('cone'), r: z.number().positive(), h: z.number().positive(), axis: axis.optional(), pos: vec3, rot: vec3.optional(), ...look })
const CapP = z.object({ id: partId, shape: z.literal('capsule'), r: z.number().positive(), h: z.number().min(0), axis: axis.optional(), pos: vec3, rot: vec3.optional(), ...look })
const SphP = z.object({ id: partId, shape: z.literal('sphere'), r: z.number().positive(), pos: vec3, ...look })
const TorP = z.object({ id: partId, shape: z.literal('torus'), r: z.number().positive(), tube: z.number().positive(), axis: axis.optional(), pos: vec3, rot: vec3.optional(), ...look })
const RodP = z.object({ id: partId, shape: z.literal('rod'), from: vec3, to: vec3, r: z.number().positive(), ...look })
const noId = { id: true } as const
const Solid = z.discriminatedUnion('shape', [BoxP.omit(noId), CylP.omit(noId), ConeP.omit(noId), CapP.omit(noId), SphP.omit(noId), TorP.omit(noId), RodP.omit(noId)])
const ArrayPart = z.object({
  id: partId,
  shape: z.literal('array'),
  of: Solid,
  count: z.number().int().min(1).max(200),
  step: vec3.optional(),
  radial: z.object({ axis, center: vec3 }).optional(),
})
const Part = z.discriminatedUnion('shape', [BoxP, CylP, ConeP, CapP, SphP, TorP, RodP, ArrayPart])
type SolidT = z.infer<typeof Solid>
type PartT = z.infer<typeof Part>

const stroke = { stroke: color.optional(), fill: z.string().optional(), strokeWidth: z.number().min(0).optional() }
const Item = z.discriminatedUnion('kind', [
  z.object({ id: z.string().min(1), kind: z.literal('rect'), x: z.number(), y: z.number(), w: z.number(), h: z.number(), radius: z.number().min(0).optional(), ...stroke }),
  z.object({ id: z.string().min(1), kind: z.literal('ellipse'), cx: z.number(), cy: z.number(), rx: z.number(), ry: z.number(), ...stroke }),
  z.object({ id: z.string().min(1), kind: z.literal('line'), from: vec2, to: vec2, ...stroke }),
  z.object({ id: z.string().min(1), kind: z.literal('arrow'), from: vec2, to: vec2, ...stroke }),
  z.object({ id: z.string().min(1), kind: z.literal('path'), points: z.array(vec2).min(2), closed: z.boolean().optional(), smooth: z.boolean().optional(), ...stroke }),
  z.object({ id: z.string().min(1), kind: z.literal('text'), x: z.number(), y: z.number(), text: z.string(), size: z.number().positive().optional(), ...stroke }),
])
type ItemT = z.infer<typeof Item>

interface View {
  layout: 'single' | 'quad', labels: boolean, focus: string[], azimuth: number, elevation: number
  /** The camera that the user left (written by the page), or that an agent set. */
  target?: [number, number, number], distance?: number, ortho?: { target: [number, number, number], zoom: number }
  /** The 2D viewport: the top left corner in board units and the zoom (1 = the whole board). */
  board?: { x: number, y: number, zoom: number }
}
interface Report { key: string, at: number, report: unknown }
interface Gl { renderer: string, version: string, frames: number, at: number, width: number, height: number }
interface State {
  mode: '2d' | '3d'
  three: { units: 'm' | 'cm' | 'mm', parts: PartT[] }
  two: { width: number, height: number, items: ItemT[] }
  view: View
  selected: string[]
  /** Written by the page: the 3D measure report for the scene key, and the WebGL facts of the window. */
  page: { report: Report | null, gl: Gl | null }
}

const initialState: State = {
  mode: '3d',
  three: { units: 'm', parts: [] },
  two: { width: 800, height: 600, items: [] },
  view: { layout: 'single', labels: false, focus: [], azimuth: 35, elevation: 25 },
  selected: [],
  page: { report: null, gl: null },
}

/** One solid placed in the scene, after the arrays are expanded. */
type Placed = SolidT & { id: string }

function rotateAround(p: [number, number, number], c: [number, number, number], ax: 'x' | 'y' | 'z', deg: number): [number, number, number] {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
  const [x, y, z] = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]
  if (ax === 'y') return [c[0] + x * cos + z * sin, c[1] + y, c[2] - x * sin + z * cos]
  if (ax === 'x') return [c[0] + x, c[1] + y * cos - z * sin, c[2] + y * sin + z * cos]
  return [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos, c[2] + z]
}

function expand(parts: PartT[]): Placed[] {
  const out: Placed[] = []
  for (const part of parts) {
    if (part.shape !== 'array') { out.push(part); continue }
    for (let k = 0; k < part.count; k++) {
      const id = `${part.id}.${String(k)}`
      const of = part.of
      if (part.radial !== undefined) {
        const { axis: ax, center } = part.radial
        const deg = (360 / part.count) * k
        const turn = (p: [number, number, number]) => rotateAround(p, center, ax, deg)
        if (of.shape === 'rod') { out.push({ ...of, id, from: turn(of.from), to: turn(of.to) }); continue }
        const rot0 = 'rot' in of && of.rot !== undefined ? of.rot : [0, 0, 0] as [number, number, number]
        const i = ax === 'x' ? 0 : ax === 'y' ? 1 : 2
        const rot = [...rot0] as [number, number, number]
        rot[i] += deg
        out.push(of.shape === 'sphere' ? { ...of, id, pos: turn(of.pos) } : { ...of, id, pos: turn(of.pos), rot })
      } else {
        const s = part.step ?? [0, 0, 0]
        const move = (p: [number, number, number]): [number, number, number] => [p[0] + s[0] * k, p[1] + s[1] * k, p[2] + s[2] * k]
        if (of.shape === 'rod') out.push({ ...of, id, from: move(of.from), to: move(of.to) })
        else out.push({ ...of, id, pos: move(of.pos) })
      }
    }
  }
  return out
}

function keyOf(value: unknown): string {
  const text = JSON.stringify(value)
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return h.toString(16)
}

function checkIds(parts: PartT[]): void {
  const seen = new Set<string>()
  for (const p of expand(parts)) {
    if (seen.has(p.id)) throw new Error(`the id ${p.id} is used two times`)
    seen.add(p.id)
  }
}

function fmt(n: number): string { return String(Math.round(n * 10000) / 10000) }
function v(a: readonly number[]): string { return `[${a.map(fmt).join(',')}]` }

function partLine(p: PartT): string {
  switch (p.shape) {
    case 'box': return `${p.id} box size=${v(p.size)} pos=${v(p.pos)}${p.rot ? ` rot=${v(p.rot)}` : ''}`
    case 'cylinder': return `${p.id} cylinder r=${fmt(p.r)}${p.rTop === undefined ? '' : ` rTop=${fmt(p.rTop)}`} h=${fmt(p.h)} axis=${p.axis ?? 'y'} pos=${v(p.pos)}`
    case 'cone': return `${p.id} cone r=${fmt(p.r)} h=${fmt(p.h)} axis=${p.axis ?? 'y'} pos=${v(p.pos)}`
    case 'capsule': return `${p.id} capsule r=${fmt(p.r)} h=${fmt(p.h)} axis=${p.axis ?? 'y'} pos=${v(p.pos)}`
    case 'sphere': return `${p.id} sphere r=${fmt(p.r)} pos=${v(p.pos)}`
    case 'torus': return `${p.id} torus r=${fmt(p.r)} tube=${fmt(p.tube)} axis=${p.axis ?? 'y'} pos=${v(p.pos)}`
    case 'rod': return `${p.id} rod r=${fmt(p.r)} from=${v(p.from)} to=${v(p.to)}`
    case 'array': return `${p.id} array of ${p.of.shape} x${String(p.count)} ${p.step ? `step=${v(p.step)}` : `radial axis=${p.radial?.axis ?? 'y'}`} -> ${Array.from({ length: p.count }, (_, k) => `${p.id}.${String(k)}`).join(',')}`
  }
}

function itemBox(it: ItemT): { min: [number, number], max: [number, number], approx?: boolean } {
  switch (it.kind) {
    case 'rect': return { min: [Math.min(it.x, it.x + it.w), Math.min(it.y, it.y + it.h)], max: [Math.max(it.x, it.x + it.w), Math.max(it.y, it.y + it.h)] }
    case 'ellipse': return { min: [it.cx - it.rx, it.cy - it.ry], max: [it.cx + it.rx, it.cy + it.ry] }
    case 'line': case 'arrow': return { min: [Math.min(it.from[0], it.to[0]), Math.min(it.from[1], it.to[1])], max: [Math.max(it.from[0], it.to[0]), Math.max(it.from[1], it.to[1])] }
    case 'path': return { min: [Math.min(...it.points.map((p) => p[0])), Math.min(...it.points.map((p) => p[1]))], max: [Math.max(...it.points.map((p) => p[0])), Math.max(...it.points.map((p) => p[1]))] }
    case 'text': { const size = it.size ?? 16; return { min: [it.x, it.y - size], max: [it.x + it.text.length * size * 0.6, it.y + size * 0.25], approx: true } }
  }
}

function itemLine(it: ItemT): string {
  const b = itemBox(it)
  return `${it.id} ${it.kind} box=${v(b.min)}..${v(b.max)}${it.kind === 'text' ? ` "${it.text}"` : ''}`
}

function measure2d(state: State, ids?: string[]) {
  const items = state.two.items.filter((it) => ids === undefined || ids.includes(it.id))
  const boxes = items.map((it) => ({ id: it.id, ...itemBox(it) }))
  const overlaps: { a: string, b: string, area: number }[] = []
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]!, b = boxes[j]!
    const w = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0])
    const h = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1])
    if (w > 0 && h > 0) overlaps.push({ a: a.id, b: b.id, area: Math.round(w * h * 100) / 100 })
  }
  const { width, height } = state.two
  const off = boxes.filter((b) => b.min[0] < 0 || b.min[1] < 0 || b.max[0] > width || b.max[1] > height)
    .map((b) => ({ id: b.id, outside: b.min[0] >= width || b.max[0] <= 0 || b.min[1] >= height || b.max[1] <= 0 ? 'fully' : 'partly' }))
  return { mode: '2d', board: { width, height }, items: boxes, overlaps, off_board: off }
}

const GUIDE = `Canvas formats and conventions.
3D (mode "3d"): right-handed, Y up, ground at y = 0, X right in the FRONT view, Z toward the FRONT camera. Lengths in units (m, cm, mm). Angles in degrees.
Part: {id, shape, color?: "#rrggbb", opacity?: 0..1, ...}. pos is the centre. axis is x, y or z (default y). rot is the three.js Euler order XYZ, in degrees.
  box {size:[x,y,z], pos, rot?}  cylinder {r, h, rTop?, axis?, pos, rot?}  cone {r, h, axis?, pos, rot?}
  capsule {r, h (length of the straight middle), axis?, pos, rot?}  sphere {r, pos}  torus {r, tube, axis? (the hole axis), pos, rot?}
  rod {from:[x,y,z], to:[x,y,z], r}
  array {of: one part with no id, count, step:[dx,dy,dz] | radial:{axis, center:[x,y,z]}}: copy k has the id <id>.<k>.
2D (mode "2d"): origin top left, x right, y down, in board units. The board is width by height.
Item: {id, kind, stroke?, fill?, strokeWidth?, ...}: rect {x,y,w,h,radius?}, ellipse {cx,cy,rx,ry}, line {from:[x,y], to:[x,y]}, arrow {from, to}, path {points:[[x,y],...], closed?, smooth?}, text {x, y (baseline), text, size?}.
Actions: mode, set, add, update, remove, clear, view, select.
view args: layout, labels, focus, azimuth, elevation, target:[x,y,z], distance, ortho:{target, zoom} (the FRONT/RIGHT/TOP panels), board:{x, y, zoom} (2D), reset:true. The user moves the camera in the window; the page stores it in view (get shows it). A new focus with no target reframes. Queries: guide, tree, measure, get.
measure in 3D is computed by the canvas window (three.js + BVH) and stored; when the scene changed since, the answer says stale: true until the window computes again.`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

const PROGRAM = `root = Card([CanvasView(s)])
s = Query("scene", {}, {mode: "3d", units: "m", parts: [], width: 800, height: 600, items: [], view: {layout: "single", labels: false, focus: [], azimuth: 35, elevation: 25}, selected: [], key: "", reportKey: ""})
`

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: 'Canvas',
    catalog: 'canvas@1',
    window: { layer: 'normal', width: 640, height: 480, resizable: true },
    program: PROGRAM,
    initialState,
    actions: [
      {
        name: 'mode', kind: 'mutation', args: z.object({ mode: z.enum(['2d', '3d']) }),
        handler: async ({ mode }, w) => { await w.update((s) => ({ ...s, mode })); return { mode } },
      },
      {
        name: 'set', kind: 'mutation',
        args: z.union([
          z.object({ units: z.enum(['m', 'cm', 'mm']).optional(), parts: z.array(Part) }),
          z.object({ width: z.number().positive().optional(), height: z.number().positive().optional(), items: z.array(Item) }),
        ]),
        handler: async (args, w) => {
          if (w.state.mode === '3d') {
            if (!('parts' in args)) throw new Error('the mode is 3d: give {units?, parts}')
            const parts = args.parts as PartT[]
            checkIds(parts)
            await w.update((s) => ({ ...s, three: { units: args.units ?? s.three.units, parts }, selected: [] }))
            return { count: expand(parts).length }
          }
          if (!('items' in args)) throw new Error('the mode is 2d: give {width?, height?, items}')
          const ids = new Set<string>()
          for (const it of args.items) { if (ids.has(it.id)) throw new Error(`the id ${it.id} is used two times`); ids.add(it.id) }
          await w.update((s) => ({ ...s, two: { width: args.width ?? s.two.width, height: args.height ?? s.two.height, items: args.items }, selected: [] }))
          return { count: args.items.length }
        },
      },
      {
        name: 'add', kind: 'mutation',
        args: z.union([z.object({ parts: z.array(Part).min(1) }), z.object({ items: z.array(Item).min(1) })]),
        handler: async (args, w) => {
          if ('parts' in args) {
            const parts = [...w.state.three.parts, ...(args.parts as PartT[])]
            checkIds(parts)
            await w.update((s) => ({ ...s, three: { ...s.three, parts } }))
            return { added: (args.parts as PartT[]).map((p) => p.id) }
          }
          const have = new Set(w.state.two.items.map((it) => it.id))
          for (const it of args.items) { if (have.has(it.id)) throw new Error(`the id ${it.id} exists`); have.add(it.id) }
          await w.update((s) => ({ ...s, two: { ...s.two, items: [...s.two.items, ...args.items] } }))
          return { added: args.items.map((it) => it.id) }
        },
      },
      {
        name: 'update', kind: 'mutation',
        args: z.object({ changes: z.array(z.looseObject({ id: z.string() })).min(1) }),
        handler: async ({ changes }, w) => {
          const is3d = w.state.mode === '3d'
          const list: { id: string }[] = is3d ? w.state.three.parts : w.state.two.items
          const next = list.map((x) => ({ ...x }))
          for (const change of changes) {
            const i = next.findIndex((x) => x.id === change.id)
            if (i < 0) throw new Error(`unknown id ${change.id} in mode ${w.state.mode}`)
            const merged = { ...next[i], ...change }
            const parsed = (is3d ? Part : Item).safeParse(merged)
            if (!parsed.success) throw new Error(`the change of ${change.id} is not valid: ${parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`)
            next[i] = parsed.data
          }
          if (is3d) { checkIds(next as PartT[]); await w.update((s) => ({ ...s, three: { ...s.three, parts: next as PartT[] } })) }
          else await w.update((s) => ({ ...s, two: { ...s.two, items: next as ItemT[] } }))
          return { updated: changes.map((c) => c.id) }
        },
      },
      {
        name: 'remove', kind: 'mutation', args: z.object({ ids: z.array(z.string()).min(1) }),
        handler: async ({ ids }, w) => {
          const is3d = w.state.mode === '3d'
          const list: { id: string }[] = is3d ? w.state.three.parts : w.state.two.items
          const removed = list.filter((x) => ids.includes(x.id)).map((x) => x.id)
          await w.update((s) => is3d
            ? { ...s, three: { ...s.three, parts: s.three.parts.filter((p) => !ids.includes(p.id)) }, selected: s.selected.filter((id) => !ids.includes(id)) }
            : { ...s, two: { ...s.two, items: s.two.items.filter((it) => !ids.includes(it.id)) }, selected: s.selected.filter((id) => !ids.includes(id)) })
          return { removed }
        },
      },
      {
        name: 'clear', kind: 'mutation',
        handler: async (_args, w) => {
          await w.update((s) => s.mode === '3d' ? { ...s, three: { ...s.three, parts: [] }, selected: [] } : { ...s, two: { ...s.two, items: [] }, selected: [] })
          return {}
        },
      },
      {
        name: 'view', kind: 'mutation',
        args: z.object({
          layout: z.enum(['single', 'quad']).optional(), labels: z.boolean().optional(), focus: z.array(z.string()).optional(),
          azimuth: z.number().optional(), elevation: z.number().min(-89.9).max(89.9).optional(),
          target: vec3.optional(), distance: z.number().positive().optional(),
          ortho: z.object({ target: vec3, zoom: z.number().positive() }).optional(),
          board: z.object({ x: z.number(), y: z.number(), zoom: z.number().positive() }).optional(),
          reset: z.boolean().optional(),
        }),
        handler: async ({ reset, ...args }, w) => {
          const s = await w.update((st) => {
            if (reset === true) return { ...st, view: { layout: args.layout ?? st.view.layout, labels: args.labels ?? st.view.labels, focus: args.focus ?? [], azimuth: args.azimuth ?? 35, elevation: args.elevation ?? 25 } }
            const given = Object.fromEntries(Object.entries(args).filter(([, x]) => x !== undefined)) as Partial<View>
            const view: View = { ...st.view, ...given }
            // A new focus with no camera reframes: the page frames the focus parts.
            if (given.focus !== undefined && given.target === undefined) { delete view.target; delete view.distance; delete view.ortho }
            return { ...st, view }
          })
          return s.view
        },
      },
      {
        name: 'select', kind: 'mutation', args: z.object({ ids: z.array(z.string()) }),
        handler: async ({ ids }, w) => { const s = await w.update((st) => ({ ...st, selected: ids })); return { selected: s.selected } },
      },
      {
        // Called by the page only: the 3D measure report for a scene key, and the WebGL facts of the window.
        name: 'report', kind: 'mutation',
        args: z.object({ key: z.string().optional(), report: z.unknown().optional(), gl: z.object({ renderer: z.string(), version: z.string(), frames: z.number(), width: z.number(), height: z.number() }).optional() }),
        handler: async (args, w) => {
          await w.update((s) => ({
            ...s,
            page: {
              report: args.key !== undefined && args.report !== undefined ? { key: args.key, at: Date.now(), report: args.report } : s.page.report,
              gl: args.gl !== undefined ? { ...args.gl, at: Date.now() } : s.page.gl,
            },
          }))
          return { ok: true }
        },
      },
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
      { name: 'guide', kind: 'query', handler: () => ({ guide: GUIDE }) },
      {
        name: 'tree', kind: 'query',
        handler: (_args, w) => {
          const s = w.state
          const lines = s.mode === '3d' ? s.three.parts.map(partLine) : s.two.items.map(itemLine)
          return { mode: s.mode, units: s.mode === '3d' ? s.three.units : undefined, board: s.mode === '2d' ? { width: s.two.width, height: s.two.height } : undefined, lines }
        },
      },
      {
        name: 'measure', kind: 'query', args: z.object({ ids: z.array(z.string()).optional() }),
        handler: ({ ids }, w) => {
          const s = w.state
          if (s.mode === '2d') return measure2d(s, ids)
          const key = keyOf(expand(s.three.parts))
          const stored = s.page.report
          if (stored === null || stored.key !== key) return { mode: '3d', stale: true, key, note: 'the canvas window has not measured this scene yet; it measures within a second when its window is open' }
          const r = stored.report as { parts?: { id: string }[] }
          const filtered = ids === undefined ? r : { ...r, parts: (r.parts ?? []).filter((p) => ids.includes(p.id) || ids.some((id) => p.id.startsWith(`${id}.`))) }
          return { mode: '3d', stale: false, key, measuredAt: stored.at, units: s.three.units, ...filtered }
        },
      },
      {
        // The query of the page program: the expanded scene and its key.
        name: 'scene', kind: 'query',
        handler: (_args, w) => {
          const s = w.state
          const parts = expand(s.three.parts)
          return { mode: s.mode, units: s.three.units, parts, width: s.two.width, height: s.two.height, items: s.two.items, view: s.view, selected: s.selected, key: keyOf(parts), reportKey: s.page.report?.key ?? '' }
        },
      },
      { name: 'gl', kind: 'query', handler: (_args, w) => ({ gl: w.state.page.gl, reportKey: w.state.page.report?.key ?? null }) },
    ],
  })
}
