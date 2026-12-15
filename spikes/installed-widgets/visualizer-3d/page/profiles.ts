/**
 * Shapes built from a side profile. A profile is a list of [radius, height] points in meters, and `revolve` turns it
 * around the Y axis. The builders keep real proportions: the viewer scales each one uniformly so its largest dimension
 * equals the largest dimension the scene gives, and it never stretches a shape on one axis.
 */
import * as THREE from './vendor/three.module.js'

export type Profile = readonly (readonly [number, number])[]

export const PROFILE_SHAPES = ['conical flask', 'bowl', 'thermometer', 'pipette', 'watch glass', 'stir bar', 'beaker', 'bottle', 'vase', 'tube'] as const
/** Shapes that stretch to the size on each axis, where the others keep their proportions. */
export const STRETCH = new Set<string>(['tube'])
export type ProfileShape = (typeof PROFILE_SHAPES)[number]

/** A closed shell with a 2 mm wall: outer surface up to the rim, then the inner surface back down. */
export const FLASK: Profile = [
  [0, 0], [0.048, 0], [0.05, 0.004], [0.05, 0.12], [0.02, 0.15], [0.014, 0.16],
  [0.014, 0.185], [0.017, 0.187], [0.017, 0.19], [0.013, 0.19], [0.012, 0.16],
  [0.046, 0.12], [0.046, 0.006], [0, 0.006], [0, 0],
]

/** An open beaker with a 2 mm wall and a lip. */
export const BEAKER: Profile = [[0, 0], [0.04, 0], [0.042, 0.003], [0.042, 0.11], [0.045, 0.112], [0.045, 0.114], [0.04, 0.114], [0.04, 0.004], [0, 0.004]]
/** A closed bottle shell with a round shoulder and a neck. */
export const BOTTLE: Profile = [[0, 0], [0.036, 0], [0.04, 0.005], [0.04, 0.15], [0.036, 0.17], [0.024, 0.185], [0.013, 0.192], [0.013, 0.225], [0.015, 0.227], [0.015, 0.232], [0.011, 0.232], [0.011, 0.19], [0.022, 0.183], [0.034, 0.168], [0.038, 0.15], [0.038, 0.006], [0, 0.006]]
/** An open vase with a belly, a waist and a flared mouth. */
export const VASE: Profile = [[0, 0], [0.05, 0], [0.08, 0.06], [0.085, 0.11], [0.06, 0.2], [0.045, 0.25], [0.055, 0.29], [0.065, 0.3], [0.06, 0.3], [0.05, 0.29], [0.04, 0.25], [0.055, 0.2], [0.08, 0.11], [0.075, 0.06], [0.045, 0.008], [0, 0.008]]
/** An open tube, 1 unit wide and tall, with a thin wall. */
export const TUBE: Profile = [[0.5, 0], [0.5, 1], [0.44, 1], [0.44, 0], [0.5, 0]]

/** An open bowl with a 5 mm wall. */
export const BOWL: Profile = [[0, 0], [0.085, 0], [0.09, 0.006], [0.095, 0.07], [0.089, 0.07], [0.084, 0.012], [0, 0.01]]

/** A shallow dish: a 0.0475 m arc with 6 mm of sag and a 1.5 mm wall. */
export function dishProfile(radius = 0.0475, sag = 0.006, wall = 0.0015, steps = 16): Profile {
  const lower: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const r = (radius * i) / steps
    lower.push([r, sag * (r / radius) ** 2])
  }
  const upper = lower.map(([r, y]) => [r, y + wall] as [number, number]).reverse()
  return [...lower, ...upper]
}

export function revolve(profile: Profile, segments = 64) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments)
}

/** One geometry of a shape and where it sits in the shape, before the shape is centered. */
export interface Piece { geometry: THREE.BufferGeometry; at: [number, number, number] }

export function buildProfile(shape: ProfileShape): Piece[] {
  switch (shape) {
    case 'conical flask':
      return [{ geometry: revolve(FLASK), at: [0, 0, 0] }]
    case 'bowl':
      return [{ geometry: revolve(BOWL), at: [0, 0, 0] }]
    case 'beaker':
      return [{ geometry: revolve(BEAKER), at: [0, 0, 0] }]
    case 'bottle':
      return [{ geometry: revolve(BOTTLE), at: [0, 0, 0] }]
    case 'vase':
      return [{ geometry: revolve(VASE), at: [0, 0, 0] }]
    case 'tube':
      return [{ geometry: revolve(TUBE), at: [0, 0, 0] }]
    case 'watch glass':
      return [{ geometry: revolve(dishProfile()), at: [0, 0, 0] }]
    case 'thermometer':
      return [
        { geometry: new THREE.CylinderGeometry(0.003, 0.003, 0.24, 24), at: [0, 0.12, 0] },
        { geometry: new THREE.SphereGeometry(0.0045, 24, 16), at: [0, 0, 0] },
      ]
    case 'pipette':
      // The narrow tip points down, the bulb sits on the wide end.
      return [
        { geometry: new THREE.CylinderGeometry(0.005, 0.002, 0.12, 24), at: [0, 0.06, 0] },
        { geometry: new THREE.SphereGeometry(0.011, 24, 16), at: [0, 0.12 + 0.008, 0] },
      ]
    case 'stir bar': {
      const g = new THREE.CapsuleGeometry(0.0035, 0.026, 8, 24)
      g.rotateZ(Math.PI / 2)
      return [{ geometry: g, at: [0, 0, 0] }]
    }
  }
}

/** The shape name a scene uses, with common spellings, or null for a shape that is not built from a profile. */
export function profileShape(name: string): ProfileShape | null {
  const n = name.trim().toLowerCase()
  if ((PROFILE_SHAPES as readonly string[]).includes(n)) return n as ProfileShape
  if (n === 'flask' || n === 'erlenmeyer flask') return 'conical flask'
  if (n === 'dish') return 'watch glass'
  return null
}

/** The height of the inner floor of every container profile. */
const FLOOR = 0.006

const CONTAINERS: Partial<Record<ProfileShape, Profile>> = { 'conical flask': FLASK, beaker: BEAKER, bottle: BOTTLE, vase: VASE, bowl: BOWL }

/**
 * The liquid inside a container: a solid of the container's inner shape, filled to `level` of its height. A scene that
 * gives a liquid the shape of a container gets this fill, so it never draws a second container inside the first.
 * A level at or below the inner floor gives null: no liquid shows.
 */
export function fillProfile(shape: ProfileShape, level = 0.6): Profile | null {
  const p = CONTAINERS[shape]
  if (!p) return null
  const top = Math.max(...p.map(([, y]) => y))
  const outer = p.slice(0, p.findIndex(([, y]) => y === top) + 1)
  const fy = top * level
  if (fy <= FLOOR) return null
  const pts: [number, number][] = []
  for (let i = 0; i < outer.length; i++) {
    const [r, y] = outer[i] as [number, number]
    if (y >= fy) {
      const [r0, y0] = (outer[i - 1] ?? outer[i]) as [number, number]
      const k = y === y0 ? 0 : (fy - y0) / (y - y0)
      pts.push([(r0 + (r - r0) * k) * 0.9, fy])
      break
    }
    pts.push([r * 0.9, Math.max(y, FLOOR)])
  }
  return [[0, FLOOR], ...pts, [0, fy]]
}
