import assert from 'node:assert/strict'
import { extentOf, verify } from '../page/verify'
import { normalize } from '../src/scene'

const box = (id: string, position: number[], size: number[], extra: Record<string, unknown> = {}) => ({ id, shape: 'box', position, size, color: '#8899aa', ...extra })
/** The message verify throws for a raw scene, or null when it passes. */
const check = (raw: Record<string, unknown>): string | null => {
  const n = normalize(raw)
  if (!n.ok) throw new Error(n.error)
  try { verify(n.scene); return null } catch (e) { return (e as Error).message }
}
/** One object as normalize returns it. */
const normalized = (o: Record<string, unknown>) => { const n = normalize({ objects: [o] }); if (!n.ok) throw new Error(n.error); return n.scene.objects[0]! }
const fails = (raw: Record<string, unknown>, pattern: RegExp, what: string) => {
  const m = check(raw)
  assert.ok(m !== null, `${what}: verify passed`)
  assert.match(m!, pattern, what)
}

const bench = box('bench', [0, 0.05, 0], [1, 0.1, 0.6])
const clean = {
  objects: [
    bench,
    { id: 'beaker', shape: 'beaker', material: 'glass', position: [0.2, 0.15, 0], size: [0.1, 0.1, 0.1] },
    { id: 'water', shape: 'beaker', material: 'liquid', position: [0.2, 0.15, 0], size: [0.1, 0.1, 0.1] },
    { id: 'rod', shape: 'cylinder', position: [0.2, 0.16, 0], size: [0.01, 0.12, 0.01], rotation: [0, 0, 10] },
    box('block', [-0.2, 0.15, 0], [0.1, 0.1, 0.1]),
  ],
}
assert.equal(check(clean), null, 'a resting scene with a rod in a beaker passes')

fails({ objects: [bench, box('a', [0, 0.15, 0], [0.1, 0.1, 0.1]), box('b', [0.09, 0.15, 0], [0.1, 0.1, 0.1])] }, /a and b overlap by 10 mm at 0 s/, 'an overlap of 10 mm')
assert.equal(check({ objects: [bench, box('a', [0, 0.15, 0], [0.1, 0.1, 0.1]), box('b', [0.096, 0.15, 0], [0.1, 0.1, 0.1])] }), null, 'an overlap of 4 mm passes')
fails({ objects: [bench, box('a', [-0.3, 0.15, 0], [0.1, 0.1, 0.1]), box('b', [0.3, 0.15, 0], [0.1, 0.1, 0.1])], timeline: [{ t0: 0, t1: 2, actions: [{ part: 'a', prop: 'position', to: [0.29, 0.15, 0] }] }] },
  /a and b overlap by \d+ mm at 1\.\d+ s/, 'an overlap while a part moves names the time')

fails({ objects: [bench, box('a', [0, 0.15, 0], [0.1, 0.1, 0.1])], timeline: [{ t0: 0, t1: 1, actions: [{ part: 'a', prop: 'position', to: [3, 0.15, 0] }] }] }, /a has a target outside the frame at 1 s/, 'a target outside the frame')

const pour = (receiver: Record<string, unknown> | null) => ({
  objects: [bench, { id: 'jug', shape: 'beaker', material: 'glass', position: [0, 0.3, 0], size: [0.1, 0.1, 0.1], pivot: 'pour' }, ...(receiver ? [receiver] : [])],
  timeline: [{ t0: 0, t1: 1, actions: [{ part: 'jug', prop: 'rotation', to: [0, 0, -100] }] }],
})
fails(pour(box('plate', [0.08, 0.11, 0], [0.12, 0.02, 0.12])), /jug pours into plate, not a container, at 1 s/, 'a pour into a block')
assert.equal(check(pour({ id: 'bowl', shape: 'bowl', material: 'ceramic', position: [0.06, 0.135, 0], size: [0.12, 0.12, 0.12] })), null, 'a pour into a bowl passes')
fails({ ...pour(null), objects: [box('stand', [-0.3, 0.05, 0], [0.1, 0.1, 0.1]), { id: 'jug', shape: 'beaker', material: 'glass', position: [0, 0.3, 0], size: [0.1, 0.1, 0.1], pivot: 'pour' }] }, /jug pours into the floor at 1 s/, 'a pour onto the floor')

const tray = box('tray', [0, 0.11, 0], [0.3, 0.02, 0.2])
const cup = { id: 'cup', shape: 'cylinder', position: [0, 0.145, 0], size: [0.05, 0.05, 0.05] }
fails({ objects: [bench, tray, cup, box('post', [0.7, 0.3, 0], [0.05, 0.6, 0.05])], timeline: [
  { t0: 0, t1: 1, actions: [{ part: 'cup', prop: 'carry', to: 'tray' }, { part: 'tray', prop: 'position', to: [0, 0.4, 0] }] },
  { t0: 1.5, t1: 1.5, actions: [{ part: 'cup', prop: 'drop', to: true }] },
  { t0: 2, t1: 3, actions: [{ part: 'tray', prop: 'position', to: [0.3, 0.4, 0] }] },
] }, /tray leaves cup with nothing under it at 2\.\d+ s/, 'a carrier that drops a part and moves away')
assert.equal(check({ objects: [bench, tray, cup], timeline: [
  { t0: 0, t1: 1, actions: [{ part: 'cup', prop: 'carry', to: 'tray' }, { part: 'tray', prop: 'position', to: [0.2, 0.11, 0] }] },
  { t0: 1.5, t1: 1.5, actions: [{ part: 'cup', prop: 'drop', to: true }] },
] }), null, 'a drop onto the tray passes')
fails({ objects: [bench, tray, cup], timeline: [
  { t0: 0, t1: 1, actions: [{ part: 'cup', prop: 'carry', to: 'tray' }] },
  { t0: 2, t1: 2, actions: [{ part: 'tray', prop: 'visible', to: false }] },
] }, /tray disappears while it carries cup at 2 s/, 'a carrier that hides')

fails({ objects: [bench, { id: 'w', shape: 'beaker', material: 'liquid', position: [0, 0.15, 0], size: [0.1, 0.1, 0.1], fill: 1.4 }] }, /w has fill 1\.4, outside 0\.\.1, at 0 s/, 'a fill over 1')
fails({ objects: [bench, { id: 'w', shape: 'beaker', material: 'liquid', position: [0, 0.15, 0], size: [0.1, 0.1, 0.1] }], timeline: [{ t0: 2, t1: 3, actions: [{ part: 'w', prop: 'fill', to: -0.2 }] }] }, /w has a fill key -0\.2, outside 0\.\.1, at 2 s/, 'a fill key under 0')

// Holder exemption: clamp, rod and boss may grip a conical flask, in either order. Every other pair keeps the 6 mm rule.
// Each grip enters the side of the container by 15 mm, with its centre outside, so the open-container rule does not apply.
const flask = { id: 'flask', shape: 'conical flask', material: 'glass', position: [0, 0.2, 0], size: [0.2, 0.2, 0.2] }
const jar = { id: 'jar', shape: 'beaker', material: 'glass', position: [0, 0.2, 0], size: [0.2, 0.2, 0.2] }
const side = (o: typeof flask) => extentOf(normalized(o))[0] / 2
const grip = (id: string, o: typeof flask) => box(id, [side(o) + 0.05 - 0.015, 0.2, 0], [0.1, 0.03, 0.03])
for (const id of ['clamp', 'rod', 'boss', 'Clamp jaw']) {
  assert.equal(check({ objects: [bench, grip(id, flask), flask] }), null, `${id} grips the flask, holder first`)
  assert.equal(check({ objects: [bench, flask, grip(id, flask)] }), null, `${id} grips the flask, flask first`)
}
fails({ objects: [bench, grip('clamp', jar), jar] }, /clamp and jar overlap by 15 mm at 0 s/, 'a clamp against a beaker keeps the rule, holder first')
fails({ objects: [bench, jar, grip('clamp', jar)] }, /jar and clamp overlap by 15 mm at 0 s/, 'a clamp against a beaker keeps the rule, beaker first')
fails({ objects: [bench, flask, grip('block', flask)] }, /flask and block overlap by 15 mm at 0 s/, 'a part that is not a holder keeps the rule against the flask')
fails({ objects: [bench, box('clamp', [0, 0.15, 0], [0.1, 0.1, 0.1]), box('rod', [0.09, 0.15, 0], [0.1, 0.1, 0.1])] }, /clamp and rod overlap by 10 mm at 0 s/, 'two holders keep the rule')
fails({ objects: [bench, grip('crowbar', flask), flask] }, /crowbar and flask overlap by 15 mm/, 'rod inside another word is not a holder')

console.log('verify-test: ok')
