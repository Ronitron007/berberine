import assert from 'node:assert/strict'
import * as THREE from '../page/vendor/three.module.js'
import { ANCHORS, addAnchors, turn } from '../page/anchors'
import { buildProfile } from '../page/profiles'
import { ANCHORS as SCENE_ANCHORS, normalize } from '../src/scene'

type V3 = [number, number, number]
const DEG = Math.PI / 180
const euler = (r: V3) => new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG, 'ZYX')
const near = (a: THREE.Vector3, b: V3, what: string) => assert.ok(a.distanceTo(new THREE.Vector3(...b)) < 1e-9, `${what}: ${a.toArray()} vs ${b}`)
const at = (part: THREE.Object3D, name: string) => {
  part.updateMatrixWorld(true)
  return part.getObjectByName(name)!.getWorldPosition(new THREE.Vector3())
}

assert.deepEqual([...SCENE_ANCHORS], [...ANCHORS], 'the scene format and the viewer name the same anchors')

/** A box 0.2 wide, 0.4 tall and 0.2 deep with its center at (1, 0.2, 0), built the way the viewer builds a part. */
const box = () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
  m.scale.set(0.2, 0.4, 0.2)
  addAnchors(m)
  m.position.set(1, 0.2, 0)
  return m
}

let b = box()
turn(b, euler([0, 0, 0]), null)
for (const name of ANCHORS) assert.equal(b.children.filter((c) => c.name === name).length, 1, `one ${name} child`)
near(at(b, 'top'), [1, 0.4, 0], 'top')
near(at(b, 'base'), [1, 0, 0], 'base')
near(at(b, 'mouth'), [1, 0.4, 0], 'mouth')
near(at(b, 'grip'), [0.9, 0.2, 0], 'grip')
near(at(b, 'pour'), [1.1, 0.4, 0], 'pour')

b = box()
turn(b, euler([0, 0, -90]), null)
near(b.position, [1, 0.2, 0], 'with no pivot the center stays')

b = box()
turn(b, euler([0, 0, -90]), b.getObjectByName('pour')!)
near(at(b, 'pour'), [1.1, 0.4, 0], 'the pour lip stays')
near(b.position, [0.9, 0.5, 0], 'the body swings over the lip')
near(at(b, 'top'), [1.1, 0.5, 0], 'the mouth faces +X')

b = box()
turn(b, euler([0, 0, 30]), b.getObjectByName('base')!)
b.position.set(1, 0.2, 0)
turn(b, euler([0, 0, 30]), b.getObjectByName('base')!)
near(at(b, 'base'), [1, 0, 0], 'a turn from the same place gives the same result each frame')

b = box()
b.scale.multiplyScalar(0.5)
turn(b, euler([0, 0, 90]), b.getObjectByName('grip')!)
near(at(b, 'grip'), [0.95, 0.2, 0], 'the pivot follows the scale of the part')

// A profile shape: a group of meshes with a uniform scale. The anchors sit on its real box.
const g = new THREE.Group()
for (const p of buildProfile('beaker')) {
  const m = new THREE.Mesh(p.geometry)
  m.position.set(...p.at)
  g.add(m)
}
g.scale.setScalar(2)
addAnchors(g)
g.position.set(0.3, 0.5, -0.2)
g.updateMatrixWorld(true)
const real = new THREE.Box3().setFromObject(g)
const eq = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`)
eq(at(g, 'top').y, real.max.y, 'beaker top')
eq(at(g, 'base').y, real.min.y, 'beaker base')
eq(at(g, 'pour').x, real.max.x, 'beaker pour x')
eq(at(g, 'pour').y, real.max.y, 'beaker pour y')
eq(at(g, 'grip').x, real.min.x, 'beaker grip')

const n = normalize({ objects: [{ shape: 'box', pivot: ' Pour ' }, { shape: 'box', pivot: 'centre' }, { shape: 'box' }, { shape: 'box', pivot: 'lid' }] })
assert.ok(n.ok)
if (n.ok) assert.deepEqual(n.scene.objects.map((o) => o.pivot), ['pour', null, null, null], 'pivot is an anchor name or null')

console.log('anchors-test: ok')
