#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Host, checks, outside, short, writeWidget } from '../.agents/skills/widget-state-models/widget_install/replay/lib.mjs'
import { legacyTemplateText } from './fixtures/legacy-widget-template.mjs'
import { writtenLines } from './written-lines.mjs'

const SLUG = 'events-check'
const SECRET = 41_739_205
const AGENT = 'agent:FV Replay'
const work = mkdtempSync(join(process.env.WIDGETS_EVENTS_TMP ?? tmpdir(), 'widgets-events-'))
const host = new Host(work)
const { check, done } = checks('widgets-events')
const { folder, text, lines } = writtenLines(host.home, 'events')

async function eventsOf(work) {
  const before = lines().length
  const answer = await work()
  await new Promise((resolve) => { setTimeout(resolve, 150) })
  return { answer, events: lines().slice(before) }
}

const HEAD = new Set(['time', 'version', 'event', 'widget', 'by', 'agent', 'agentId'])
const extraOf = (line) => Object.fromEntries(Object.entries(line).filter(([key]) => !HEAD.has(key)))
const wordsOf = (line) => [line.event, line.widget ?? null, line.by === 'agent' ? `${line.by}:${line.agent}` : line.by, extraOf(line)]
const same = (events, expected) => JSON.stringify(events.map(wordsOf)) === JSON.stringify(expected)

async function step(name, work, expected) {
  const { answer, events } = await eventsOf(work)
  check(name, same(events, expected), short({ events, answer }))
}

const post = (path, body) => fetch(`${host.base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: host.cookie }, body: JSON.stringify(body) }).then((answer) => answer.json())
const panel = (action, args) => post('/api/widgets/main/call', { action, args })
const setSwitch = (on) => panel('setTraceCalls', { on })

try {
  await host.start()
  const ins = await host.inspector()
  const source = legacyTemplateText(SLUG, 'Events check')
  const good = writeWidget(work, SLUG, source)
  const refused = writeWidget(work, 'refused', source, (code) => `${code}\nconst broken: number = 'text'\n`)
  const install = (dir) => host.call('widget_install', { dir })

  await step('a refused install has its error code and no text of the code', () => install(refused), [['changed', null, AGENT, { how: 'install', result: 'gate-failed' }]])
  await step('an install of a new widget is new', () => install(good), [['changed', SLUG, AGENT, { how: 'install', result: 'ok', isNew: true }]])
  await step('a reload is not new', () => host.call('widget_reload', { slug: SLUG }), [['changed', SLUG, AGENT, { how: 'reload', result: 'ok', isNew: false }]])
  await step('a reload in the panel is of the user', () => panel('reload', { slug: SLUG }), [['changed', SLUG, 'user', { how: 'reload', result: 'ok', isNew: false }]])
  await step('a window change of an agent has one line for each part', () => host.call('window_set', { slug: SLUG, minimised: true, layer: 'normal' }), [['window', SLUG, AGENT, { did: 'minimise' }], ['window', SLUG, AGENT, { did: 'layer' }]])
  await step('a window change through the route is of the user', () => post(`/api/widget-windows/${SLUG}`, { minimised: false, x: SECRET, y: 7 }), [['window', SLUG, 'user', { did: 'open' }], ['window', SLUG, 'user', { did: 'move' }]])
  await step('a Minimise in the panel is of the user', () => panel('minimise', { slug: SLUG }), [['window', SLUG, 'user', { did: 'minimise' }]])
  await step('the same window change again gives no line', () => host.call('window_set', { slug: SLUG, minimised: true }), [])
  await step('a Turn off of an agent', () => host.call('widget_turn_off', { slug: SLUG }), [['turned', SLUG, AGENT, { on: false }]])
  await step('a Turn on in the panel', () => panel('turnOn', { slug: SLUG }), [['turned', SLUG, 'user', { on: true }]])
  await step('a query of an agent gives no line', () => host.call('widget_call', { slug: 'sample', action: 'get' }), [])
  const act = () => host.call('widget_call', { slug: 'sample', action: 'add', args: { by: SECRET }, requestId: `events-${Math.random()}` })
  await new Promise((resolve) => { setTimeout(resolve, Date.now() % 60_000 > 55_000 ? 6_000 : 0) })
  await step('two actions of an agent in a minute give one line', async () => [await act(), await act()], [['acted', 'sample', AGENT, {}]])
  await step('an install of the app is of the app', () => outside(ins, `const own = Reflect.get(wc.ctx.get('widgetInstaller'), 'installer'); await own.install(${JSON.stringify(good)}, { by: 'app' })`), [['changed', SLUG, 'app', { how: 'install', result: 'ok', isNew: false }]])
  await step('a remove of an agent', () => host.call('widget_remove', { slug: SLUG }), [['removed', SLUG, AGENT, {}]])

  const types = writtenLines(host.home, 'calls').lines().filter(({ tool }) => tool === 'widget_call').map(({ action, type }) => `${action} ${type}`)
  check('a recorded widget_call has the type of its action', JSON.stringify([...new Set(types)]) === JSON.stringify(['get fetch', 'add mutate']), short(types))

  const written = lines()
  check('each line has a time and the version', written.every(({ time, version }) => !Number.isNaN(Date.parse(time)) && typeof version === 'string' && version !== 'unknown'), short(written[0]))
  check('no line has a value of a call, a position, or a folder', !text().includes(String(SECRET)) && !text().includes(work))

  await setSwitch(false)
  await step('the switch of the Activity tab stops the events', () => host.call('window_set', { slug: 'sample', layer: 'normal' }), [])
  await setSwitch(true)
  const cleared = await panel('clearCalls', {})
  check('Clear of the calls keeps the events', cleared.result?.cleared === true && lines().length === written.length, short(cleared))
  const activity = await panel('calls', {})
  check('the Activity tab gets the folder of the events', activity.result?.eventsFolder === folder, short(activity.result?.eventsFolder))

  await host.stop()
  const blocked = new Host(join(work, 'blocked'))
  await blocked.start()
  await blocked.stop()
  const place = join(blocked.home, 'berberine', 'events')
  rmSync(place, { recursive: true, force: true })
  writeFileSync(place, 'a file is in the way')
  await blocked.start()
  try {
    const answers = [await blocked.call('window_set', { slug: 'sample', layer: 'normal' }), await blocked.call('window_set', { slug: 'sample', layer: 'top' })]
    check('a change works when the events can not be written', answers.every(({ isError }) => !isError), short(answers))
    const warnings = readFileSync(blocked.log, 'utf8').split('\n').filter((line) => line.includes('the record of the widget events'))
    check('the host logs one warning', warnings.length === 1, short(warnings))
  } finally {
    await blocked.stop()
  }
} finally {
  await host.stop()
}
done(work)
