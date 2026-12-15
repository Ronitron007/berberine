import assert from 'node:assert/strict'
import { blame, merge, readPlan, type Plan } from '../src/plan'
import { normalize } from '../src/scene'

const r = readPlan({ title: 'Fan', notes: '', groups: [
  { name: 'Base', what: 'a base', center: [0, 0.1, 0], size: [2, 0.2, 2] },
  { name: 'Stand', what: 'a pole', center: [0, 1.2, 0], size: [0.2, 2, 0.2] },
  { name: 'Base', what: 'a second base', center: [3, 0.1, 0], size: [1, 0.2, 1] },
] })
assert.ok(r.ok, 'a plan of three groups is read')
const plan = (r as { ok: true; value: Plan }).value
assert.deepEqual(plan.groups.map((g) => g.slug), ['base', 'stand', 'base-2'], 'two groups with one name get two slugs')
assert.equal(readPlan({ groups: [{ name: 'a', center: [0, 0, 0], size: [1, 1, 1] }] }).ok, false, 'one group is too few')
assert.equal(readPlan({ groups: [1, 2, 3].map(() => ({ name: 'a', center: [0, 0, 0], size: [1, 0, 1] })) }).ok, false, 'a size of 0 is refused')

const local = (v: unknown) => { const n = normalize({ objects: v }); assert.ok(n.ok); return (n as { ok: true; scene: { objects: never[] } }).scene.objects }
const scene = merge(plan, [
  local([{ id: 'plate', shape: 'cylinder', position: [0, 0, 0], size: [2, 0.2, 2], label: 'Base' }, { id: 'knob', shape: 'sphere', position: [0, 0.1, 0.9], size: [0.1, 0.1, 0.1], parent: 'plate', label: 'Knob' }]),
  local([{ shape: 'cylinder', position: [0, 0, 0], size: [0.2, 2, 0.2], label: 'Stand' }]),
  local([{ id: 'plate', shape: 'box', position: [0.5, 0, 0], size: [0.5, 0.2, 0.5] }]),
])
const by = (id: string) => scene.objects.find((o) => o.id === id)
assert.deepEqual(by('base.plate')?.position, [0, 0.1, 0], 'a part with no parent moves to the center of its group')
assert.deepEqual(by('base.knob')?.position, [0, 0.1, 0.9], 'a part with a parent keeps its position in the parent frame')
assert.equal(by('base.knob')?.parent, 'base.plate', 'the parent id gets the group prefix')
assert.equal(by('base.knob')?.label, null, 'a group keeps one label')
assert.deepEqual(by('stand.p1')?.position, [0, 1.2, 0], 'a part with no id gets p and its number')
assert.deepEqual(by('base-2.plate')?.position, [3.5, 0.1, 0], 'two groups with the same local id stay apart')

const b = blame(plan, 'The scene fails verify:\n- base.plate and stand.p1 overlap by 20 mm at 0 s\n- base-2.plate and base-2.x overlap by 9 mm at 0 s\n- the frame is wrong')
assert.deepEqual([...b.groups.keys()].sort(), [0, 1, 2], 'every named group gets its lines')
assert.equal(b.groups.get(0)?.length, 2, 'base gets its overlap and the line that names no group, not the base-2 line')
assert.equal(b.groups.get(2)?.length, 2, 'base-2 gets its own line and the line that names no group')
const inner = readPlan({ title: 'Fan', notes: '', groups: [
  { name: 'Guard', what: '', center: [0, 2, 0.5], size: [2, 2, 0.6] },
  { name: 'Blades', what: '', center: [0, 2, 0.5], size: [1.6, 1.6, 0.2] },
  { name: 'Base', what: '', center: [0, 0.1, 0], size: [2, 0.2, 2] },
] }) as { ok: true; value: Plan }
const n = blame(inner.value, '- guard.ring and blades.b1 overlap by 30 mm at 0 s\n- blades.hub and blades.b2 overlap by 28 mm at 0 s')
assert.deepEqual(n.kept, ['- blades.hub and blades.b2 overlap by 28 mm at 0 s'], 'an overlap of two nested groups is no problem')
assert.equal(n.groups.has(0), false, 'the guard gets no fix for blades inside it')
console.log('plan ok')
