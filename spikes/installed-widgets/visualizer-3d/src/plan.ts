/**
 * The detailed build: a scene in three passes.
 *
 * 1. Plan: the model splits the object into 3 to 10 groups, such as "base", "motor housing", "blade set". Each group
 *    gets a box in the world: a center and a size.
 * 2. Build: one request for each group, all at the same time. The model fills the box of the group with detailed parts,
 *    in a frame whose origin is the center of the box.
 * 3. Merge and check: `merge` moves each group to its box and joins the groups into one scene. The page runs verify,
 *    and `blame` sends each problem to the groups whose parts it names. Only those groups go back to the model.
 *
 * This file is pure: the requests live in index.ts.
 */
import { normalize, partIndex, SCENE_SCHEMA, SYSTEM_PROMPT, type Obj, type Scene, type V3 } from './scene'
import type { Read } from './model'

export interface Group {
  /** a short unique name, also the prefix of the ids of its parts */
  slug: string
  name: string
  /** one sentence: what the group holds, and the detail to build */
  what: string
  center: V3
  size: V3
}

export interface Plan { title: string; notes: string; groups: Group[] }

export const MIN_GROUPS = 3
export const MAX_GROUPS = 10

const v3 = { type: 'array', items: { type: 'number' } }

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    notes: { type: 'string' },
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, what: { type: 'string' }, center: v3, size: v3 },
        required: ['name', 'what', 'center', 'size'],
        additionalProperties: false,
      },
    },
  },
  required: ['title', 'notes', 'groups'],
  additionalProperties: false,
} as const

export const PLAN_PROMPT = `You plan a detailed 3D model for a small WebGL viewer. Another pass builds each group of the plan in detail, so you only split the object and place the groups. Answer with one JSON object, and nothing else.

THE WORLD
- Y points up. The ground is the plane y = 0. One unit is about one meter. Use the real size of the object, scaled so its largest side is between 2 and 10 units.
- center is the center of the box of a group, size its full extent on X, Y and Z. The front of the object faces +Z.

THE GROUPS
- Split the object into ${MIN_GROUPS} to ${MAX_GROUPS} groups, the way a parts diagram of the real thing splits it: a desk fan is base, stand, motor housing, blade set and guard.
- Give each group a short name of 1 to 3 words, and a "what": one sentence that names the parts and the detail inside it, such as "a round cast base with a rubber foot ring, a speed dial and three push buttons".
- Groups touch but do not overlap: the box of a group that rests on another starts at the top of the box below it. A group that sits inside another, such as a blade set inside a guard, may share space with it. Say so in its "what".
- The lowest group rests on the ground: its center y is half its height.

title: a short title for the object. notes: one or two sentences about the model.`

const slugOf = (name: string, taken: Set<string>): string => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'group'
  let slug = base
  for (let k = 2; taken.has(slug); k++) slug = `${base}-${k}`
  taken.add(slug)
  return slug
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const three = (v: unknown): V3 | null => {
  if (!Array.isArray(v) || v.length < 3) return null
  const [x, y, z] = v.map(num)
  return x === null || y === null || z === null || x === undefined || y === undefined || z === undefined ? null : [x, y, z]
}

/** Check a plan from the model. A plan with too few groups, or a group with no usable box, is refused with the reason. */
export const readPlan: Read<Plan> = (v) => {
  if (v === null || typeof v !== 'object') return { ok: false, error: 'The answer is not a JSON object.' }
  const o = v as Record<string, unknown>
  const raw = Array.isArray(o.groups) ? o.groups.slice(0, MAX_GROUPS) : []
  const taken = new Set<string>()
  const groups: Group[] = []
  for (const [i, g] of raw.entries()) {
    if (g === null || typeof g !== 'object') continue
    const r = g as Record<string, unknown>
    const center = three(r.center), size = three(r.size)
    if (!center || !size || size.some((x) => x <= 0)) return { ok: false, error: `Group ${i + 1} has no usable center or size: give three numbers each, and a size above 0.` }
    const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 40) : `Group ${i + 1}`
    groups.push({ slug: slugOf(name, taken), name, what: typeof r.what === 'string' ? r.what.trim().slice(0, 400) : '', center, size })
  }
  if (groups.length < MIN_GROUPS) return { ok: false, error: `The plan has ${groups.length} groups. Give ${MIN_GROUPS} to ${MAX_GROUPS}.` }
  return {
    ok: true,
    value: {
      title: typeof o.title === 'string' && o.title.trim() ? o.title.trim().slice(0, 120) : 'Untitled model',
      notes: typeof o.notes === 'string' ? o.notes.trim().slice(0, 600) : '',
      groups,
    },
  }
}

const fmt = (v: V3) => `[${v.map((x) => Math.round(x * 1000) / 1000).join(', ')}]`

export const GROUP_SYSTEM = `${SYSTEM_PROMPT}

THIS TASK: ONE GROUP OF A LARGER MODEL
- You build only one group of the model. Its box is given. Answer with a scene whose objects fill that box, and nothing else of the model.
- The frame of the group: the origin is the CENTER of its box, and the box spans -size/2 .. +size/2 on each axis. Ignore the ground rule: the group does not stand on y = 0 unless its box does. Every part stays inside the box.
- The parts together reach each face of the box that touches a neighbour, so the groups join.
- Build real detail: 10 to 40 parts. The first part is the main body of the group, with parent null.
- Give EVERY other part a parent: the part it is mounted on, wraps around or sits in. A ring around a barrel, a knob on a plate, a screw in a panel and a strap on a body all take that part as parent. The position of a part with a parent is in the frame of the parent, measured from its center. A part may overlap its parent. Two parts that are not parent and child must not overlap.
- Never put two surfaces at the same depth: the viewer shows that as flicker. A panel, a plate or a label on a face of another part sits on that face, with its center at the face plus half its own thickness.
- Give every part a short id. Label only the main body, with the name of the group. Give the other parts label null.
- title and notes: short. links: [] unless the group holds a wire or a rod. steps, precaution, timeline and drives: null, and spin null on every part. A later pass adds the motion to the whole model.
- Give a part that moves room for its whole path: a piston sits in a bore of shape tube, a gear clears its housing.`

/** The request for one group: its box, what to build, and where the other groups are, in the frame of this group. */
export function groupPrompt(plan: Plan, g: Group, prompt: string): string {
  const others = plan.groups.filter((x) => x !== g).map((x) => `- ${x.name}: center ${fmt(x.center.map((c, k) => c - (g.center[k] as number)) as V3)}, size ${fmt(x.size)}`)
  return `THE MODEL: ${prompt}\n${plan.title}. ${plan.notes}\n\nBUILD THIS GROUP: ${g.name}\n${g.what}\nIts box: size ${fmt(g.size)}, centered on the origin.\n\nTHE OTHER GROUPS, in the frame of this group (do not build them):\n${others.join('\n')}`
}

/** The request to fix one group: its last answer and the problems that name its parts. */
export function fixPrompt(plan: Plan, g: Group, prompt: string, last: Obj[], problems: string[]): string {
  return `${groupPrompt(plan, g, prompt)}\n\nYOUR LAST ANSWER for this group (ids without the group prefix):\n${JSON.stringify({ objects: last })}\n\nTHE CHECKER OF THE VIEWER FOUND THESE PROBLEMS. A part named "${g.slug}.x" is your part x. Other names are parts of other groups.\n${problems.join('\n')}\n\nFix every problem: move, resize or re-parent your parts, and keep them inside the box. Answer with the whole group again.`
}

/** Read the answer for one group: the parts of a scene in the frame of the group. */
export const readGroup: Read<Obj[]> = (v) => {
  const n = normalize(v)
  if (!n.ok) return n
  if (n.scene.objects.length === 0) return { ok: false, error: 'The group has no parts.' }
  return { ok: true, value: n.scene.objects }
}

export const GROUP_SCHEMA = SCENE_SCHEMA

/**
 * Join the groups into one scene. Each part gets the id "<group>.<id>". A part with no parent moves by the center of its
 * box. A part with a parent keeps its position, because that position is in the frame of its parent. Each group keeps at
 * most one label, so the labels name the groups.
 */
export function merge(plan: Plan, parts: Obj[][]): Scene {
  const objects: Obj[] = []
  plan.groups.forEach((g, k) => {
    const local = parts[k] ?? []
    const ids = local.map((o, j) => `${g.slug}.${(o.id ?? `p${j + 1}`).replace(/\s+/g, '-')}`)
    let labelled = false
    local.forEach((o, j) => {
      const p = o.parent === null ? -1 : partIndex(o.parent, local)
      const label = o.label !== null && !labelled ? o.label : null
      if (label) labelled = true
      objects.push({
        ...o,
        id: ids[j] as string,
        parent: p >= 0 && p !== j ? (ids[p] as string) : null,
        position: p >= 0 && p !== j ? o.position : [o.position[0] + g.center[0], o.position[1] + g.center[1], o.position[2] + g.center[2]],
        label,
        step: null,
      })
    })
  })
  return { title: plan.title, notes: plan.notes, background: null, objects, links: [], steps: null, precaution: null, timeline: null, drives: null }
}

/** True when the boxes of two groups share space: the plan puts one inside the other, such as blades in a guard. */
export function nested(a: Group, b: Group): boolean {
  return [0, 1, 2].every((k) => Math.abs((a.center[k] as number) - (b.center[k] as number)) < ((a.size[k] as number) + (b.size[k] as number)) / 2 - 1e-6)
}

/**
 * Send each line of a verify failure to the groups whose parts it names, by the id prefix. A line that names parts of
 * two groups goes to both. A line that names no group part goes to every group. An overlap of two groups whose boxes the
 * plan nests is no problem, so `kept` leaves it out and no group gets it.
 */
export function blame(plan: Plan, error: string): { groups: Map<number, string[]>; kept: string[] } {
  const groups = new Map<number, string[]>()
  const kept: string[] = []
  const lines = error.split('\n').filter((l) => l.startsWith('- '))
  for (const line of lines) {
    const hit = plan.groups.flatMap((g, k) => (new RegExp(`(^|[^a-z0-9-])${g.slug}\\.`).test(line) ? [k] : []))
    const [a, b] = hit
    if (hit.length === 2 && line.includes(' overlap by ') && nested(plan.groups[a as number] as Group, plan.groups[b as number] as Group)) continue
    kept.push(line)
    for (const k of hit.length > 0 ? hit : plan.groups.map((_, k) => k)) groups.set(k, [...(groups.get(k) ?? []), line])
  }
  return { groups, kept }
}

export const ANIMATE_SYSTEM = `${SYSTEM_PROMPT}

THIS TASK: ADD THE MOTION TO A FINISHED MODEL
- You get the parts of a finished model. Do not move, add or remove parts. Answer only with the motion: spins, drives and timeline.
- spins: the parts that turn, each { part, spin }, with spin the rate at clock 0 in degrees per second around X, Y and Z. Often [0, 0, 0], then the timeline starts the turn.
- drives and timeline: as in MOTION AND SEQUENCES. Name parts by their exact id.
- When the model has moving parts, show how it works: start at rest, bring each motion in one chapter at a time, run it at full speed, then stop.
- When the model has no moving parts, show how it goes together: each chapter brings one group in from 1 to 2 units away, with position from that offset place to the place of the part, and opacity from 0 to 1. Parts with a parent move with it.
- 4 to 8 chapters, 20 to 60 seconds in all. Every chapter has a caption of one sentence.`

export const ANIMATE_SCHEMA = {
  type: 'object',
  properties: {
    spins: {
      type: ['array', 'null'],
      items: { type: 'object', properties: { part: { type: 'string' }, spin: { type: 'array', items: { type: 'number' } } }, required: ['part', 'spin'], additionalProperties: false },
    },
    drives: SCENE_SCHEMA.properties.drives,
    timeline: SCENE_SCHEMA.properties.timeline,
  },
  required: ['spins', 'drives', 'timeline'],
  additionalProperties: false,
} as const

const short = (v: V3 | null) => (v === null ? null : v.map((x) => Math.round(x * 1000) / 1000))

/** The request for the motion: the model, and each part with the numbers that a drive needs. */
export function animatePrompt(scene: Scene, prompt: string): string {
  const parts = scene.objects.map((o) => ({ id: o.id, label: o.label, shape: o.shape, position: short(o.position), size: short(o.size), rotation: short(o.rotation), pivot: o.pivot, parent: o.parent }))
  return `THE MODEL: ${prompt}\n${scene.title}. ${scene.notes}\n\nTHE PARTS (position and rotation are in the frame of the parent, or of the world when parent is null):\n${JSON.stringify(parts)}`
}

/** The request to fix the motion: the last motion and the problems that verify found with it. */
export function animateFixPrompt(scene: Scene, prompt: string, last: Scene, problems: string): string {
  const motion = { spins: last.objects.flatMap((o) => (o.spin ? [{ part: o.id, spin: o.spin }] : [])), drives: last.drives, timeline: last.timeline }
  return `${animatePrompt(scene, prompt)}\n\nYOUR LAST MOTION:\n${JSON.stringify(motion)}\n\nTHE CHECKER OF THE VIEWER FOUND THESE PROBLEMS WITH IT. The time in each line is the clock where it happens.\n${problems}\n\nFix every problem: change the paths, the drives or the timing. Answer with the whole motion again.`
}

/** Read the motion for a scene: the scene with the spins, drives and timeline in place, checked by normalize. */
export function readAnimation(scene: Scene): Read<Scene> {
  return (v) => {
    if (v === null || typeof v !== 'object') return { ok: false, error: 'The answer is not a JSON object.' }
    const o = v as Record<string, unknown>
    const spins = new Map<number, unknown>()
    for (const raw of Array.isArray(o.spins) ? o.spins : []) {
      const r = raw as Record<string, unknown> | null
      const i = r && typeof r.part === 'string' ? partIndex(r.part, scene.objects) : -1
      if (i >= 0) spins.set(i, r?.spin)
    }
    const n = normalize({ ...scene, objects: scene.objects.map((p, i) => (spins.has(i) ? { ...p, spin: spins.get(i) } : p)), timeline: o.timeline, drives: o.drives })
    if (!n.ok) return n
    if (!n.scene.timeline || n.scene.timeline.length < 2) return { ok: false, error: 'The motion needs a timeline of 4 to 8 chapters, and its parts must be ids of the model.' }
    return { ok: true, value: n.scene }
  }
}
