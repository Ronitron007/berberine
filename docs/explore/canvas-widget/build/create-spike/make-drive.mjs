// Writes drive-<tag>.json: the widget_call sequence of the contract. Usage: node make-drive.mjs <tag>
import { writeFileSync } from 'node:fs'
const tag = process.argv[2]
const A = new URL(`./answers/${tag}/`, import.meta.url).pathname
const c = (action, args, name = action) => ['widget_call', { slug: 'canvas', action, args }, `${A}${name}.json`]
const desk = { units: 'm', parts: [
  { id: 'top', shape: 'box', size: [1.2, 0.04, 0.6], pos: [0, 0.73, 0], color: '#b5895a' },
  { id: 'leg', shape: 'array', of: { shape: 'box', size: [0.05, 0.71, 0.05], pos: [-0.55, 0.355, -0.25], color: '#7a5a3a' }, count: 2, step: [1.1, 0, 0] },
  { id: 'stay', shape: 'rod', from: [-0.55, 0.3, -0.25], to: [0.55, 0.3, -0.25], r: 0.01 },
] }
const calls = [
  ['widget_describe', { slug: 'canvas' }, `${A}describe.json`],
  c('guide', {}),
  c('mode', { mode: '3d' }),
  c('set', desk),
  c('add', { parts: [{ id: 'lamp', shape: 'cylinder', r: 0.05, h: 0.3, pos: [0.4, 0.904, 0], color: '#eeeeee' }, { id: 'ring', shape: 'torus', r: 0.1, tube: 0.01, pos: [-0.3, 0.76, 0] }] }),
  c('add', { parts: [{ id: 'top', shape: 'sphere', r: 0.1, pos: [0, 2, 0] }] }, 'add-dup-refused'),
  c('update', { changes: [{ id: 'ring', pos: [-0.3, 0.86, 0] }] }),
  c('update', { changes: [{ id: 'nope', pos: [0, 0, 0] }] }, 'update-unknown-refused'),
  c('add', { parts: [{ id: 'ball', shape: 'sphere', r: 0.05, pos: [0, 0.05, 0.5] }] }, 'add-ball'),
  c('remove', { ids: ['ball'] }),
  c('view', { layout: 'quad', labels: true, focus: ['lamp', 'top'] }),
  c('tree', {}),
  c('get', {}),
  c('measure', {}, 'measure-3d-1'),
  c('measure', { ids: ['leg'] }, 'measure-3d-ids'),
  c('select', { ids: ['top'] }),
  c('mode', { mode: '2d' }, 'mode-2d'),
  c('set', { width: 400, height: 300, items: [
    { id: 'r1', kind: 'rect', x: 20, y: 20, w: 120, h: 80, fill: '#fde68a', radius: 6 },
    { id: 'e1', kind: 'ellipse', cx: 120, cy: 90, rx: 40, ry: 25, fill: '#bfdbfe' },
    { id: 'a1', kind: 'arrow', from: [160, 60], to: [300, 60] },
    { id: 'p1', kind: 'path', points: [[300, 200], [350, 250], [420, 220]], smooth: true },
    { id: 't1', kind: 'text', x: 20, y: 280, text: 'desk plan', size: 18 },
  ] }, 'set-2d'),
  c('add', { items: [{ id: 'l1', kind: 'line', from: [0, 150], to: [400, 150] }] }, 'add-2d'),
  c('update', { changes: [{ id: 'r1', w: 140 }] }, 'update-2d'),
  c('remove', { ids: ['l1'] }, 'remove-2d'),
  c('tree', {}, 'tree-2d'),
  c('measure', {}, 'measure-2d'),
  c('clear', {}, 'clear-2d'),
  c('mode', { mode: '3d' }, 'mode-3d-back'),
  c('gl', {}),
]
writeFileSync(new URL(`./drive-${tag}.json`, import.meta.url), JSON.stringify(calls))
