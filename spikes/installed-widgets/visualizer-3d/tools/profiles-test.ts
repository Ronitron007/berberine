import assert from 'node:assert/strict'
import * as THREE from '../page/vendor/three.module.js'
import { buildProfile, PROFILE_SHAPES, profileShape, FLASK, BOWL, dishProfile } from '../page/profiles'
import { normalize } from '../src/scene'

const size = (shape: (typeof PROFILE_SHAPES)[number]) => {
  const g = new THREE.Group()
  for (const p of buildProfile(shape)) { const m = new THREE.Mesh(p.geometry); m.position.set(...p.at); g.add(m) }
  return new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3())
}
const near = (a: number, b: number, tol = 1e-4) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`)

const flask = size('conical flask')
near(flask.x, 0.1); near(flask.y, 0.19); near(flask.z, 0.1)
const bowl = size('bowl')
near(bowl.x, 0.19); near(bowl.y, 0.07)
const therm = size('thermometer')
near(therm.y, 0.24 + 0.0045, 1e-3)
const pip = size('pipette')
assert.ok(pip.x > 0.02 && pip.y > 0.13, 'the pipette has a bulb wider than its tube')
const dish = size('watch glass')
near(dish.x, 0.095); near(dish.y, 0.0075)
const bar = size('stir bar')
assert.ok(bar.x > bar.y * 3, 'the stir bar lies along X')

// The flask profile is a closed shell: it starts and ends on the axis at the bottom.
assert.deepEqual(FLASK[0], [0, 0]); assert.deepEqual(FLASK[FLASK.length - 1], [0, 0])
// The flask neck is narrower than its body, so it is not a cone or a cylinder.
assert.ok(Math.min(...FLASK.filter(([, y]) => y > 0.155 && y < 0.185).map(([r]) => r)) < 0.02)
// The bowl is open: its last point is the inner floor, above the outer floor.
assert.ok(BOWL[BOWL.length - 1]![1] > 0)
assert.equal(dishProfile().length, 34)

assert.equal(profileShape('Flask'), 'conical flask')
assert.equal(profileShape('dish'), 'watch glass')
assert.equal(profileShape('box'), null)
const n = normalize({ objects: [{ shape: 'Erlenmeyer flask', position: [0, 0, 0], size: [1, 2, 1], color: '#fff' }, { shape: 'teapot', position: [0, 0, 0], size: [1, 1, 1], color: '#fff' }] })
assert.ok(n.ok)
if (n.ok) { assert.equal(n.scene.objects[0]!.shape, 'conical flask'); assert.equal(n.scene.objects[1]!.shape, 'box', 'an unknown shape is a box') }
console.log('profiles ok')
