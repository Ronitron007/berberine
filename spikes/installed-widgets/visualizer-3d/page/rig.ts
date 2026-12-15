/**
 * The timeline rig: the value of each property of a part at a clock time, and the parent that holds the part then.
 * Each answer is a function of the clock alone, so a scrub in either direction gives the same pose. That holds for
 * spin too: the angle of a spinning part is the integral of its rate up to the clock, not a sum of frame steps. A drive
 * moves a part from the angle of another part, as a crank moves a piston, so a mechanism stays in step at any clock.
 *
 * A part with a parent keeps its position and rotation in the frame of that parent: the center and the turn of the
 * parent, without its size or its scale. A carry or a drop changes the parent at one time. At that time the rig
 * converts the position and rotation of the part into the new frame, so the part does not move on screen.
 */
import * as THREE from './vendor/three.module.js'
import { centerOf, placeOf } from './anchors'

export type V3 = [number, number, number]
export type Value = V3 | number | string | boolean
/** `hold` marks the step that a carry or a drop puts in a track. */
export interface Track { prop: string; from: Value | null; to: Value; ease: string; t0: number; t1: number; hold?: true }
/** From time t on, parent holds the part. A null parent is a drop: the part is in the world frame again. */
export interface Hold<P> { t: number; parent: P | null }
export interface Part {
  base: Record<string, Value>
  tracks: Map<string, Track[]>
  /** The scale that gives the part its size. */
  scale: THREE.Vector3
  /** The anchor the part turns about, or null for its center. */
  pivot: THREE.Object3D | null
  /** The parent at the start of the timeline. */
  parent: this | null
  /** The carries and the drops, in time order. */
  holds: Hold<this>[]
  /** The drives that move this part from the angle of another part. */
  drives?: DriveOf<this>[]
}

export const DRIVE_KINDS = ['turn', 'crank', 'rod', 'cam', 'wave', 'swing'] as const
/**
 * A drive as the scene gives it. The driving angle is ratio × the angle of `by` about its axis + phase, in degrees.
 * dir and about are in the frame of the parent of the part. See SYSTEM_PROMPT in src/scene.ts for each kind.
 */
export interface RigDrive { part: string; by: string; axis: string; kind: string; ratio: number; phase: number; dir: V3 | null; about: V3 | null; rod: number | null; amount: number | null }
export interface DriveOf<P> { by: P; k: 0 | 1 | 2; spec: RigDrive }
/** What the drives of a part add to its pose at one clock: a turn in the parent frame and a move. */
export interface Offset { q: THREE.Quaternion; pos: THREE.Vector3 }
/** A center and a turn, without size. */
export interface Pose { pos: THREE.Vector3; q: THREE.Quaternion }

const EASE: Record<string, (k: number) => number> = {
  linear: (k) => k,
  in: (k) => k * k * k,
  out: (k) => 1 - (1 - k) ** 3,
  'in-out': (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2),
}

function mix(a: Value, b: Value, k: number): Value {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * k
  if (Array.isArray(a) && Array.isArray(b)) return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
  if (typeof a === 'string' && typeof b === 'string' && a.startsWith('#') && b.startsWith('#')) return '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()
  return k > 0 ? b : a
}

const DEG = Math.PI / 180
/** Rotation in degrees, first around X, then Y, then Z: the Euler order ZYX of three.js. */
export const euler = (r: V3) => new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, 'ZYX')

/**
 * The value of one property of a part at clock c. Before its first action a part holds that action's start.
 * With strict, an action that starts at c does not count yet: the value just before c.
 */
export function valueAt(a: Part, prop: string, c: number, strict = false): Value {
  const base = a.base[prop] as Value
  const list = a.tracks.get(prop)
  if (!list) return base
  let cur = base, out = base
  for (let j = 0; j < list.length; j++) {
    const tr = list[j] as Track
    const start = tr.from ?? cur
    if (strict ? c <= tr.t0 : c < tr.t0) { if (j === 0) out = start; break }
    const k = tr.t1 > tr.t0 ? Math.min(1, (c - tr.t0) / (tr.t1 - tr.t0)) : 1
    out = mix(start, tr.to, (EASE[tr.ease] ?? EASE['in-out'] as (k: number) => number)(k))
    cur = tr.to
  }
  return out
}

/** The parent that holds a part at clock c. With strict, a carry or a drop at c does not count yet. */
export function parentAt<P extends Part>(a: P, c: number, strict = false): P | null {
  let p = a.parent
  for (const h of a.holds) {
    if (strict ? h.t >= c : h.t > c) break
    p = h.parent
  }
  return p
}

const add3 = (out: V3, a: V3, b: V3, dt: number) => { for (let k = 0; k < 3; k++) out[k] = (out[k] as number) + ((a[k] as number) + (b[k] as number)) / 2 * dt }

/**
 * The angle in degrees that spin turns a part through from clock 0 to c: the integral of its rate. The rate starts at
 * base.spin. A spin action ramps the rate linearly from t0 to t1, then the rate holds. The ease of a spin action does not count.
 */
export function spinAngle(a: Part, c: number): V3 {
  const out: V3 = [0, 0, 0]
  let rate = (a.base.spin as V3 | undefined) ?? [0, 0, 0]
  let t = 0
  for (const tr of a.tracks.get('spin') ?? []) {
    if (c <= tr.t0) break
    add3(out, rate, rate, tr.t0 - t)
    const start = (tr.from as V3 | null) ?? rate, to = tr.to as V3
    if (tr.t1 > tr.t0) {
      const end = Math.min(c, tr.t1), k = (end - tr.t0) / (tr.t1 - tr.t0)
      add3(out, start, [start[0] + (to[0] - start[0]) * k, start[1] + (to[1] - start[1]) * k, start[2] + (to[2] - start[2]) * k], end - tr.t0)
      if (c < tr.t1) return out
    }
    rate = to
    t = Math.max(t, tr.t1)
  }
  add3(out, rate, rate, Math.max(0, c - t))
  return out
}

/** The index of the largest component of v, and its sign. */
const major = (v: V3): { k: 0 | 1 | 2; sign: number } => {
  const k = Math.abs(v[0]) >= Math.abs(v[1]) && Math.abs(v[0]) >= Math.abs(v[2]) ? 0 : Math.abs(v[1]) >= Math.abs(v[2]) ? 1 : 2
  return { k, sign: Math.sign(v[k]) || 1 }
}

/** The angle of a part about axis k at clock c, in degrees: its rotation, its spin, and the turn drives about that axis. */
export function angleOf(a: Part, k: 0 | 1 | 2, c: number, depth = 0): number {
  let deg = ((valueAt(a, 'rotation', c) as V3)[k] as number) + (spinAngle(a, c)[k] as number)
  if (depth > 6) return deg
  for (const d of a.drives ?? []) {
    if (d.spec.kind !== 'turn' || !d.spec.about) continue
    const m = major(d.spec.about)
    if (m.k === k) deg += m.sign * drivingAngle(d, c, depth + 1)
  }
  return deg
}

/** The driving angle of a drive at clock c, in degrees. */
export function drivingAngle(d: DriveOf<Part>, c: number, depth = 0): number {
  return d.spec.ratio * angleOf(d.by, d.k, c, depth) + d.spec.phase
}

const unit = (v: V3 | null, d: V3) => { const u = new THREE.Vector3(...(v ?? d)); return u.lengthSq() > 1e-12 ? u.normalize() : new THREE.Vector3(...d) }

/** What the drives of a part add to its pose at clock c, or null for a part with no drive. */
export function driveOffset(a: Part, c: number): Offset | null {
  if (!a.drives || a.drives.length === 0) return null
  const out: Offset = { q: new THREE.Quaternion(), pos: new THREE.Vector3() }
  for (const d of a.drives) {
    const th = drivingAngle(d, c) * DEG
    const s = d.spec, dir = new THREE.Vector3(...(s.dir ?? [0, 1, 0]))
    const r = dir.length(), u = unit(s.dir, [0, 1, 0]), about = unit(s.about, [0, 0, 1])
    const L = Math.max(s.rod ?? 3 * r, r * 1.01)
    const reach = Math.sqrt(Math.max(0, L * L - r * r * Math.sin(th) ** 2))
    switch (s.kind) {
      case 'turn': out.q.premultiply(new THREE.Quaternion().setFromAxisAngle(about, th)); break
      case 'swing': out.q.premultiply(new THREE.Quaternion().setFromAxisAngle(about, (s.amount ?? 15) * DEG * Math.sin(th))); break
      case 'wave': out.pos.addScaledVector(dir, Math.sin(th)); break
      // A valve: open while the driving angle is in its first quarter turn, closed for the rest.
      case 'cam': { const a = ((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); if (a < Math.PI / 2) out.pos.addScaledVector(dir, Math.sin(2 * a) ** 2); break }
      // A piston: at angle 0 it is at the top of its stroke, the place the scene gives it.
      case 'crank': out.pos.addScaledVector(u, r * Math.cos(th) + reach - r - L); break
      case 'rod': {
        // The rod joins the crank pin to the piston pin. Its center at angle 0 is r + L/2 along u from the crank center.
        const side = about.clone().cross(u)
        if (side.lengthSq() < 1e-12) break
        side.normalize()
        const pin = u.clone().multiplyScalar(r * Math.cos(th)).addScaledVector(side, r * Math.sin(th))
        const piston = u.clone().multiplyScalar(r * Math.cos(th) + reach)
        out.pos.add(pin.add(piston).multiplyScalar(0.5).addScaledVector(u, -(r + L / 2)))
        out.q.premultiply(new THREE.Quaternion().setFromAxisAngle(about, Math.atan2(-r * Math.sin(th), reach)))
        break
      }
    }
  }
  return out
}

/** Give each part its drives, from the drives of the scene. A drive that names a part that does not exist is dropped. */
export function loadDrives<P extends Part>(s: RigScene, parts: readonly P[]) {
  for (const p of parts) p.drives = []
  for (const spec of s.drives ?? []) {
    const a = parts[indexOf(s.objects, spec.part)], by = parts[indexOf(s.objects, spec.by)]
    if (!a || !by || a === by) continue
    const k = spec.axis === 'x' ? 0 : spec.axis === 'z' ? 2 : 1
    ;(a.drives as DriveOf<P>[]).push({ by, k, spec })
  }
}

/** The vector from the center of a part to its pivot, at the timeline scale s on top of its size. */
function armOf(a: Part, s: V3): THREE.Vector3 {
  return a.pivot ? a.pivot.position.clone().multiply(a.scale).multiply(new THREE.Vector3(...s)) : new THREE.Vector3()
}

/** The pose of a part in the frame of its parent at clock c: the timeline, the spin and the drives, with no motion. */
export function localPose(a: Part, c: number, strict = false): Pose {
  const rot = valueAt(a, 'rotation', c, strict) as V3, spun = spinAngle(a, c)
  const q = new THREE.Quaternion().setFromEuler(euler([rot[0] + spun[0], rot[1] + spun[1], rot[2] + spun[2]]))
  const off = driveOffset(a, c)
  if (off) q.premultiply(off.q)
  const place = new THREE.Vector3(...(valueAt(a, 'position', c, strict) as V3))
  const pos = centerOf(place, q, armOf(a, valueAt(a, 'scale', c, strict) as V3))
  return { pos: off ? pos.add(off.pos) : pos, q }
}

/** The pose of a part in the world at clock c. A loop of parents stops at the part that closes it. */
export function worldPose<P extends Part>(a: P, c: number, strict = false, seen = new Set<Part>()): Pose {
  const local = localPose(a, c, strict)
  const p = parentAt(a, c, strict)
  seen.add(a)
  if (!p || seen.has(p)) return local
  return compose(worldPose(p, c, strict, seen), local)
}

/** A pose given in the frame of `parent`, as a pose in the world. */
export function compose(parent: Pose, local: Pose): Pose {
  return { pos: local.pos.clone().applyQuaternion(parent.q).add(parent.pos), q: parent.q.clone().multiply(local.q) }
}

/** A pose in the world, as a pose in the frame of `parent`. */
export function relative(parent: Pose, world: Pose): Pose {
  const inverse = parent.q.clone().invert()
  return { pos: world.pos.clone().sub(parent.pos).applyQuaternion(inverse), q: inverse.clone().multiply(world.q) }
}

/**
 * Carry (a parent) or drop (null) a part at time t. The position and rotation of the part become values in the frame
 * of the new parent from t on, so the part stays where it is at t. A move of the part that still runs at t ends there.
 */
export function hold<P extends Part>(a: P, t: number, parent: P | null) {
  const world = worldPose(a, t, true)
  const frame = parent ? relative(worldPose(parent, t, true), world) : world
  const place = placeOf(frame.pos, frame.q, armOf(a, valueAt(a, 'scale', t, true) as V3))
  const r = new THREE.Euler().setFromQuaternion(frame.q, 'ZYX')
  // localPose adds the spin of the part on top of the rotation track, so the track keeps the turn without that spin.
  const spun = spinAngle(a, t)
  const now: Record<string, V3> = { position: [place.x, place.y, place.z], rotation: [r.x / DEG - spun[0], r.y / DEG - spun[1], r.z / DEG - spun[2]] }
  for (const prop of ['position', 'rotation']) {
    const list = a.tracks.get(prop) ?? []
    const at = list.findIndex((tr) => tr.t0 >= t)
    // from is the value just before t, so a part whose first action is this one holds that value before t.
    list.splice(at < 0 ? list.length : at, 0, { prop, from: valueAt(a, prop, t, true), to: now[prop] as V3, ease: 'linear', t0: t, t1: t, hold: true })
    a.tracks.set(prop, list)
  }
  const at = a.holds.findIndex((h) => h.t > t)
  a.holds.splice(at < 0 ? a.holds.length : at, 0, { t, parent })
}

/** The scene as the rig reads it. */
export interface RigObj { id?: string | null; label: string | null; shape: string; position: V3; size: V3; rotation: V3 | null; material?: string | null; parent?: string | null; step?: number | null }
export interface RigAction { part: string; prop: string; from: Value | null; to: Value; ease: string }
export interface RigEntry { t0: number; t1: number; caption: string | null; precaution: string | null; actions: RigAction[] }
export interface RigScene { objects: RigObj[]; steps?: string[] | null; timeline?: RigEntry[] | null; drives?: RigDrive[] | null }

/** The timeline of a scene, or one made from its steps: each step grows its parts in, 3 seconds apart. */
export function entriesOf(s: RigScene): RigEntry[] {
  if (s.timeline && s.timeline.length > 0) return s.timeline
  if (!s.steps || s.steps.length === 0) return []
  return s.steps.map((caption, i) => ({
    t0: i * 3, t1: i * 3 + 0.8, caption, precaution: null,
    actions: s.objects.flatMap((o, j) => (o.step === i + 1 ? [{ part: `#${j}`, prop: 'scale', from: 0.001, to: 1, ease: 'out' }] : [])),
  }))
}

/** The index of a part by its id, else by its label, ignoring case, or -1. A name "#i" is the part at index i. */
export function indexOf(objects: readonly RigObj[], name: string): number {
  if (name.startsWith('#')) return Number(name.slice(1))
  const n = name.trim().toLowerCase()
  const i = objects.findIndex((o) => o.id?.toLowerCase() === n)
  return i >= 0 ? i : objects.findIndex((o) => o.label?.toLowerCase() === n)
}

/**
 * Each liquid with no parent that has the shape, position, size and rotation of a part that is not a liquid becomes
 * a child of that part, so it moves with its container. A liquid that the timeline moves, turns, carries or drops stays free.
 * The map goes from the index of the liquid to the index of its container.
 */
export function vessels(s: RigScene): Map<number, number> {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const moved = new Set<string>()
  for (const e of s.timeline ?? []) for (const act of e.actions) {
    if (['position', 'rotation', 'carry', 'drop'].includes(act.prop)) moved.add(act.part.trim().toLowerCase())
  }
  const out = new Map<number, number>()
  s.objects.forEach((o, i) => {
    if (o.material !== 'liquid' || o.parent) return
    if ((o.id && moved.has(o.id.toLowerCase())) || (o.label && moved.has(o.label.toLowerCase()))) return
    const j = s.objects.findIndex((c) => c.material !== 'liquid' && c.shape === o.shape && same(c.position, o.position) && same(c.size, o.size) && same(c.rotation ?? null, o.rotation ?? null))
    if (j >= 0) out.set(i, j)
  })
  return out
}

/** Put the actions of the entries into the tracks of the parts, then the carries and the drops in time order. */
export function loadTimeline<P extends Part>(s: RigScene, parts: readonly P[], entries: readonly RigEntry[]) {
  const holds: { a: P; t: number; parent: P | null }[] = []
  const find = (name: string) => parts[indexOf(s.objects, name)]
  for (const e of entries) for (const act of e.actions) {
    const a = find(act.part)
    if (!a) continue
    if (act.prop === 'carry' || act.prop === 'drop') {
      const parent = act.prop === 'carry' ? find(String(act.to)) : null
      if (parent !== undefined && parent !== a) holds.push({ a, t: e.t0, parent })
      continue
    }
    const from = typeof act.from === 'number' && act.prop === 'scale' ? [act.from, act.from, act.from] as V3 : act.from
    const to = typeof act.to === 'number' && act.prop === 'scale' ? [act.to, act.to, act.to] as V3 : act.to
    const list = a.tracks.get(act.prop) ?? []
    list.push({ prop: act.prop, from, to, ease: act.ease, t0: e.t0, t1: e.t1 })
    a.tracks.set(act.prop, list)
  }
  // Each carry and drop reads the poses just before its time, so it runs after every track is in place.
  for (const h of holds) hold(h.a, h.t, h.parent)
}

/**
 * The scene with its timeline stretched so that the last key lands at `seconds`. Every t0 and t1 is multiplied by the
 * same factor, seconds / the last t1, so the keys keep their proportions. Nothing else changes. A scene with no
 * timeline, or a last key at 0, comes back unchanged.
 */
export function retime<S extends RigScene>(s: S, seconds: number): S {
  const last = (s.timeline ?? []).reduce((m, e) => Math.max(m, e.t1), 0)
  if (!s.timeline || last <= 0 || !(seconds > 0)) return s
  const k = seconds / last
  const at = (t: number) => Math.round(t * k * 1e6) / 1e6
  return { ...s, timeline: s.timeline.map((e) => ({ ...e, t0: at(e.t0), t1: at(e.t1) })) }
}
