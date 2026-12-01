// Runs the host half with a fake ctx (no host): bundles src/index.ts with esbuild and calls the actions in order.
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const Q = '<work>/port-quickdraw'
const R = '<repo>/'
const req = createRequire(R + 'deepwidgets/mcp/package.json')
const esbuild = req('esbuild')
await esbuild.build({ entryPoints: [`${Q}/quickboard/src/index.ts`], outfile: `${Q}/tch/out.mjs`, bundle: true, platform: 'node', format: 'esm', nodePaths: [`${Q}/home/deepwidgets/kit/current/node_modules`], logLevel: 'error' })
const mod = await import(pathToFileURL(`${Q}/tch/out.mjs`).href)
let def
mod.apply({ widgets: { register: (d) => { def = d; return async () => {} } }, logger: console })
let state = structuredClone(def.initialState)
const run = async (name, args = {}) => {
  const a = def.actions.find((x) => x.name === name)
  const parsed = a.args ? a.args.parse(args) : args
  try {
    const out = await a.handler(parsed, { get state() { return state }, update: async (fn) => { state = fn(state); return state }, signal: new AbortController().signal })
    return out
  } catch (e) { return { error: String(e.message ?? e) } }
}
const log = []
const step = async (name, args) => { const out = await run(name, args); log.push({ name, args, out }); console.log(name, JSON.stringify(out?.lines ?? out?.error ?? out).slice(0, 400)) }
await step('add', { elements: [
  { type: 'rectangle', id: 'api', x: 80, y: 80, width: 180, height: 80, label: 'API', fill: '#a5d8ff' },
  { type: 'ellipse', id: 'db', x: 420, y: 80, width: 160, height: 90, label: 'Database', fill: '#b2f2bb' },
  { type: 'arrow', id: 'a1', from: 'api', to: 'db', label: 'SQL' },
  { type: 'text', id: 'title', x: 80, y: 20, text: 'Agent drew this', fontSize: 24 },
] })
await step('tree')
await step('add', { elements: [{ type: 'rectangle', id: 'api', x: 0, y: 0 }] })
await step('update', { changes: [{ id: 'db', x: 460, y: 260, fill: '#ffc9c9' }, { id: 'api', label: 'API v2' }] })
await step('update', { changes: [{ id: 'nope', x: 1 }] })
await step('tree')
await step('sync', { put: [{ ...state.records.api, x: 120, y: 300 }], removed: [] })
await step('tree')
await step('add', { elements: [{ type: 'freedraw', points: [[10, 10], [30, 40], [60, 20]], color: 'red' }, { type: 'note', x: 700, y: 80, text: 'hi' }] })
await step('remove', { ids: ['db'] })
await step('tree')
await step('clear')
await step('tree')
writeFileSync(`${Q}/answers/node-host-test.json`, JSON.stringify(log, null, 1))
