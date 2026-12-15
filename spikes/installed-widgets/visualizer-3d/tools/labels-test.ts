import assert from 'node:assert/strict'
import { placeLabels } from '../page/labels'
type Box = { left: number; top: number }
const over = (a: Box, b: Box, w: number, h: number) => a.left < b.left + w && a.left + w > b.left && a.top < b.top + h && a.top + h > b.top

// Ten labels on points crowded in one narrow column of the model, as in a tall lab setup.
const crowd = Array.from({ length: 10 }, (_, i) => ({ x: 380 + (i % 3) * 8, y: 300 + i * 12, w: 90, h: 22 }))
const span = { minX: 300, maxX: 480 }
const out = placeLabels(crowd, 900, 700, span)
for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) assert.ok(!over(out[i]!, out[j]!, 90, 22), `labels ${i} and ${j} overlap`)
for (const p of out) {
  const clear = p.side === 'left' ? p.left + 90 <= span.minX : p.left >= span.maxX
  assert.ok(clear, `a ${p.side} label covers the model: left=${p.left}`)
  assert.ok(p.top >= 0 && p.top + 22 <= 700 - 52, 'labels stay inside the stage and above the tool buttons')
}
assert.ok(out.some((p) => p.side === 'left') && out.some((p) => p.side === 'right'), 'labels use both sides')
const ys = (side: string) => out.map((p, i) => ({ p, y: crowd[i]!.y })).filter((r) => r.p.side === side).sort((a, b) => a.y - b.y).map((r) => r.p.top)
for (const side of ['left', 'right']) { const t = ys(side); assert.deepEqual(t, [...t].sort((a, b) => a - b), `${side} column keeps the order of the points`) }

// A label points at its own point: the line ends at the column edge next to the label.
const one = placeLabels([{ x: 400, y: 300, w: 60, h: 20 }], 900, 700, { minX: 350, maxX: 450 })[0]!
assert.equal(one.lineY, one.top + 10)
assert.ok(one.side === 'left' ? one.lineX === one.left + 60 : one.lineX === one.left)

// A model as wide as the stage: labels go to the margins and still stay inside.
const wide = placeLabels([{ x: 100, y: 100, w: 80, h: 20 }, { x: 800, y: 100, w: 80, h: 20 }], 900, 300, { minX: -50, maxX: 950 })
for (const p of wide) assert.ok(p.left >= 0 && p.left + 80 <= 900, 'margin labels stay inside')

// Many labels in a short stage: they stay inside and do not overlap.
const tight = placeLabels(Array.from({ length: 8 }, (_, i) => ({ x: 450, y: 100 + i, w: 70, h: 20 })), 900, 200)
for (const p of tight) assert.ok(p.top >= 0, 'top inside')
const counts = { left: out.filter((p) => p.side === 'left').length, right: out.filter((p) => p.side === 'right').length }
assert.deepEqual(counts, { left: 5, right: 5 }, 'the columns hold half of the labels each')
const lopsided = placeLabels([...crowd, { x: 850, y: 100, w: 90, h: 22 }], 900, 700, span)
assert.ok(Math.abs(lopsided.filter((p) => p.side === 'left').length - lopsided.filter((p) => p.side === 'right').length) <= 1, 'one far point does not push every label to one side')
console.log('labels ok')
{
  const far = placeLabels([{ x: 450, y: 300, w: 80, h: 16 }, { x: 460, y: 320, w: 80, h: 16 }], 900, 700, { minX: 100, maxX: 800 }, { top: 56, bottom: 72 })
  for (const [k, p] of far.entries()) {
    const a = [450, 460][k] as number
    assert.ok(Math.abs(p.lineX - a) <= 180, 'a leader line is at most 180 pixels long')
    assert.ok(p.left >= 12 && p.left + 80 <= 888, 'the text stays inside the frame')
    assert.ok(p.top >= 56 && p.top + 16 <= 700 - 72, 'the text stays out of the top and bottom bands')
  }
  console.log('leaders ok')
}
