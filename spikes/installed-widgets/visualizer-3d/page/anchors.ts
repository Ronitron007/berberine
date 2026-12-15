/**
 * Anchors: named points of a part, taken from the box of the part before its rotation. Each anchor is a child object
 * of the part, so it follows the part when the part moves, turns or scales.
 *
 * A part turns about its pivot: one anchor, or the center of its box when it has none.
 */
import * as THREE from './vendor/three.module.js'

export type V3 = [number, number, number]
export const ANCHORS = ['top', 'base', 'mouth', 'grip', 'pour'] as const
export type Anchor = (typeof ANCHORS)[number]

const mid = (a: number, b: number) => (a + b) / 2

/** Each anchor as a point of the box min..max. The pour lip is on the +X edge of the top, and the grip faces it on -X. */
export const ANCHOR_AT: Record<Anchor, (min: V3, max: V3) => V3> = {
  top: (a, b) => [mid(a[0], b[0]), b[1], mid(a[2], b[2])],
  base: (a, b) => [mid(a[0], b[0]), a[1], mid(a[2], b[2])],
  mouth: (a, b) => [mid(a[0], b[0]), b[1], mid(a[2], b[2])],
  grip: (a, b) => [a[0], mid(a[1], b[1]), mid(a[2], b[2])],
  pour: (a, b) => [b[0], b[1], mid(a[2], b[2])],
}

/**
 * Give a part one child object for each anchor. Call it before the part gets its position and rotation. The box is
 * the box of the part with a scale of 1, because a child takes the scale of its parent.
 */
export function addAnchors(part: THREE.Object3D) {
  const scale = part.scale.clone()
  part.scale.set(1, 1, 1)
  const box = new THREE.Box3().setFromObject(part)
  part.scale.copy(scale)
  const min: V3 = [box.min.x, box.min.y, box.min.z]
  const max: V3 = [box.max.x, box.max.y, box.max.z]
  for (const name of ANCHORS) {
    const anchor = new THREE.Object3D()
    anchor.name = name
    anchor.position.set(...ANCHOR_AT[name](min, max))
    part.add(anchor)
  }
}

/**
 * Turn a part about its pivot. The position of the part is its place with no rotation, and the pivot keeps that place.
 * With no pivot the part turns about its own center, as before anchors.
 */
export function turn(part: THREE.Object3D, rotation: THREE.Euler, pivot: THREE.Object3D | null) {
  part.setRotationFromEuler(rotation)
  if (!pivot) return
  part.position.copy(centerOf(part.position, part.quaternion, pivot.position.clone().multiply(part.scale)))
}

/** The center of a part that turns by q about a pivot at `arm` from its center, when `place` is its place with no rotation. */
export function centerOf(place: THREE.Vector3, q: THREE.Quaternion, arm: THREE.Vector3): THREE.Vector3 {
  return place.clone().add(arm).sub(arm.clone().applyQuaternion(q))
}

/** The inverse of centerOf: the place with no rotation of a part with this center and turn. */
export function placeOf(center: THREE.Vector3, q: THREE.Quaternion, arm: THREE.Vector3): THREE.Vector3 {
  return center.clone().sub(arm).add(arm.clone().applyQuaternion(q))
}
