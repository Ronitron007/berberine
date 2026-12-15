import assert from 'node:assert/strict'
import * as THREE from '../page/vendor/three.module.js'
import { addAnchors, type Anchor } from '../page/anchors'
import { euler, hold, parentAt, retime, worldPose, type Part, type V3 } from '../page/rig'
import { normalize } from '../src/scene'

type P = Part & { name: string }
/** A part as the viewer builds it: a box 0.2 x 0.4 x 0.2 with its anchors. */
const part = (name: string, position: V3, rotation: V3 = [0, 0, 0], pivot: Anchor | null = null): P => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
  m.scale.set(0.2, 0.4, 0.2)
  addAnchors(m)
  return { name, base: { position, rotation, scale: [1, 1, 1] }, tracks: new Map(), scale: m.scale.clone(), pivot: pivot ? m.getObjectByName(pivot)! : null, parent: null, holds: [] }
}
const move = (a: P, prop: string, t0: number, t1: number, to: V3) => {
  const list = a.tracks.get(prop) ?? []
  list.push({ prop, from: null, to, ease: 'linear', t0, t1 })
  a.tracks.set(prop, list)
}
const near = (v: THREE.Vector3, b: V3, what: string) => assert.ok(v.distanceTo(new THREE.Vector3(...b)) < 1e-9, `${what}: ${v.toArray()} vs ${b}`)
const turned = (q: THREE.Quaternion, r: V3, what: string) => assert.ok(q.angleTo(new THREE.Quaternion().setFromEuler(euler(r))) < 1e-7, `${what}: ${q.toArray()} vs ${r}`)
const at = (a: P, c: number) => worldPose(a, c).pos

// A static parent: the child's position and rotation are in the frame of the parent.
const door = part('door', [1, 0.5, 0], [0, 0, 90])
const knob = part('knob', [0, 0.3, 0], [0, 0, 10])
knob.parent = door
near(at(knob, 0), [0.7, 0.5, 0], 'the child sits in the turned frame of its parent')
turned(worldPose(knob, 0).q, [0, 0, 100], 'the turn of the child composes onto the turn of the parent')

// Carry at 1, the tray moves to x = 2 by 3, drop at 3.5, the tray goes back to x = 0 by 5.
const tray = part('tray', [0, 0.1, 0])
const cup = part('cup', [0.5, 0.3, 0])
move(tray, 'position', 1, 3, [2, 0.1, 0])
move(tray, 'position', 4, 5, [0, 0.1, 0])
hold(cup, 1, tray)
hold(cup, 3.5, null)
assert.equal(parentAt(cup, 0.5), null)
assert.equal(parentAt(cup, 1), tray, 'a carry counts from its own time')
assert.equal(parentAt(cup, 3.5), null, 'a drop counts from its own time')
near(at(cup, 0.5), [0.5, 0.3, 0], 'before the carry')
near(at(cup, 1), [0.5, 0.3, 0], 'the carry does not move the part')
near(at(cup, 2), [1.5, 0.3, 0], 'the carried part moves with its parent')
near(at(cup, 3), [2.5, 0.3, 0], 'the carried part ends where its parent takes it')
near(at(cup, 3.5), [2.5, 0.3, 0], 'the drop does not move the part')
near(at(cup, 5), [2.5, 0.3, 0], 'a dropped part stays when its old parent moves')
const forward = [0, 1, 2, 3, 4, 5].map((c) => at(cup, c).toArray())
const backward = [5, 4, 3, 2, 1, 0].map((c) => at(cup, c).toArray()).reverse()
assert.deepEqual(backward, forward, 'a scrub back gives the same poses as a scrub forward')

// A turning parent swings the part it carries.
const arm = part('arm', [0, 0, 0])
const ball = part('ball', [1, 0, 0])
move(arm, 'rotation', 1, 2, [0, 0, 90])
hold(ball, 0.5, arm)
near(at(ball, 2), [0, 1, 0], 'the carried part swings with the turn of its parent')
turned(worldPose(ball, 2).q, [0, 0, 90], 'the carried part turns with its parent')

// A part with a pivot and a turn does not jump when a turned parent picks it up.
const hand = part('hand', [0.2, 0.6, 0.1], [0, 0, 40])
const flask = part('flask', [0.5, 0.3, 0], [0, 0, 20], 'base')
const before = worldPose(flask, 1)
hold(flask, 1, hand)
near(worldPose(flask, 1).pos, before.pos.toArray() as V3, 'no jump with a pivot')
turned(worldPose(flask, 1).q, [0, 0, 20], 'no turn with a pivot')
move(hand, 'position', 2, 3, [1.2, 0.6, 0.1])
near(worldPose(flask, 3).pos, before.pos.clone().add(new THREE.Vector3(1, 0, 0)).toArray() as V3, 'the pivot part moves with its parent')

// A loop of parents ends.
const a = part('a', [0, 1, 0]), b = part('b', [1, 0, 0])
a.parent = b
b.parent = a
assert.ok(Number.isFinite(at(a, 0).x), 'a loop of parents stops')

// The scene format keeps a parent or a carry only when it names another part.
const n = normalize({
  objects: [{ id: 'tray', shape: 'box' }, { id: 'cup', shape: 'box', parent: 'TRAY' }, { id: 'lid', shape: 'box', parent: 'lid' }, { id: 'jar', shape: 'box', parent: 'nothing' }],
  timeline: [{ t0: 1, t1: 1, actions: [
    { part: 'cup', prop: 'carry', to: 'tray' }, { part: 'cup', prop: 'carry', to: 'cup' }, { part: 'cup', prop: 'carry', to: 'ghost' }, { part: 'cup', prop: 'drop', to: true },
  ] }],
})
assert.ok(n.ok)
if (n.ok) {
  assert.deepEqual(n.scene.objects.map((o) => o.parent), [null, 'TRAY', null, null], 'a parent names another part')
  assert.deepEqual(n.scene.timeline?.[0]?.actions.map((x) => [x.prop, x.to]), [['carry', 'tray'], ['drop', true]], 'a carry names another part')
}

// retime scales every t0 and t1 by one factor, so the last key lands at the given time. Nothing else changes.
{
  const sc = { objects: [], timeline: [{ t0: 0, t1: 2, caption: 'a', precaution: null, actions: [] }, { t0: 4, t1: 12, caption: 'b', precaution: null, actions: [] }] }
  const r = retime(sc, 18)
  assert.deepEqual(r.timeline?.map((e) => [e.t0, e.t1]), [[0, 3], [6, 18]], 'x1.5 for a 12 s timeline, last key at 18')
  assert.deepEqual(r.timeline?.map((e) => e.caption), ['a', 'b'])
  assert.equal(retime({ objects: [], timeline: null }, 18).timeline, null, 'no timeline, no change')
}
console.log('rig-test: ok')
