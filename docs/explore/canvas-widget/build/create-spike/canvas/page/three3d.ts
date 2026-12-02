/** Build three.js meshes from the expanded parts, and measure them with three-mesh-bvh. */
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'

export type Vec3 = [number, number, number]
export interface Placed {
  id: string
  shape: 'box' | 'cylinder' | 'cone' | 'capsule' | 'sphere' | 'torus' | 'rod'
  color?: string
  opacity?: number
  size?: Vec3
  pos?: Vec3
  rot?: Vec3
  r?: number
  rTop?: number
  h?: number
  tube?: number
  axis?: 'x' | 'y' | 'z'
  from?: Vec3
  to?: Vec3
}

const DEG = Math.PI / 180

function orient(geometry: THREE.BufferGeometry, axis: 'x' | 'y' | 'z' | undefined, base: 'y' | 'z'): void {
  const want = axis ?? 'y'
  if (base === 'y') {
    if (want === 'x') geometry.rotateZ(-Math.PI / 2)
    else if (want === 'z') geometry.rotateX(Math.PI / 2)
  } else {
    // The torus of three.js has its hole axis on z.
    if (want === 'y') geometry.rotateX(Math.PI / 2)
    else if (want === 'x') geometry.rotateY(Math.PI / 2)
  }
}

export function geometryOf(p: Placed): THREE.BufferGeometry {
  switch (p.shape) {
    case 'box': { const s = p.size ?? [1, 1, 1]; return new THREE.BoxGeometry(s[0], s[1], s[2]) }
    case 'cylinder': { const g = new THREE.CylinderGeometry(p.rTop ?? p.r ?? 1, p.r ?? 1, p.h ?? 1, 48); orient(g, p.axis, 'y'); return g }
    case 'cone': { const g = new THREE.ConeGeometry(p.r ?? 1, p.h ?? 1, 48); orient(g, p.axis, 'y'); return g }
    case 'capsule': { const g = new THREE.CapsuleGeometry(p.r ?? 1, p.h ?? 1, 12, 32); orient(g, p.axis, 'y'); return g }
    case 'sphere': return new THREE.SphereGeometry(p.r ?? 1, 48, 32)
    case 'torus': { const g = new THREE.TorusGeometry(p.r ?? 1, p.tube ?? 0.1, 24, 64); orient(g, p.axis, 'z'); return g }
    case 'rod': {
      const from = new THREE.Vector3(...(p.from ?? [0, 0, 0])), to = new THREE.Vector3(...(p.to ?? [0, 1, 0]))
      return new THREE.CylinderGeometry(p.r ?? 0.01, p.r ?? 0.01, Math.max(from.distanceTo(to), 1e-9), 24)
    }
  }
}

export function placeMatrix(p: Placed): THREE.Matrix4 {
  const m = new THREE.Matrix4()
  if (p.shape === 'rod') {
    const from = new THREE.Vector3(...(p.from ?? [0, 0, 0])), to = new THREE.Vector3(...(p.to ?? [0, 1, 0]))
    const dir = to.clone().sub(from).normalize()
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.lengthSq() > 0 ? dir : new THREE.Vector3(0, 1, 0))
    return m.compose(from.clone().add(to).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))
  }
  const rot = p.rot ?? [0, 0, 0]
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG, 'XYZ'))
  return m.compose(new THREE.Vector3(...(p.pos ?? [0, 0, 0])), q, new THREE.Vector3(1, 1, 1))
}

const round = (n: number): number => Math.round(n * 1e5) / 1e5
const r3 = (v: THREE.Vector3): Vec3 => [round(v.x), round(v.y), round(v.z)]

/** The measure report of the contract: precise boxes, on_ground, floating groups, touching. */
export function measure(parts: Placed[], units: 'm' | 'cm' | 'mm') {
  const started = performance.now()
  const eps = units === 'm' ? 1e-4 : units === 'cm' ? 1e-2 : 0.1
  const items = parts.map((p) => {
    const geometry = geometryOf(p)
    const matrix = placeMatrix(p)
    const world = geometry.clone().applyMatrix4(matrix)
    world.computeBoundingBox()
    const box = world.boundingBox ?? new THREE.Box3()
    world.dispose()
    return { p, geometry, matrix, inverse: matrix.clone().invert(), bvh: new MeshBVH(geometry), box }
  })
  const n = items.length
  const dist: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(Infinity))
  const touching: Record<string, string[]> = {}
  const contacts: { a: string, b: string, kind: 'intersect' | 'contact' }[] = []
  const toB = new THREE.Matrix4()
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = items[i]!, b = items[j]!
    // geometryToBvh: from the frame of b to the frame of a.
    toB.multiplyMatrices(a.inverse, b.matrix)
    // Only the pairs whose boxes meet can touch. The contact test stops at the tolerance (maxThreshold), so a far pair
    // costs little. A distance left as NaN is computed later, only when a floating group needs it.
    let d = NaN
    let kind: 'intersect' | 'contact' | null = null
    if (a.box.clone().expandByScalar(eps).intersectsBox(b.box)) {
      if (a.bvh.intersectsGeometry(b.geometry, toB)) { d = 0; kind = 'intersect' } else {
        const hit = a.bvh.closestPointToGeometry(b.geometry, toB, undefined, undefined, 0, eps * 2)
        if (hit !== null && hit.distance <= eps) { d = hit.distance; kind = 'contact' }
      }
    }
    dist[i]![j] = d; dist[j]![i] = d
    if (kind !== null) {
      contacts.push({ a: a.p.id, b: b.p.id, kind })
      ;(touching[a.p.id] ??= []).push(b.p.id)
      ;(touching[b.p.id] ??= []).push(a.p.id)
    }
  }
  const onGround = items.filter((it) => Math.abs(it.box.min.y) <= eps).map((it) => it.p.id)
  const belowGround = items.filter((it) => it.box.min.y < -eps).map((it) => ({ id: it.p.id, depth: round(-it.box.min.y) }))
  // Connected groups over touching.
  const group = new Array<number>(n).fill(-1)
  let g = 0
  for (let i = 0; i < n; i++) {
    if (group[i] !== -1) continue
    const stack = [i]; group[i] = g
    while (stack.length > 0) {
      const k = stack.pop()!
      for (const other of touching[items[k]!.p.id] ?? []) {
        const m = items.findIndex((x) => x.p.id === other)
        if (group[m] === -1) { group[m] = g; stack.push(m) }
      }
    }
    g++
  }
  const floating: { parts: string[], nearest: { from: string, to: string, gap: number } | null, above_ground: number }[] = []
  for (let k = 0; k < g; k++) {
    const members = items.map((_, i) => i).filter((i) => group[i] === k)
    if (members.some((i) => items[i]!.box.min.y <= eps)) continue
    let best: { from: string, to: string, gap: number } | null = null
    for (const i of members) for (let j = 0; j < n; j++) {
      if (group[j] === k) continue
      let d = dist[i]![j]!
      if (Number.isNaN(d)) {
        const a = items[i]!, b = items[j]!
        d = a.bvh.closestPointToGeometry(b.geometry, new THREE.Matrix4().multiplyMatrices(a.inverse, b.matrix))?.distance ?? Infinity
        dist[i]![j] = d; dist[j]![i] = d
      }
      if (best === null || d < best.gap) best = { from: items[i]!.p.id, to: items[j]!.p.id, gap: round(d) }
    }
    floating.push({ parts: members.map((i) => items[i]!.p.id), nearest: best, above_ground: round(Math.min(...members.map((i) => items[i]!.box.min.y))) })
  }
  for (const it of items) { it.geometry.dispose() }
  return {
    on_ground: onGround,
    below_ground: belowGround,
    floating_groups: floating,
    touching,
    contacts,
    parts: items.map((it) => ({ id: it.p.id, min: r3(it.box.min), max: r3(it.box.max) })),
    tolerance: eps,
    method: 'three-mesh-bvh intersectsGeometry + closestPointToGeometry on tessellated meshes',
    ms: Math.round(performance.now() - started),
    agent: typeof navigator === 'undefined' ? 'node' : navigator.userAgent,
  }
}
