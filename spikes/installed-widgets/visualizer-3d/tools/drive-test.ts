import assert from 'node:assert/strict'
import * as THREE from '../page/vendor/three.module.js'
import { loadDrives, loadTimeline, localPose, spinAngle, type Part, type RigScene, type V3 } from '../page/rig'
import { verify } from '../page/verify'
import { normalize } from '../src/scene'

const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} vs ${b}`)
const part = (position: V3, spin: V3 = [0, 0, 0]): Part => ({ base: { position, rotation: [0, 0, 0], scale: [1, 1, 1], spin }, tracks: new Map(), scale: new THREE.Vector3(0.1, 0.1, 0.1), pivot: null, parent: null, holds: [] })

// Spin is the integral of the rate: a ramp from 0 to 90 deg/s over 2..4 s, then 90 deg/s.
{
  const s: RigScene = { objects: [{ id: 'crank', label: null, shape: 'box', position: [0, 0, 0], size: [1, 1, 1], rotation: null }], timeline: [{ t0: 2, t1: 4, caption: null, precaution: null, actions: [{ part: 'crank', prop: 'spin', from: null, to: [0, 90, 0], ease: 'linear' }] }] }
  const crank = part([0, 0, 0])
  loadTimeline(s, [crank], s.timeline!)
  close(spinAngle(crank, 1)[1], 0, 'no turn before the ramp')
  close(spinAngle(crank, 3)[1], 22.5, 'half the ramp: the mean rate 22.5 deg/s for 1 s')
  close(spinAngle(crank, 4)[1], 90, 'the whole ramp')
  close(spinAngle(crank, 6)[1], 270, 'then 90 deg/s')
  close(spinAngle(crank, 3)[1], 22.5, 'a scrub back gives the same angle')
  close(spinAngle(part([0, 0, 0], [0, 0, 30]), 2)[2], 60, 'a base rate turns from clock 0')
}

// A crank, its piston and its rod, and a gear that meshes with the crank at ratio -2.
const engine = (pistonY: number) => ({
  objects: [
    { id: 'crank', shape: 'cylinder', position: [0, 0.5, 0], size: [0.1, 0.2, 0.1], rotation: [90, 0, 0], spin: [0, 0, 90] },
    { id: 'piston', shape: 'cylinder', position: [0, pistonY, 0], size: [0.2, 0.1, 0.2] },
    { id: 'rod', shape: 'box', position: [0, 0.5 + 0.1 + 0.2, 0.15], size: [0.04, 0.4, 0.04] },
    { id: 'gear', shape: 'cylinder', position: [1, 0.5, 0], size: [0.3, 0.05, 0.3], rotation: [90, 0, 0] },
  ],
  drives: [
    { part: 'piston', by: 'crank', axis: 'z', kind: 'crank', ratio: 1, phase: 0, dir: [0, 0.1, 0], about: null, rod: 0.4, amount: null },
    { part: 'rod', by: 'crank', axis: 'z', kind: 'rod', ratio: 1, phase: 0, dir: [0, 0.1, 0], about: [0, 0, 1], rod: 0.4, amount: null },
    { part: 'gear', by: 'crank', axis: 'z', kind: 'turn', ratio: -2, phase: 0, dir: null, about: [0, 0, 1], rod: null, amount: null },
  ],
})
{
  const n = normalize(engine(1.4))
  assert.ok(n.ok)
  if (!n.ok) throw new Error('unreachable')
  assert.equal(n.scene.drives?.length, 3, 'normalize keeps the three drives')
  const parts = n.scene.objects.map((o) => part(o.position, o.spin ?? [0, 0, 0]))
  loadDrives(n.scene, parts)
  const [, piston, rod, gear] = parts as [Part, Part, Part, Part]
  close(localPose(piston, 0).pos.y, 1.4, 'the piston starts at the top of its stroke')
  close(localPose(piston, 2).pos.y, 1.4 - 0.2, 'after 180 deg the piston is one stroke (2 r) down')
  close(localPose(piston, 4).pos.y, 1.4, 'after 360 deg it is at the top again')
  close(localPose(piston, 2).pos.y, 1.2, 'a scrub back gives the same place')
  // At 90 deg the crank pin is r to the side: the rod leans by asin(r / L) and its center moves half of that pin.
  const lean = localPose(rod, 1).q.angleTo(new THREE.Quaternion())
  close(lean, Math.asin(0.1 / 0.4), 'the rod leans by asin(r / L) at 90 deg')
  close(localPose(rod, 2).q.angleTo(new THREE.Quaternion()), 0, 'the rod is straight at 180 deg')
  // The gear turns twice as fast, the other way: at 45 deg of the crank it is at -90 deg.
  const g = new THREE.Euler().setFromQuaternion(localPose(gear, 0.5).q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0, 'ZYX')).invert()), 'ZYX')
  close(Math.abs(g.z) * 180 / Math.PI, 90, 'the gear turns 2 x 45 = 90 deg')
}

// normalize drops a drive whose part does not exist, and a crank with no dir.
{
  const raw = engine(1.4)
  raw.drives.push({ part: 'ghost', by: 'crank', axis: 'z', kind: 'crank', ratio: 1, phase: 0, dir: [0, 0.1, 0], about: null, rod: null, amount: null })
  raw.drives.push({ part: 'piston', by: 'crank', axis: 'z', kind: 'crank', ratio: 1, phase: 0, dir: null, about: null, rod: null, amount: null })
  const n = normalize(raw)
  assert.ok(n.ok && n.scene.drives?.length === 3, 'two bad drives are dropped')
}

// verify runs the drives: a piston that hits a head on its way down fails, with the clock of the hit.
{
  const head = { id: 'head', shape: 'box', position: [0, 1.13, 0], size: [0.4, 0.1, 0.4] }
  const n = normalize({ ...engine(1.4), objects: [...engine(1.4).objects, head] })
  if (!n.ok) throw new Error(n.error)
  assert.throws(() => verify(n.scene), /piston and head overlap by \d+ mm at \d/, 'verify finds the hit at a clock after 0')
  const clear = normalize(engine(1.4))
  if (!clear.ok) throw new Error(clear.error)
  verify(clear.scene)
}
console.log('drive-test: ok')
