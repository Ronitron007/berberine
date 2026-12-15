/**
 * The scene: the one format between the model and the viewer.
 *
 * A scene is a list of simple solids and a list of links. Every solid fills a box: `position` is the center of that box
 * and `size` its full extent on X, Y and Z, before the rotation. One rule for every shape keeps the model's job simple,
 * and keeps its arithmetic checkable: a part sits on another when its center y is the top of the other plus half its
 * own height.
 *
 * The model is not trusted. `normalize` repairs what a model gets wrong in practice: a vector of the wrong length, a
 * color name instead of a hex code, a size of zero, an unknown shape, too many parts.
 */

export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'capsule', 'torus', 'plane', 'conical flask', 'bowl', 'thermometer', 'pipette', 'watch glass', 'stir bar', 'beaker', 'bottle', 'vase', 'tube', 'rounded box'] as const
export const MOTIONS = ['bob', 'sway', 'pulse', 'orbit'] as const
export type Motion = (typeof MOTIONS)[number]
export const PROPS = ['position', 'scale', 'rotation', 'opacity', 'colour', 'text', 'visible', 'carry', 'drop', 'fill', 'spin'] as const
export type Prop = (typeof PROPS)[number]
export const EASES = ['in-out', 'linear', 'in', 'out'] as const
export type Ease = (typeof EASES)[number]
export type Value = V3 | number | string | boolean
export interface Action { part: string; prop: Prop; from: Value | null; to: Value; ease: Ease }
export interface Entry { t0: number; t1: number; caption: string | null; precaution: string | null; actions: Action[] }
/** The kinds of drive. page/rig.ts keeps the same list and does the math. */
export const DRIVE_KINDS = ['turn', 'crank', 'rod', 'cam', 'wave', 'swing'] as const
export type DriveKind = (typeof DRIVE_KINDS)[number]
export const AXES = ['x', 'y', 'z'] as const
/** A part whose motion follows the angle of another part, such as a piston on a crank. */
export interface Drive { part: string; by: string; axis: (typeof AXES)[number]; kind: DriveKind; ratio: number; phase: number; dir: V3 | null; about: V3 | null; rod: number | null; amount: number | null }
/** The named points of a part that it can turn about. The viewer keeps the same list in page/anchors.ts. */
export const ANCHORS = ['top', 'base', 'mouth', 'grip', 'pour'] as const
export type Anchor = (typeof ANCHORS)[number]
export const MATERIALS = ['glass', 'liquid', 'metal', 'iron', 'wood', 'plastic', 'ceramic', 'rubber', 'matte'] as const
export type Material = (typeof MATERIALS)[number]
const ALIASES: Record<string, Shape> = { flask: 'conical flask', 'erlenmeyer flask': 'conical flask', dish: 'watch glass' }
export type Shape = (typeof SHAPES)[number]
export type V3 = [number, number, number]

export interface Obj {
  id: string | null
  shape: Shape
  position: V3
  size: V3
  rotation: V3 | null
  /** The anchor the part turns about, or null for the center of its box. */
  pivot: Anchor | null
  /** The part whose frame holds this part from the start: its id or label. Then position and rotation are in that frame. */
  parent: string | null
  /** For a liquid: how full its container is, from 0 to 1, or null for the default of the viewer. */
  fill: number | null
  color: string
  material: Material | null
  label: string | null
  spin: V3 | null
  motion: Motion | null
  step: number | null
}

export interface Link {
  from: V3
  to: V3
  color: string
  arrow: boolean
  width: number | null
  label: string | null
}

export interface Scene {
  title: string
  notes: string
  background: string | null
  objects: Obj[]
  links: Link[]
  steps: string[] | null
  precaution: string | null
  timeline: Entry[] | null
  drives: Drive[] | null
}

export const MAX_OBJECTS = 600
export const MAX_LINKS = 300
const LIMIT = 1000

const NAMED: Record<string, string> = {
  black: '#111111', white: '#f5f5f5', gray: '#8a8f98', grey: '#8a8f98', silver: '#c0c4cc', red: '#d64545',
  green: '#3f9b52', blue: '#3a6fd8', yellow: '#e8c547', orange: '#e8873a', purple: '#8a5cc7', pink: '#e27fb0',
  brown: '#8b5a3c', cyan: '#3fb6c9', teal: '#2f8f8a', navy: '#24366b', gold: '#d4a73a', beige: '#d9c7a3',
  wood: '#a0703f', glass: '#a9d6e5', skin: '#e0b48f', sky: '#9cc9f0', grass: '#5aa451', water: '#4a8fd8',
}

const FALLBACK = '#9aa4b2'

/** A color the renderer can use: #rrggbb. A short hex code grows, a common name maps, anything else turns gray. */
export function color(v: unknown, fallback = FALLBACK): string {
  if (typeof v !== 'string') return fallback
  const s = v.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(s)) return s
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`
  return NAMED[s] ?? fallback
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-LIMIT, Math.min(LIMIT, v)) : d)

/** Three numbers from whatever the model wrote: a short array is padded, a long one is cut, an object {x,y,z} works. */
export function vec(v: unknown, d: V3): V3 {
  if (Array.isArray(v)) return [num(v[0], d[0]), num(v[1], d[1]), num(v[2], d[2])]
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return [num(o.x, d[0]), num(o.y, d[1]), num(o.z, d[2])]
  }
  return d
}

const positive = (s: V3): V3 => [Math.max(0.001, Math.abs(s[0])), Math.max(0.001, Math.abs(s[1])), Math.max(0.001, Math.abs(s[2]))]

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim().slice(0, max)
  return t === '' ? null : t
}

function obj(v: unknown): Obj | null {
  if (v === null || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const raw = String(o.shape ?? '').trim().toLowerCase()
  const shape: Shape = (SHAPES as readonly string[]).includes(raw) ? (raw as Shape) : (ALIASES[raw] ?? 'box')
  let size = positive(vec(o.size, [1, 1, 1]))
  // A torus tube cannot be thicker than the ring is wide.
  if (shape === 'torus') size = [size[0], Math.min(size[1], size[0] * 0.95), size[2]]
  const spin = o.spin === null || o.spin === undefined ? null : vec(o.spin, [0, 0, 0])
  const rotation = o.rotation === null || o.rotation === undefined ? null : vec(o.rotation, [0, 0, 0])
  const pivot = String(o.pivot ?? '').trim().toLowerCase()
  return {
    id: text(o.id, 40),
    shape,
    position: vec(o.position, [0, 0, 0]),
    size,
    rotation: rotation && rotation.some((x) => x !== 0) ? rotation : null,
    pivot: (ANCHORS as readonly string[]).includes(pivot) ? (pivot as Anchor) : null,
    parent: text(o.parent, 40),
    // verify reports a fill outside 0..1. The viewer draws it clamped.
    fill: typeof o.fill === 'number' && Number.isFinite(o.fill) ? o.fill : null,
    color: color(o.color),
    material: (MATERIALS as readonly string[]).includes(String(o.material)) ? (o.material as Material) : null,
    label: text(o.label, 40),
    spin: spin && spin.some((x) => x !== 0) ? spin.map((x) => Math.max(-720, Math.min(720, x))) as V3 : null,
    motion: (MOTIONS as readonly string[]).includes(String(o.motion)) ? (o.motion as Motion) : null,
    step: typeof o.step === 'number' && Number.isInteger(o.step) && o.step >= 1 && o.step <= 12 ? o.step : null,
  }
}

function link(v: unknown): Link | null {
  if (v === null || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const from = vec(o.from, [0, 0, 0])
  const to = vec(o.to, [0, 0, 0])
  if (from[0] === to[0] && from[1] === to[1] && from[2] === to[2]) return null
  const width = typeof o.width === 'number' && Number.isFinite(o.width) && o.width > 0 ? Math.min(o.width, 5) : null
  return { from, to, color: color(o.color, '#6b7280'), arrow: o.arrow === true, width, label: text(o.label, 40) }
}

/** Turn any parsed JSON into a scene the viewer can draw, or say why it cannot. */
export function normalize(v: unknown): { ok: true; scene: Scene } | { ok: false; error: string } {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'The answer is not a JSON object.' }
  const o = v as Record<string, unknown>
  const objects = (Array.isArray(o.objects) ? o.objects : []).slice(0, MAX_OBJECTS).map(obj).filter((x): x is Obj => x !== null)
  const links = (Array.isArray(o.links) ? o.links : []).slice(0, MAX_LINKS).map(link).filter((x): x is Link => x !== null)
  if (objects.length === 0 && links.length === 0) return { ok: false, error: 'The scene has no objects and no links.' }
  // A parent names another part that exists, as a timeline does.
  objects.forEach((o, i) => {
    if (o.parent === null) return
    const j = partIndex(o.parent, objects)
    if (j < 0 || j === i) o.parent = null
  })
  const bg = o.background === null || o.background === undefined ? null : color(o.background, '')
  return {
    ok: true,
    scene: {
      title: text(o.title, 120) ?? 'Untitled scene',
      notes: text(o.notes, 600) ?? '',
      background: bg === '' ? null : bg,
      objects,
      links,
      steps: Array.isArray(o.steps) && o.steps.length > 0 ? o.steps.slice(0, 12).map((x) => text(x, 120) ?? '') : null,
      precaution: text(o.precaution, 90),
      timeline: timeline(o.timeline, objects),
      drives: drives(o.drives, objects),
    },
  }
}

/** A part name in a timeline matches the id of a part, or else its label, ignoring case. */
export function partIndex(name: string, objects: readonly Obj[]): number {
  const n = name.trim().toLowerCase()
  const byId = objects.findIndex((o) => o.id?.toLowerCase() === n)
  return byId >= 0 ? byId : objects.findIndex((o) => o.label?.toLowerCase() === n)
}

function value(prop: Prop, v: unknown): Value | null {
  if (v === null || v === undefined) return null
  switch (prop) {
    case 'position': case 'rotation': return vec(v, [0, 0, 0])
    case 'scale': return typeof v === 'number' && Number.isFinite(v) ? [v, v, v] : vec(v, [1, 1, 1])
    case 'opacity': return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null
    case 'colour': return color(v)
    case 'text': return text(v, 40) ?? ''
    case 'visible': return v === true
    case 'carry': return text(v, 40)
    case 'drop': return true
    case 'fill': return typeof v === 'number' && Number.isFinite(v) ? v : null
    case 'spin': return vec(v, [0, 0, 0]).map((x) => Math.max(-1440, Math.min(1440, x))) as V3
  }
}

/** Entries sorted by start. An action on a part that does not exist is dropped, so every named part exists before t0. */
function timeline(v: unknown, objects: readonly Obj[]): Entry[] | null {
  if (!Array.isArray(v)) return null
  const out: Entry[] = []
  for (const raw of v.slice(0, 60)) {
    if (raw === null || typeof raw !== 'object') continue
    const e = raw as Record<string, unknown>
    const t0 = typeof e.t0 === 'number' && Number.isFinite(e.t0) ? Math.max(0, Math.min(600, e.t0)) : 0
    const t1 = typeof e.t1 === 'number' && Number.isFinite(e.t1) ? Math.max(t0, Math.min(600, e.t1)) : t0
    const actions: Action[] = []
    for (const a of Array.isArray(e.actions) ? e.actions.slice(0, 40) : []) {
      if (a === null || typeof a !== 'object') continue
      const r = a as Record<string, unknown>
      const rawProp = String(r.prop ?? '').toLowerCase()
      const prop = (rawProp === 'color' ? 'colour' : rawProp) as Prop
      const part = typeof r.part === 'string' ? r.part : ''
      if (!(PROPS as readonly string[]).includes(prop) || partIndex(part, objects) < 0) continue
      const to = value(prop, r.to)
      if (to === null) continue
      if (prop === 'carry') {
        // A carry names another part that exists.
        const holder = partIndex(String(to), objects)
        if (holder < 0 || holder === partIndex(part, objects)) continue
      }
      const ease = (EASES as readonly string[]).includes(String(r.ease)) ? (r.ease as Ease) : 'in-out'
      actions.push({ part, prop, from: value(prop, r.from), to, ease })
    }
    out.push({ t0, t1, caption: text(e.caption, 160), precaution: text(e.precaution, 90), actions })
  }
  out.sort((a, b) => a.t0 - b.t0)
  return out.length > 0 ? out : null
}

/** The drives whose two parts exist and differ. A drive with no length where it needs one is dropped. */
function drives(v: unknown, objects: readonly Obj[]): Drive[] | null {
  if (!Array.isArray(v)) return null
  const out: Drive[] = []
  for (const raw of v.slice(0, 200)) {
    if (raw === null || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const part = typeof r.part === 'string' ? r.part : '', by = typeof r.by === 'string' ? r.by : ''
    const i = partIndex(part, objects), j = partIndex(by, objects)
    const kind = String(r.kind ?? '').toLowerCase() as DriveKind
    if (i < 0 || j < 0 || i === j || !(DRIVE_KINDS as readonly string[]).includes(kind)) continue
    const dir = r.dir === null || r.dir === undefined ? null : vec(r.dir, [0, 0, 0])
    const about = r.about === null || r.about === undefined ? null : vec(r.about, [0, 0, 0])
    const long = (x: V3 | null) => x !== null && Math.hypot(...x) > 1e-6
    if (['crank', 'rod', 'cam', 'wave'].includes(kind) && !long(dir)) continue
    if (['turn', 'swing', 'rod'].includes(kind) && !long(about)) continue
    const axis = String(r.axis ?? 'y').toLowerCase()
    const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
    out.push({
      part, by, kind,
      axis: (AXES as readonly string[]).includes(axis) ? (axis as Drive['axis']) : 'y',
      ratio: Math.max(-50, Math.min(50, n(r.ratio) ?? 1)),
      phase: n(r.phase) ?? 0,
      dir, about,
      rod: n(r.rod) !== null && (n(r.rod) as number) > 0 ? (n(r.rod) as number) : null,
      amount: n(r.amount),
    })
  }
  return out.length > 0 ? out : null
}

/** The first JSON object in a reply: a model can wrap it in a code fence, or put a thinking block before it. */
export function extractJson(reply: string): unknown {
  const s = reply.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  try { return JSON.parse(s) } catch { /* fall through to the search below */ }
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(s)
  if (fence?.[1]) {
    try { return JSON.parse(fence[1]) } catch { /* fall through */ }
  }
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1))
  throw new Error('The reply holds no JSON object.')
}

const v3 = { type: 'array', items: { type: 'number' } }
const v3n = { type: ['array', 'null'], items: { type: 'number' } }

/**
 * The JSON Schema of a scene. Every field is in `required`, and an optional field
 * as a type with null. Lengths of arrays stay out of the schema: not every model accepts minItems, and `normalize`
 * repairs a wrong length anyway.
 */
export const SCENE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    notes: { type: 'string' },
    background: { type: ['string', 'null'] },
    objects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: ['string', 'null'] },
          shape: { type: 'string', enum: [...SHAPES] },
          position: v3,
          size: v3,
          rotation: v3n,
          pivot: { type: ['string', 'null'], enum: [...ANCHORS, null] },
          parent: { type: ['string', 'null'] },
          fill: { type: ['number', 'null'] },
          color: { type: 'string' },
          material: { type: ['string', 'null'], enum: [...MATERIALS, null] },
          label: { type: ['string', 'null'] },
          spin: v3n,
          motion: { type: ['string', 'null'], enum: [...MOTIONS, null] },
          step: { type: ['integer', 'null'] },
        },
        required: ['id', 'shape', 'position', 'size', 'rotation', 'pivot', 'parent', 'fill', 'color', 'material', 'label', 'spin', 'motion', 'step'],
        additionalProperties: false,
      },
    },
    steps: { type: ['array', 'null'], items: { type: 'string' } },
    precaution: { type: ['string', 'null'] },
    timeline: {
      type: ['array', 'null'],
      items: {
        type: 'object',
        properties: {
          t0: { type: 'number' },
          t1: { type: 'number' },
          caption: { type: ['string', 'null'] },
          precaution: { type: ['string', 'null'] },
          actions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                part: { type: 'string' },
                prop: { type: 'string', enum: [...PROPS] },
                from: { type: ['number', 'string', 'boolean', 'array', 'null'], items: { type: 'number' } },
                to: { type: ['number', 'string', 'boolean', 'array'], items: { type: 'number' } },
                ease: { type: ['string', 'null'], enum: [...EASES, null] },
              },
              required: ['part', 'prop', 'from', 'to', 'ease'],
              additionalProperties: false,
            },
          },
        },
        required: ['t0', 't1', 'caption', 'precaution', 'actions'],
        additionalProperties: false,
      },
    },
    drives: {
      type: ['array', 'null'],
      items: {
        type: 'object',
        properties: {
          part: { type: 'string' },
          by: { type: 'string' },
          axis: { type: 'string', enum: [...AXES] },
          kind: { type: 'string', enum: [...DRIVE_KINDS] },
          ratio: { type: 'number' },
          phase: { type: 'number' },
          dir: v3n,
          about: v3n,
          rod: { type: ['number', 'null'] },
          amount: { type: ['number', 'null'] },
        },
        required: ['part', 'by', 'axis', 'kind', 'ratio', 'phase', 'dir', 'about', 'rod', 'amount'],
        additionalProperties: false,
      },
    },
    links: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          from: v3,
          to: v3,
          color: { type: 'string' },
          arrow: { type: 'boolean' },
          width: { type: ['number', 'null'] },
          label: { type: ['string', 'null'] },
        },
        required: ['from', 'to', 'color', 'arrow', 'width', 'label'],
        additionalProperties: false,
      },
    },
  },
  required: ['title', 'notes', 'background', 'objects', 'steps', 'precaution', 'timeline', 'drives', 'links'],
  additionalProperties: false,
} as const

export const SYSTEM_PROMPT = `You build 3D scenes for a small WebGL viewer. Answer with one JSON object that follows the schema, and nothing else.

THE WORLD
- Y points up. The ground is the plane y = 0. Put every object on the ground or above it.
- One unit is about one meter. Keep the scene inside -12..12 on X and Z, and 0..15 on Y.
- position is the CENTER of the shape.
- size is the full extent of the shape on X, Y and Z, before rotation.
- rotation is in degrees: first around X, then Y, then Z. Use null for no rotation.
- pivot is the point a part turns about: top, base, mouth, grip or pour, or null for the center. top and base are the centers of the top and bottom faces. mouth is the center of the top face. pour is the top edge on +X. grip is the side on -X at half height.
- parent is the id or label of another part, or null. A part with a parent moves and turns with it: its position and rotation are in the frame of the parent, measured from the parent's center.

PHYSICS RULES (follow every one)
- A part on the floor has position y = size y / 2.
- A part that rests on another part has position y = (the lower part's y + its size y / 2) + this size y / 2. No gaps, no overlap.
- Two solid parts never share space. Only a part that goes into an open container may overlap it, such as a liquid, a spoon or a rod.
- A liquid in a container: give it the same shape, position and size as the container, and material liquid. The liquid then moves with the container. fill sets how full it is, from 0 (empty) to 1 (to the rim), or null for 60%. Never give a liquid the material glass.
- A part inside a container is at most 80% of the container's width.
- A holder, a clamp or a hand touches the part it holds.
- Make the main subject at least 25% of the scene width. Make no labelled part smaller than 3% of the scene width.
- The background is a warm off-white paper, and the viewer draws every solid part with a thin ink outline, like a printed manual. Give each part the color of its real material, of medium value: oak #b9946f, walnut #6d4a2f, brass #d6a83c, steel #9aa3ad, charcoal #3a3c40, cream #ead9be, coral #b04838, and so on. Make each part differ in color from the parts next to it. Avoid pure white and pure black.
- Label at most 8 parts, only the ones that matter.

THE SHAPES
- box: a block that fills its size.
- sphere: size [d, d, d] for a ball. Unequal values give an ellipsoid.
- cylinder: axis along Y. size [diameter, height, diameter].
- cone: axis along Y, tip at the top. size [base diameter, height, base diameter]. Rotate 180 on X to put the tip down.
- capsule: a cylinder with round ends, axis along Y. size [diameter, total height, diameter].
- torus: a ring flat in the XZ plane. size [outer diameter, tube thickness, outer diameter]. Rotate 90 on X to stand it up.
- plane: a flat sheet in the XZ plane. size [width, 0.01, depth].
- beaker, bottle, vase: ready-made containers that keep their proportions, like the flask. tube: an open hollow pipe that stretches to size. rounded box: a box with soft edges that stretches to size.
- motion: bob (moves up and down), sway (tilts side to side), pulse (grows and shrinks), orbit (circles the scene center), or null. Use motion only for loose, decorative movement. A mechanism uses spin and drives, see MOTION AND SEQUENCES.
- step and steps: for a process, give steps a short caption for each step, in order. Give each part the number of the step where it first appears, from 1. Give step null to parts that are always there. Give steps null for a scene that is not a process.
- id: a short unique name for a part that a timeline moves, or null.
- precaution: a short safety note for the whole scene, shown top right, or null.
- timeline: an animation for a process, or null. Each entry has t0 and t1 in seconds, a caption, a precaution or null, and actions. An action is { part, prop, from, to, ease }. part is an id or a label. prop is position, scale, rotation, opacity, colour, text, visible, carry, drop, fill or spin. fill takes a number from 0 to 1 and rises from the floor of the container. from is the value at t0, or null to start from the current value. carry: to is the id or label of the part that picks this part up at t0. drop: to is true, and the part is free again at t0. A carry or a drop does not move the part. After a carry, its position and rotation are in the frame of the new parent. Give a part that appears later from 0 for opacity, so it is hidden before it appears. Use timeline or steps, not both.
- Every link with arrow true shows dots that flow from "from" to "to".
- material: glass, liquid, metal, iron, wood, plastic, ceramic, rubber or matte, or null for plastic. Glass is clear and tinted by color. Put a liquid part inside a glass part so it shows through.
- conical flask, bowl, thermometer, pipette, watch glass, stir bar: ready-made shapes with real proportions. The viewer keeps their proportions and scales them so their largest side equals the largest value of size. The flask stands upright, the bowl is open at the top, the thermometer and the pipette stand upright with the narrow end down, the watch glass is a shallow dish, and the stir bar lies along X.
- To lay a cylinder along X, rotate 90 on Z. To lay it along Z, rotate 90 on X.

LINKS
- A link is a rod from one point to another: from and to are [x, y, z].
- arrow true puts an arrow head at "to". width is the rod diameter, or null for the default.
- Use links for wires, pipes, bonds, ropes, edges of a graph and steps of a process.

HOW TO BUILD WELL
- Build from many parts: 30 to 150 objects, with the real detail of the thing: screws, seams, rims, grilles, handles, buttons. A chair is a seat, a back, four legs, rails and feet. A tree is a trunk, branches and many leaf clusters.
- Parts must touch. Work out each position: the center y of a part = the top y of the part under it + half its own height.
- Give each kind of part one clear color, as #rrggbb.
- label: a short name of 1 to 3 words on the important parts, at most 12 labels. null on the rest.
- spin: the rate at clock 0 in degrees per second around X, Y and Z, for parts that turn (a fan, a wheel, a planet). null on the rest.
- background: null for the default paper. Give a #rrggbb color only when the prompt asks for one.

MOTION AND SEQUENCES
- Everything that moves runs on one clock, from 0 to the end of the timeline. The user drags a slider to move the clock forward and back, and steps from chapter to chapter. So every movement must come from the timeline, spin, drives or motion.
- For any machine, mechanism or process, give a timeline of 4 to 8 chapters, 20 to 60 seconds in all. Each chapter is one entry with a caption of one sentence that says what moves and why. Example for an engine: at rest, the starter turns the crank slowly, the intake stroke, compression, the power stroke, exhaust, full speed, slow down and stop.
- Turn a shaft, a wheel or a rotor with spin. Give spin its rate at clock 0, often null, and change the rate with timeline actions of prop spin: to is the new rate in degrees per second around X, Y and Z, and from is null. The rate changes linearly from t0 to t1, then holds. Keep rates at or under 720.
- drives: every part whose motion follows the turn of another part, or null. Use drives for every mechanism: pistons, connecting rods, valves, gears, cams, rockers, linkages. A drive is { part, by, axis, kind, ratio, phase, dir, about, rod, amount }.
  - part is the id of the part that moves. by is the id of the part that turns, such as the crankshaft. axis is x, y or z: the axis of the rotation of by to read.
  - The driving angle is ratio × the angle of by + phase, in degrees. ratio is 1 for a direct drive, 0.5 for the camshaft of a four-stroke engine, and negative for a gear that meshes (minus the tooth ratio). phase sets the start: give each crank throw its own phase, such as 0, 120 and 240.
  - dir and about are vectors in the frame of the parent of the part, or of the world when it has no parent. Give null to a field that the kind does not use.
  - turn: the part turns about the axis about, by the driving angle. For gears, pulleys and camshafts.
  - crank: the part slides along dir like a piston. dir points from the crank center to the piston, and its length is the crank radius. rod is the length of the connecting rod, or null for 3 times the radius. Put the part at the top of its stroke: the viewer moves it from there.
  - rod: the part is the connecting rod of that piston. dir and rod as for the piston, about is the crank axis. Put it with its long axis along dir and its center at the crank radius + rod / 2 from the crank center, along dir.
  - cam: the part lifts along dir while the driving angle is from 0 to 90 degrees, and stays closed for the rest of the turn, like a valve on a cam. The length of dir is the lift. For a four-stroke valve use ratio 0.5: the valve is then open for 180 degrees of the crank. Give the exhaust valve the phase of its intake valve + 90.
  - wave: the part moves along dir and back: dir × sin(driving angle).
  - swing: the part rocks about the axis about by amount × sin(driving angle) degrees. Give the part a pivot. For rocker arms, pendulums and wipers.
- Give a moving part room for its whole path: a piston moves inside a bore of shape tube, so it never overlaps a solid part at any time.

WHEN THE PROMPT IS NOT AN OBJECT
- When the prompt describes a process, a system, an algorithm, a script or an idea, build a 3D diagram of it.
- Put each step or part on a block or a sphere, with a label. Lay the steps along X from left to right, about 3 units apart, at y = 1.
- Join the steps with links that have arrow true. Use height or color to show size or kind.

title: a short title for the scene. notes: one or two sentences about what you built.`

export const REFINE_PROMPT = `The user wants to change the current scene. Below is the current scene as JSON, then the change.
Keep every part that the change does not touch. Answer with the whole new scene, not only the changed parts.`
