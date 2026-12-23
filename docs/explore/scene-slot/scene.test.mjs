import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as slot from './widget/src/scene.ts'

const PORTS = ['explode', 'spin']
const scene = {
  ...slot,
  draw: (view, name, text, partial) => slot.draw(view, name, text, partial, PORTS),
  edit: (view, change, rev, partial) => slot.edit(view, change, rev, partial, PORTS),
}

const BALL = 'root = Stack([fig])\nfig = Figure("Ball", [ball], {spin: $spin})\nball = Sphere(0.5, [0, 0, 0], "chrome")'
const HALF = 'root = Stack([fig])\nfig = Figure("Two", [a, b])\na = Box([1, 1, 1], [0, 0, 0], "alu")\nb = Box([1, 1'

test('a whole drawing opens at the next rev', () => {
  const view = scene.draw(scene.EMPTY, 'Ball', BALL, false)
  assert.equal(view.open, 'Ball')
  assert.equal(view.rev, scene.EMPTY.rev + 1)
  assert.equal(view.drawings[0].phase, 'done')
})

test('a whole drawing with an unknown component, a cut text, or an undefined name is refused', () => {
  assert.throws(() => scene.draw(scene.EMPTY, 'x', 'root = Stack([Nope(1)])', false), /unknown-component/)
  assert.throws(() => scene.draw(scene.EMPTY, 'x', HALF, false), /not complete/)
  assert.throws(() => scene.draw(scene.EMPTY, 'x', 'root = Stack([fig])', false), /never defined: fig/)
  assert.throws(() => scene.draw(scene.EMPTY, 'x', `${BALL}\nq = Query("get", {}, {})`, false), /Query and Mutation/)
})

test('a whole drawing with no root, or with a variable that nothing defines, is refused', () => {
  const typo = BALL.replace('$spin', '$typo')
  assert.throws(() => scene.draw(scene.EMPTY, 'x', 'box = Stack([])', false), /no root statement/)
  assert.throws(() => scene.draw(scene.EMPTY, 'x', typo, false), /no port: \$typo/)
  assert.equal(scene.draw(scene.EMPTY, 'x', '$typo = 1\n' + typo, false).rev, 2)
  assert.equal(scene.draw(scene.EMPTY, 'x', BALL.replace('"Ball"', '"It costs $five"'), false).rev, 2)
})

test('a partial drawing takes cut text, and the last draw ends it', () => {
  const half = scene.draw(scene.EMPTY, 'Two', HALF, true)
  assert.equal(half.drawings[0].phase, 'partial')
  const whole = scene.draw(half, 'Two', `${HALF}, 1], [2, 0, 0], "alu")`, false)
  assert.equal(whole.drawings.length, 1)
  assert.equal(whole.drawings[0].phase, 'done')
})

test('stop keeps the parts, refuses more partial text, and takes a whole drawing', () => {
  const stopped = scene.stop(scene.draw(scene.EMPTY, 'Two', HALF, true))
  assert.equal(stopped.drawings[0].text, HALF)
  assert.throws(() => scene.draw(stopped, 'Two', `${HALF}, 1`, true), /user stopped/)
  assert.throws(() => scene.edit(stopped, 'c = Sphere(1)', stopped.rev, true), /user stopped/)
  assert.throws(() => scene.stop(stopped), /not partial/)
  assert.equal(scene.draw(stopped, 'Two', BALL, false).drawings[0].phase, 'done')
})

test('edit merges statements, and refuses a stale rev', () => {
  const view = scene.draw(scene.EMPTY, 'Ball', BALL, false)
  const next = scene.edit(view, 'ball = Sphere(0.9, [0, 0, 0], "gold")', view.rev, false)
  assert.match(next.drawings[0].text, /Sphere\(0\.9/)
  assert.doesNotMatch(next.drawings[0].text, /chrome/)
  assert.throws(() => scene.edit(next, 'ball = Sphere(1)', view.rev, false), /changed after rev/)
})

test('open, drop, seen, and the limit of drawings', () => {
  let view = scene.EMPTY
  for (let at = 0; at < 8; at++) view = scene.draw(view, `d${at}`, BALL, false)
  assert.equal(view.drawings.length, scene.MAX_DRAWINGS)
  assert.equal(scene.open(view, 'd3').open, 'd3')
  assert.throws(() => scene.open(view, 'd0'), /no drawing/)
  assert.equal(scene.drop(view, 'd7').open, 'd6')
  assert.equal(scene.seen(view, view.rev - 1, ['old']), view)
  assert.deepEqual(scene.seen(view, view.rev, ['e']).seen, { rev: view.rev, errors: ['e'] })
})
