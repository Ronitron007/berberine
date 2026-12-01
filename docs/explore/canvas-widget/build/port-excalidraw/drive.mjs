// Writes drive-<tag>.json: an agent widget_call sequence for the board. Usage: node drive.mjs <tag> <set>
import { mkdirSync, writeFileSync } from 'node:fs'
const [tag, which = 'basic'] = process.argv.slice(2)
const A = new URL(`./answers/${tag}/`, import.meta.url).pathname
mkdirSync(A, { recursive: true })
const c = (action, args, name = action) => ['widget_call', { slug: 'board', action, args }, `${A}${name}.json`]
const sets = {
  basic: [
    ['widget_describe', { slug: 'board' }, `${A}describe.json`],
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
    c('tree', {}, 'tree-after-convert'),
    c('add', { elements: [
      { type: 'diamond', id: 'cache', x: 420, y: 260, width: 140, height: 100, label: 'Cache', fill: '#ffec99' },
      { type: 'arrow', id: 'a2', from: 'api', to: 'cache' },
    ] }, 'add-2-bind-existing'),
    c('add', { elements: [{ type: 'rectangle', id: 'api', x: 0, y: 0 }] }, 'add-dup-refused'),
    c('update', { changes: [{ id: 'db', x: 460, backgroundColor: '#ffc9c9' }, { id: 'api', label: 'API v2' }] }, 'update-1'),
    c('update', { changes: [{ id: 'nope', x: 1 }] }, 'update-unknown-refused'),
    c('tree', {}, 'tree-2'),
  ],
  remove: [
    c('add', { elements: [{ type: 'rectangle', id: 'tmp', x: 700, y: 400, label: 'temp' }] }, 'add-tmp'),
    c('remove', { ids: ['tmp'] }, 'remove-tmp'),
    c('tree', {}, 'tree-3'),
    c('get', {}, 'get-1'),
  ],
  clear: [c('clear', {}, 'clear'), c('tree', {}, 'tree-clear')],
}
writeFileSync(new URL(`./drive-${tag}-${which}.json`, import.meta.url), JSON.stringify(sets[which]))
