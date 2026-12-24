/**
 * Compare threejs-lang with the 3D Visualizer (`scene_slot.comparison`). It bundles bench/page.ts and opens it in headless
 * Chrome on the real GPU, one new page for each run, the two sides in turn. Each side has its own browser, and one run that
 * does not count fills its shader cache, as in an app that was open before. In the long streams the two sides run at the same
 * time: the visualizer does no work until its text ends, and by then threejs-lang is done. It writes results/<time>.json.
 *   OPENUI_SRC=<openui checkout> WORK=<npm folder> node bench/run.mjs [--quick | --profile]
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus, loadavg } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { base, esbuild } from '../build-vendor.mjs'
import { programs, VIZ } from './programs.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const need = createRequire(join(resolve(process.env.WORK), 'x.js'))
const { chromium } = need('playwright-core')
const { encode, decode } = need('gpt-tokenizer')
const quick = process.argv.includes('--quick'), profile = process.argv.includes('--profile')
const SIDES = ['lang', 'visualizer'], SIZE = { width: 900, height: 600 }

/** The speed of a real answer: a recorded stream of claude-opus-5-5 in the openui repository, in tokens of this tokenizer. */
const recording = JSON.parse(readFileSync(resolve(process.env.OPENUI_SRC, 'examples/threejs-showcase/recordings/mechanical-watch.json'), 'utf8')).chunks
const RATE = encode(recording.map((one) => one.text).join('')).length / (recording.at(-1).t / 1000)

const pieces = (text) => encode(text).map((token) => decode([token]))
const sides = Object.fromEntries(Object.entries(programs).map(([name, one]) => [name, { ...one, pieces: Object.fromEntries(SIDES.map((side) => [side, pieces(one[side])])) }]))
for (const one of Object.values(sides)) for (const side of SIDES) if (one.pieces[side].join('') !== one[side]) throw new Error('the pieces do not give the text')

const viz = { name: 'viz', setup(build) {
  build.onResolve({ filter: /^viz\// }, (a) => ({ path: join(VIZ, a.path.slice(4)) }))
  // Both renderers use one copy of three.js, so one hook sees both. The files are the same, byte for byte.
  build.onResolve({ filter: /^\.\/(vendor\/)?three\.module\.js$/ }, (a) => a.importer.startsWith(VIZ) ? ({ path: need.resolve('three').replace('three.cjs', 'three.module.js') }) : undefined)
} }
const same = ['three.core.js', 'three.module.js'].every((file) => readFileSync(join(VIZ, 'page/vendor', file)).equals(readFileSync(need.resolve('three').replace('three.cjs', file))))
if (!same) throw new Error('the two copies of three.js differ')
const { outputFiles } = await esbuild.build({ ...base, plugins: [viz, ...base.plugins], entryPoints: [join(HERE, 'page.ts')], format: 'iife', platform: 'browser', minify: !profile, write: false, define: { 'process.env.NODE_ENV': '"production"' } })
const HTML = `<!doctype html><style>html,body{margin:0;background:#fff}#host{width:900px;height:600px}.openui-three-root{padding:0!important}.oui3-figure{border:0!important}.oui3-figure-title{display:none}.oui3-figure-viewport{height:600px!important}</style><div id="host"></div>`

const folder = mkdtempSync(join(resolve(process.env.WORK), 'chrome-'))
const browsers = Object.fromEntries(await Promise.all(SIDES.map(async (side) => [side, await chromium.launchPersistentContext(join(folder, side), { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'], viewport: SIZE, deviceScaleFactor: 2 })])))
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const out = join(HERE, '../results'); mkdirSync(out, { recursive: true })

/** Print the functions with the most time of their own. */
function limiter(title, { nodes, samples, timeDeltas }) {
  const own = new Map(), byId = new Map(nodes.map((one) => [one.id, one.callFrame.functionName || '(no name)']))
  samples.forEach((id, i) => { const name = byId.get(id); own.set(name, (own.get(name) ?? 0) + timeDeltas[i] / 1000) })
  console.log(title, [...own].filter(([name]) => name !== '(idle)').sort((a, b) => b[1] - a[1]).slice(0, 7).map(([name, ms]) => `${name} ${ms.toFixed(0)} ms`).join(', '))
}

async function run({ object, mode, animate, extras }, side, picture) {
  const context = browsers[side], page = await context.newPage()
  const failures = []; page.on('pageerror', (error) => failures.push(String(error)))
  await page.route('http://bench.test/', (route) => route.fulfill({ contentType: 'text/html', body: HTML }))
  await page.goto('http://bench.test/')
  await page.evaluate(outputFiles[0].text)
  const cdp = await context.newCDPSession(page); await cdp.send('Performance.enable')
  const work = async () => (await cdp.send('Performance.getMetrics')).metrics.find((one) => one.name === 'TaskDuration').value * 1000
  const gpu = await page.evaluate(() => window.bench.gpu())
  await page.evaluate(([kind, on]) => window.bench.open(kind, on), [side, animate])
  await page.waitForTimeout(400)
  const one = sides[object], cut = mode === 'stopped' ? 0.5 : 1
  if (profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.start') }
  const before = await work()
  const sent = await page.evaluate((a) => window.bench.send(...a), [one.pieces[side], mode === 'whole' ? 0 : RATE, one.count, cut])
  const times = await page.evaluate((limit) => window.bench.settle(limit), mode === 'stopped' ? 1500 : 8000)
  const result = { object, mode, animate, side, gpu, ...sent, ...times, work: await work() - before, load: loadavg()[0] }
  if (profile) limiter(`${object} ${animate ? 'animated' : 'plain'} ${side}`, (await cdp.send('Profiler.stop')).profile)
  await page.waitForTimeout(600)
  Object.assign(result, await page.evaluate(() => window.bench.state()), { failures })
  if (picture) await page.screenshot({ path: join(out, `${stamp}-${object}-${mode}-${side}.png`) })
  if (extras) {
    await page.evaluate(() => window.bench.frames())
    const from = await work(); await page.waitForTimeout(2000)
    result.idle = { frames: (await page.evaluate(() => window.bench.frames())).length, work: await work() - from }
    await page.evaluate(() => window.bench.time())
    await page.mouse.move(450, 300); await page.mouse.down()
    for (let step = 0; step < 60; step++) { await page.mouse.move(450 + 3 * step, 300 + step); await page.waitForTimeout(8) }
    result.drag = await page.evaluate(() => window.bench.frames())
    await page.mouse.up()
  }
  await page.close()
  return result
}

const short = quick || profile
const count = (runs, extras = 0) => (short ? { runs: 1, extras: quick ? 1 : 0 } : { runs, extras })
const whole = { mode: 'whole', animate: true }, plain = { mode: 'whole', animate: false }
const plan = [
  { object: 'table', ...whole, ...count(10, 5) }, { object: 'v12', ...whole, ...count(10, 5) },
  { object: 'table', ...plain, ...count(10) }, { object: 'v12', ...plain, ...count(10) },
  ...(profile ? [] : [{ object: 'table', mode: 'stream', animate: true, ...count(7) }, { object: 'v12', mode: 'stream', animate: true, together: true, ...count(5) }, { object: 'v12', mode: 'stopped', animate: true, together: true, ...count(5) }]),
]
const show = (one) => { console.log(one.object, one.mode, one.warmup ? 'cold' : one.animate ? 'animated' : 'plain', one.side, 'first', Math.round(one.first), 'whole', Math.round(one.whole), 'build', Math.round(one.build), 'work', Math.round(one.work), 'full', one.full, 'errors', one.errors.length + one.failures.length); return one }
const results = []
for (const object of Object.keys(sides)) for (const side of SIDES) results.push({ ...show({ ...await run({ object, ...whole }, side), warmup: true }) })
for (const item of plan) for (let at = 0; at < item.runs; at++) {
  const order = at % 2 ? [...SIDES].reverse() : SIDES
  const one = (side) => run({ ...item, extras: at < item.extras }, side, !short && at === 0 && item.animate).then(show)
  if (item.together) results.push(...await Promise.all(order.map(one)))
  else for (const side of order) results.push(await one(side))
}
await Promise.all(Object.values(browsers).map((one) => one.close()))

/** A run with its whole text shows each part at full size, and it has both times and no error. */
for (const one of results) {
  if (one.mode !== 'stopped' && !(one.first > 0 && one.whole > 0 && one.full === sides[one.object].count && one.errors.length + one.failures.length === 0)) throw new Error(`${one.object} ${one.mode} ${one.side} did not finish`)
}

/** Each part has the same box on both sides, or the comparison is not valid. */
const gaps = Object.keys(sides).map((object) => {
  const [a, b] = SIDES.map((side) => results.find((one) => one.object === object && one.mode === 'whole' && one.side === side).boxes)
  if (a.length !== b.length || a.length !== sides[object].count) throw new Error(`${object}: ${a.length} parts and ${b.length} parts`)
  const gap = Math.max(...a.flatMap((one, i) => one.map((n, j) => Math.abs(n - b[i][j]))))
  if (!(gap < 0.01)) throw new Error(`${object}: the boxes differ by ${gap}`)
  return [object, gap]
})
const facts = { date: stamp, cpu: cpus()[0].model, gpu: results[0].gpu, chrome: execFileSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--version'], { encoding: 'utf8' }).trim(), size: { ...SIZE, ratio: 2 }, rate: RATE, tokenizer: 'gpt-tokenizer', gaps: Object.fromEntries(gaps),
  texts: Object.fromEntries(Object.entries(sides).map(([name, one]) => [name, Object.fromEntries(SIDES.map((side) => [side, { characters: one[side].length, tokens: one.pieces[side].length }]))])) }
if (!short) writeFileSync(join(out, `${stamp}.json`), JSON.stringify({ facts, results: results.map(({ boxes, gpu, ...rest }) => rest) }))
console.log(JSON.stringify(facts), short ? 'all checks pass' : join(out, `${stamp}.json`))
