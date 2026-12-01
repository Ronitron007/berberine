// Writes drive-<tag>-<set>.json: an agent widget_call sequence for quickboard, the same args as the Excalidraw port
// (port-excalidraw/drive.mjs) where Quickdraw allows. Usage: node drive.mjs <tag> <set>
import { mkdirSync, writeFileSync } from 'node:fs'
const [tag, which = 'basic'] = process.argv.slice(2)
const A = new URL(`./answers/${tag}/`, import.meta.url).pathname
mkdirSync(A, { recursive: true })
const c = (action, args, name = action) => ['widget_call', { slug: 'quickboard', action, args }, `${A}${name}.json`]
const sets = {
  basic: [
    ['widget_describe', { slug: 'quickboard' }, `${A}describe.json`],
    c('guide', {}),
    c('add', { elements: [
      { type: 'rectangle', id: 'api', x: 80, y: 80, width: 180, height: 80, label: 'API', fill: '#a5d8ff' },
      { type: 'ellipse', id: 'db', x: 420, y: 80, width: 160, height: 90, label: 'Database', fill: '#b2f2bb' },
      { type: 'arrow', id: 'a1', from: 'api', to: 'db', label: 'SQL' },
      { type: 'text', id: 'title', x: 80, y: 20, text: 'Agent drew this', fontSize: 24 },
    ] }, 'add-1'),
    c('tree', {}, 'tree-1'),
  ],
  more: [
    c('add', { elements: [
      { type: 'diamond', id: 'cache', x: 420, y: 260, width: 140, height: 100, label: 'Cache', fill: '#ffec99' },
      { type: 'arrow', id: 'a2', from: 'api', to: 'cache' },
    ] }, 'add-2-bind-existing'),
    c('add', { elements: [{ type: 'rectangle', id: 'api', x: 0, y: 0 }] }, 'add-dup-refused'),
    c('update', { changes: [{ id: 'db', x: 460, backgroundColor: '#ffc9c9' }] }, 'update-excalidraw-field-refused'),
    c('update', { changes: [{ id: 'db', x: 460, fill: '#ffc9c9' }, { id: 'api', label: 'API v2' }] }, 'update-1'),
    c('update', { changes: [{ id: 'nope', x: 1 }] }, 'update-unknown-refused'),
    c('tree', {}, 'tree-2'),
  ],
  remove: [
    c('add', { elements: [{ type: 'rectangle', id: 'tmp', x: 700, y: 400, label: 'temp' }] }, 'add-tmp'),
    c('remove', { ids: ['tmp'] }, 'remove-tmp'),
    c('add', { elements: [{ type: 'rectangle', id: 'tmp', x: 700, y: 400, label: 'temp again' }] }, 'add-tmp-again'),
    c('remove', { ids: ['tmp'] }, 'remove-tmp-again'),
    c('tree', {}, 'tree-3'),
    c('get', {}, 'get-1'),
  ],
  // The hidden-window case: each call must give its full answer at once, and get must hold the new records.
  hidden: [
    c('add', { elements: [
      { type: 'rectangle', id: 'h1', x: 80, y: 420, width: 160, height: 70, label: 'Hidden add', fill: '#d0bfff' },
      { type: 'arrow', id: 'ha', from: 'cache', to: 'h1', label: 'while hidden' },
    ] }, 'add-hidden'),
    c('update', { changes: [{ id: 'h1', x: 140, y: 460, label: 'Hidden update' }] }, 'update-hidden'),
    c('add', { elements: [{ type: 'note', id: 'hn', x: 700, y: 300, text: 'to remove' }] }, 'add-note-hidden'),
    c('remove', { ids: ['hn'] }, 'remove-hidden'),
    c('get', {}, 'get-hidden'),
    c('tree', {}, 'tree-hidden'),
  ],
  covered: [
    c('add', { elements: [{ type: 'star', id: 'cv', x: 700, y: 420, width: 100, height: 100, label: 'cov', color: 'orange' }] }, 'add-covered'),
    c('update', { changes: [{ id: 'cv', x: 720 }] }, 'update-covered'),
    c('get', {}, 'get-covered'),
    c('tree', {}, 'tree-covered'),
  ],
  move: [
    c('update', { changes: [{ id: 'cache', x: 640, y: 120 }] }, 'update-move-cache'),
    c('tree', {}, 'tree-move'),
  ],
  tree: [c('tree', {}, 'tree-now'), c('get', {}, 'get-now')],
  clear: [c('clear', {}, 'clear'), c('tree', {}, 'tree-clear')],
}
writeFileSync(new URL(`./drive-${tag}-${which}.json`, import.meta.url), JSON.stringify(sets[which]))
