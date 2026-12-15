import assert from 'node:assert/strict'
import * as THREE from '../page/vendor/three.module.js'
import { fillProfile, revolve } from '../page/profiles'
import { normalize } from '../src/scene'

const box = (level: number) => new THREE.Box3().setFromObject(new THREE.Mesh(revolve(fillProfile('beaker', level)!)))
const floor = box(0.6).min.y
const top = box(1).max.y
assert.equal(fillProfile('beaker', 0.05), null, 'a level under the inner floor shows no liquid')
for (const level of [0.1, 0.3, 0.6, 1]) {
  const b = box(level)
  assert.ok(Math.abs(b.min.y - floor) < 1e-6, `level ${level} keeps the floor`)
  assert.ok(Math.abs(b.max.y - top * level) < 1e-6, `level ${level} rises to its share of the height: ${b.max.y}`)
}

const n = normalize({
  objects: [{ id: 'water', shape: 'beaker', material: 'liquid', fill: 0.25 }, { shape: 'beaker', material: 'liquid', fill: 7 }, { shape: 'beaker', material: 'liquid' }],
  timeline: [{ t0: 0, t1: 2, actions: [{ part: 'water', prop: 'fill', from: 0, to: 0.8 }, { part: 'water', prop: 'fill', to: 'full' }] }],
})
assert.ok(n.ok)
if (n.ok) {
  assert.deepEqual(n.scene.objects.map((o) => o.fill), [0.25, 7, null], 'fill keeps the number as given, or null for the default')
  assert.deepEqual(n.scene.timeline?.[0]?.actions.map((a) => [a.prop, a.from, a.to]), [['fill', 0, 0.8]], 'a fill key takes a number')
}

console.log('fill-test: ok')
