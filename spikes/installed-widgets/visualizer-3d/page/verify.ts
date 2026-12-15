/**
 * verify walks the timeline of a scene and throws when the scene breaks a rule of the stage. It returns nothing when
 * the scene passes. Each problem names its part, the second part where there is one, and the time in seconds.
 *
 * The rules:
 * - Two solid parts do not overlap by more than 6 mm. A liquid, a part and its own parent, and a part whose base sits
 *   inside an open container do not count. A holder (clamp, rod or boss) against a conical flask does not count.
 * - No move ends with a part outside the frame: the box that the camera fits around the scene at load.
 * - A part that turns about its pour anchor pours into an open container.
 * - A carried part is not abandoned: the carrier stays visible, and after a drop the part keeps a support until the next carry.
 * - A fill is a number from 0 to 1.
 *
 * verify reads each part as its box before rotation, the same box the viewer gives the part.
 */
import * as THREE from './vendor/three.module.js'
import { ANCHOR_AT, type Anchor } from './anchors'
import { buildProfile, profileShape, STRETCH } from './profiles'
import { entriesOf, indexOf, loadDrives, loadTimeline, parentAt, valueAt, vessels, worldPose, type Part, type RigObj, type RigScene, type V3 } from './rig'

export interface VerifyObj extends RigObj { pivot?: Anchor | null; fill?: number | null; spin?: V3 | null }
export interface VerifyScene extends RigScene { objects: VerifyObj[]; links?: { from: V3; to: V3 }[] }

/** The overlap of two solid parts that the stage allows: 6 mm. */
const TOLERANCE = 0.006
const OPEN = new Set(['conical flask', 'beaker', 'bottle', 'vase', 'bowl', 'tube', 'watch glass'])
/** A holder: a part whose id or label holds the word clamp, rod or boss. A holder may grip a conical flask. */
const HOLDER = /\b(clamp|rod|boss)\b/i

interface Body extends Part { i: number; obj: VerifyObj }
interface Box { center: THREE.Vector3; axes: THREE.Vector3[]; half: number[]; aabb: THREE.Box3 }
interface Problem { t: number; text: string }

const natives = new Map<string, THREE.Vector3>()
/** The size of a profile shape before the viewer scales it. */
function native(shape: Parameters<typeof buildProfile>[0]) {
  const hit = natives.get(shape)
  if (hit) return hit
  const box = new THREE.Box3()
  for (const p of buildProfile(shape)) {
    p.geometry.computeBoundingBox()
    box.union((p.geometry.boundingBox as THREE.Box3).clone().translate(new THREE.Vector3(...p.at)))
    p.geometry.dispose()
  }
  const size = box.getSize(new THREE.Vector3())
  natives.set(shape, size)
  return size
}

/** The full extent of a part on X, Y and Z before rotation, as the viewer draws it. */
export function extentOf(o: VerifyObj): V3 {
  const [sx, sy, sz] = o.size
  const prof = profileShape(o.shape)
  if (prof && !STRETCH.has(prof)) {
    const n = native(prof)
    const k = Math.max(...o.size) / Math.max(n.x, n.y, n.z, 1e-6)
    return [n.x * k, n.y * k, n.z * k]
  }
  if (o.shape === 'plane') return [sx, Math.max(Math.min(sy, 0.02), 0.005), sz]
  return [sx, sy, sz]
}

const name = (o: VerifyObj, i: number) => o.id ?? o.label ?? `part ${i + 1} (${o.shape})`
const at = (t: number) => `${Math.round(t * 100) / 100} s`

/** The box of a part in the world at clock t. */
function boxAt(b: Body, t: number): Box {
  const pose = worldPose(b, t)
  const s = valueAt(b, 'scale', t) as V3
  const half = [0, 1, 2].map((k) => (b.scale.getComponent(k) * Math.abs(s[k] as number)) / 2)
  const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)].map((v) => v.applyQuaternion(pose.q))
  const aabb = new THREE.Box3()
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    aabb.expandByPoint(pose.pos.clone().addScaledVector(axes[0]!, x * half[0]!).addScaledVector(axes[1]!, y * half[1]!).addScaledVector(axes[2]!, z * half[2]!))
  }
  return { center: pose.pos, axes, half, aabb }
}

/** How deep two boxes overlap: the smallest overlap over the separating axes, or 0 when they do not touch. */
export function depth(a: Box, b: Box): number {
  const d = b.center.clone().sub(a.center)
  const axes = [...a.axes, ...b.axes]
  for (const u of a.axes) for (const v of b.axes) {
    const c = u.clone().cross(v)
    if (c.lengthSq() > 1e-10) axes.push(c.normalize())
  }
  let min = Infinity
  for (const l of axes) {
    const r = (box: Box) => box.axes.reduce((sum, ax, k) => sum + Math.abs(ax.dot(l)) * (box.half[k] as number), 0)
    const overlap = r(a) + r(b) - Math.abs(d.dot(l))
    if (overlap <= 0) return 0
    min = Math.min(min, overlap)
  }
  return min
}

/** True when the point is inside the box. */
const contains = (box: Box, p: THREE.Vector3) => {
  const d = p.clone().sub(box.center)
  return box.axes.every((ax, k) => Math.abs(d.dot(ax)) <= (box.half[k] as number) + 1e-9)
}
/** The bottom center of a box: the base anchor of the part. */
const baseOf = (box: Box) => box.center.clone().addScaledVector(box.axes[1] as THREE.Vector3, -(box.half[1] as number))

export function verify(s: VerifyScene): void {
  const problems: Problem[] = []
  const inner = vessels(s)
  const unit: V3 = [-0.5, -0.5, -0.5], unitMax: V3 = [0.5, 0.5, 0.5]
  const bodies: Body[] = s.objects.map((o, i) => {
    const pivot = o.pivot ? new THREE.Object3D() : null
    if (pivot && o.pivot) pivot.position.set(...ANCHOR_AT[o.pivot](unit, unitMax))
    const inside = inner.has(i)
    return {
      i, obj: o, pivot, parent: null, holds: [], tracks: new Map(), scale: new THREE.Vector3(...extentOf(o)),
      base: { position: inside ? [0, 0, 0] : o.position, rotation: inside ? [0, 0, 0] : o.rotation ?? [0, 0, 0], scale: [1, 1, 1], opacity: 1, visible: true, fill: o.fill ?? 1, spin: o.spin ?? [0, 0, 0] },
    }
  })
  s.objects.forEach((o, i) => {
    const b = bodies[i] as Body, v = inner.get(i)
    const p = v !== undefined ? bodies[v] : o.parent ? bodies[indexOf(s.objects, o.parent)] : undefined
    if (p && p !== b) b.parent = p
  })
  // The viewer lifts a free part whose bottom is under the floor.
  for (const b of bodies) {
    if (b.parent) continue
    const low = boxAt(b, 0).aabb.min.y
    if (low < 0) b.base.position = [(b.base.position as V3)[0], (b.base.position as V3)[1] - low, (b.base.position as V3)[2]]
  }

  // The frame: the box that the camera fits at load, before the timeline runs.
  const frame = new THREE.Box3()
  for (const b of bodies) frame.union(boxAt(b, 0).aabb)
  for (const l of s.links ?? []) frame.expandByPoint(new THREE.Vector3(...l.from)).expandByPoint(new THREE.Vector3(...l.to))
  frame.min.y = Math.min(frame.min.y, 0)
  frame.expandByScalar(TOLERANCE)

  const entries = entriesOf(s)
  loadDrives(s, bodies)
  loadTimeline(s, bodies, entries)

  s.objects.forEach((o, i) => {
    if (o.fill !== null && o.fill !== undefined && (o.fill < 0 || o.fill > 1)) problems.push({ t: 0, text: `${name(o, i)} has fill ${o.fill}, outside 0..1, at ${at(0)}` })
  })
  for (const e of entries) for (const act of e.actions) {
    if (act.prop !== 'fill') continue
    const i = indexOf(s.objects, act.part), o = s.objects[i]
    if (!o) continue
    for (const v of [act.from, act.to]) {
      if (typeof v === 'number' && (v < 0 || v > 1)) problems.push({ t: e.t0, text: `${name(o, i)} has a fill key ${v}, outside 0..1, at ${at(e.t0)}` })
    }
  }

  // A scene that moves with no timeline plays a loop of 12 s in the viewer: check that loop.
  const moves = bodies.some((b) => (b.drives?.length ?? 0) > 0 || (b.base.spin as V3).some((x) => x !== 0))
  const end = entries.length > 0 ? entries.reduce((m, e) => Math.max(m, e.t1), 0) : moves ? 12 : 0
  const times = new Set<number>([0, end])
  for (const e of entries) { times.add(e.t0); times.add(e.t1) }
  const step = Math.max(0.1, end / 100)
  for (let t = step; t < end; t += step) times.add(Math.round(t * 1000) / 1000)
  const shown = (b: Body, t: number) => valueAt(b, 'visible', t) === true && (valueAt(b, 'opacity', t) as number) > 0.001 && (valueAt(b, 'scale', t) as V3).every((x) => Math.abs(x) > 1e-3)
  const solid = (b: Body) => b.obj.material !== 'liquid'
  const carrierAt = (b: Body, t: number) => {
    let last: Body | null = null
    for (const h of b.holds) if (h.t <= t) last = h.parent
    return last
  }
  // A target: where a move ends. A part checks the frame at the end of each position track, its own or a carrier's.
  const targets = new Set<number>()
  for (const b of bodies) for (const tr of b.tracks.get('position') ?? []) if (!tr.hold) targets.add(tr.t1)
  for (const t of targets) times.add(t)
  const seen = new Set<string>()
  const once = (key: string, p: Problem) => { if (!seen.has(key)) { seen.add(key); problems.push(p) } }

  for (const t of [...times].sort((a, b) => a - b)) {
    const live = bodies.filter((b) => shown(b, t))
    const boxes = new Map(live.map((b) => [b, boxAt(b, t)]))
    for (const b of live) {
      const box = boxes.get(b) as Box
      if (targets.has(t) && !frame.containsBox(box.aabb)) once(`frame|${b.i}`, { t, text: `${name(b.obj, b.i)} has a target outside the frame at ${at(t)}` })
      const carrier = carrierAt(b, t)
      if (carrier && parentAt(b, t) === carrier && !shown(carrier, t)) once(`gone|${b.i}`, { t, text: `${name(carrier.obj, carrier.i)} disappears while it carries ${name(b.obj, b.i)} at ${at(t)}` })
    }
    for (let x = 0; x < live.length; x++) for (let y = x + 1; y < live.length; y++) {
      const a = live[x] as Body, b = live[y] as Body
      if (!solid(a) || !solid(b) || parentAt(a, t) === b || parentAt(b, t) === a || grips(a, b) || joined(a, b, t)) continue
      const ba = boxes.get(a) as Box, bb = boxes.get(b) as Box
      if (!ba.aabb.intersectsBox(bb.aabb)) continue
      if ((OPEN.has(a.obj.shape) && contains(ba, baseOf(bb))) || (OPEN.has(b.obj.shape) && contains(bb, baseOf(ba)))) continue
      const d = depth(ba, bb)
      if (d > TOLERANCE) once(`hit|${a.i}|${b.i}`, { t, text: `${name(a.obj, a.i)} and ${name(b.obj, b.i)} overlap by ${Math.round(d * 1000)} mm at ${at(t)}` })
    }
  }

  // A pour: a turn of a part about its pour anchor. At the end of the turn, the lip must be over an open container.
  for (const b of bodies) {
    if (b.obj.pivot !== 'pour') continue
    for (const tr of b.tracks.get('rotation') ?? []) {
      if (tr.hold) continue
      const t = tr.t1
      const lip = (b.pivot as THREE.Object3D).position.clone().multiply(b.scale).applyQuaternion(worldPose(b, t).q).add(worldPose(b, t).pos)
      const under = (o: Body) => o !== b && solid(o) && shown(o, t) && !isWithin(o, b, t)
      let best: Body | null = null, top = -Infinity
      for (const o of bodies.filter(under)) {
        const box = boxAt(o, t).aabb
        if (lip.x < box.min.x || lip.x > box.max.x || lip.z < box.min.z || lip.z > box.max.z || box.max.y > lip.y + TOLERANCE) continue
        if (box.max.y > top) { top = box.max.y; best = o }
      }
      if (!best || !OPEN.has(best.obj.shape)) problems.push({ t, text: `${name(b.obj, b.i)} pours into ${best ? `${name(best.obj, best.i)}, not a container,` : 'the floor'} at ${at(t)}` })
    }
  }

  // A drop: from the drop until the next carry, the part rests on the floor or on a part, or sits in an open container.
  const samples = [...times].sort((x, y) => x - y)
  for (const b of bodies) {
    let carrier: Body | null = null
    b.holds.forEach((h, k) => {
      if (h.parent) { carrier = h.parent; return }
      if (!carrier) return
      const from = carrier
      carrier = null
      const until = b.holds[k + 1]?.t ?? Infinity
      for (const t of [h.t, ...samples.filter((x) => x > h.t && x < until)]) {
        if (!shown(b, t)) continue
        const box = boxAt(b, t), low = box.aabb.min.y, c = box.center
        const rests = low <= TOLERANCE || bodies.some((o) => {
          if (o === b || !shown(o, t) || isWithin(o, b, t)) return false
          const ob = boxAt(o, t)
          if (OPEN.has(o.obj.shape) && contains(ob, baseOf(box))) return true
          return c.x >= ob.aabb.min.x && c.x <= ob.aabb.max.x && c.z >= ob.aabb.min.z && c.z <= ob.aabb.max.z && Math.abs(ob.aabb.max.y - low) <= TOLERANCE
        })
        if (!rests) { problems.push({ t, text: `${name(from.obj, from.i)} leaves ${name(b.obj, b.i)} with nothing under it at ${at(t)}` }); break }
      }
    })
  }

  if (problems.length === 0) return
  problems.sort((a, b) => a.t - b.t)
  throw new Error(`The scene fails verify:\n${problems.map((p) => `- ${p.text}`).join('\n')}`)
}

/** True when one part is a holder and the other a conical flask, in either order. Every other pair keeps the 6 mm rule. */
function grips(a: Body, b: Body): boolean {
  const holder = (x: Body) => HOLDER.test(`${x.obj.id ?? ''} ${x.obj.label ?? ''}`)
  const flask = (x: Body) => x.obj.shape === 'conical flask'
  return (holder(a) && flask(b)) || (holder(b) && flask(a))
}

/**
 * True when a drive joins the two parts at clock t: one drives the other or hangs from it, or one driver drives both at
 * the same ratio and phase.
 * Such parts meet at a joint, as a connecting rod meets its crank pin and its piston, so their boxes may overlap.
 */
function joined(a: Body, b: Body, t: number): boolean {
  const da = a.drives ?? [], db = b.drives ?? []
  // A part on the driver counts as the driver: a rod meets the crank pin, a child of the crankshaft.
  if (da.some((d) => isWithin(b, d.by as Body, t)) || db.some((d) => isWithin(a, d.by as Body, t))) return true
  return da.some((x) => db.some((y) => x.by === y.by && x.spec.ratio === y.spec.ratio && x.spec.phase === y.spec.phase))
}

/** True when part o is part b or hangs from it at clock t. */
function isWithin(o: Body, b: Body, t: number): boolean {
  for (let p: Body | null = o, n = 0; p && n < 64; p = parentAt(p, t), n++) if (p === b) return true
  return false
}

/** The answer to a check of setScene. debug: the scene shows although it failed. */
export interface Verdict { ok: boolean; error: string; debug: boolean }

/**
 * Run verify for a check of setScene. With enforce true, a failure refuses the scene. With enforce false (window.VERIFY
 * is false), the scene shows anyway and each failure goes to the console as a warning.
 */
export function judge(scene: VerifyScene, enforce: boolean): Verdict {
  try {
    verify(scene)
    return { ok: true, error: '', debug: !enforce }
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 3000)
    if (!enforce) console.warn(`[visualizer-3d] window.VERIFY is false, so the scene shows anyway.\n${error}`)
    return { ok: false, error, debug: !enforce }
  }
}

/** window.VERIFY = false in the console turns on debug mode. Any other value, or none, keeps verify on. */
export const enforced = (): boolean => (globalThis as { VERIFY?: unknown }).VERIFY !== false
