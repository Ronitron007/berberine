import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const HELD = 'main-held'
const GONE = 'main-gone'
const BAD = '{"rev":7,"data":'

export function database(home, run) {
  const db = new DatabaseSync(join(home, 'storages', 'widgets.db'))
  try {
    return run(db)
  } finally {
    db.close()
  }
}

const spoil = (home) => database(home, (db) => {
  for (const slug of [HELD, GONE]) db.prepare('UPDATE u_widgets_state SET value = ? WHERE key = ?').run(BAD, slug)
})

const asideOf = (home, slug) => database(home, (db) => db.prepare('SELECT value FROM u_widgets_aside').all().map((row) => JSON.parse(row.value)).filter((record) => record.key === slug))

const writesOf = (home) => ['cordis.patch.yml', 'package.json'].map((name) => statSync(join(home, 'profiles', 'web', name)).mtimeMs)

const turnsOf = (home, slug) => readdirSync(join(home, 'berberine', 'events'))
  .filter((name) => name.endsWith('.jsonl'))
  .flatMap((name) => readFileSync(join(home, 'berberine', 'events', name), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)))
  .filter((line) => line.event === 'turned' && line.widget === slug).length

function writeSource(work, slug, title) {
  const dir = join(work, 'agent', slug)
  for (const file of legacyTemplate(slug, title).body.files) {
    mkdirSync(dirname(join(dir, file.path)), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  return dir
}

export async function heldPart({ connect, stop, start, route, waitRows, body, check, home, work }) {
  let client
  const call = async (name, args) => body(await client.callTool({ name, arguments: args }))
  const restart = async (between = () => {}) => {
    await client?.close()
    await stop()
    between()
    await start()
    client = await connect()
  }
  const add = (slug, requestId) => call('widget_call', { slug, action: 'add', args: { by: 3 }, requestId })
  const statusOf = async (slug, kind) => (await waitRows((rows) => rows.get(slug)?.status?.kind === kind)).get(slug)?.status
  const state = async (slug) => call('widget_changes', { slug })
  const main = async (action, slug) => (await route('main', action, { slug })).body?.result

  await restart()
  for (const slug of [HELD, GONE]) {
    const installed = await call('widget_install', { dir: writeSource(work, slug, slug) })
    const added = await add(slug, `${slug}-1`)
    check(`start_fresh: ${slug} installs and saves its state`, installed?.application === 'applied' && added?.error === undefined, JSON.stringify([installed?.error, added?.error]))
  }
  const works = await main('startFresh', HELD)
  check('start_fresh: a widget that works gives not-held and keeps its state', works?.code === 'not-held' && (await state(HELD))?.rev === 1, JSON.stringify(works))

  await restart(() => { spoil(home) })
  const held = await statusOf(HELD, 'failed')
  check('start_fresh: after a start with an unreadable state, the panel gets dataHeld and the reason', held?.dataHeld === true && held.reason.includes('cannot be read'), JSON.stringify(held))

  const over = await call('widget_install', { dir: writeSource(work, HELD, 'New title') })
  const after = await statusOf(HELD, 'failed')
  check('start_fresh: an install over a held widget gives data-held with the reason, and the old bundle stays',
    over?.error?.code === 'data-held' && over.error.message.includes('cannot be read') && over.error.nextStep.includes('Start fresh') && after?.dataHeld === true, JSON.stringify(over))
  const reload = await main('reload', HELD)
  check('start_fresh: Reload of a held widget gives the same reason', reload?.code === 'data-held', JSON.stringify(reload))

  await main('turnOff', HELD)
  const off = await main('startFresh', HELD)
  const untouched = asideOf(home, HELD)
  await main('turnOn', HELD)
  const still = await statusOf(HELD, 'failed')
  check('start_fresh: a held widget that is turned off gives no-row, and Turn on shows it held as before',
    off?.code === 'no-row' && untouched[0]?.released === undefined && still?.dataHeld === true, JSON.stringify({ off, untouched, still }))

  const before = { writes: writesOf(home), turns: turnsOf(home, HELD) }
  const fresh = await main('startFresh', HELD)
  const live = (await waitRows((rows) => rows.get(HELD)?.status?.kind === 'live')).get(HELD)
  const first = await state(HELD)
  const added = await add(HELD, `${HELD}-2`)
  check('start_fresh: Start fresh gives a working widget with its initial state and no host start',
    fresh?.ok === true && live?.status.kind === 'live' && live.title === HELD && first?.rev === 0 && added?.error === undefined, JSON.stringify({ fresh, live, first, added }))
  check('start_fresh: Start fresh writes no profile file, so a stop of the host can not leave the widget off, and it records no Turn on',
    before.turns === 2 && JSON.stringify(before) === JSON.stringify({ writes: writesOf(home), turns: turnsOf(home, HELD) }), JSON.stringify({ before, after: { writes: writesOf(home), turns: turnsOf(home, HELD) } }))
  const kept = asideOf(home, HELD)
  check('start_fresh: the old text stays, with the time of the release', kept.length === 1 && kept[0].text === BAD && typeof kept[0].released === 'number', JSON.stringify(kept))

  const removed = await main('remove', GONE)
  const again = await call('widget_install', { dir: writeSource(work, GONE, GONE) })
  const goneHeld = await statusOf(GONE, 'failed')
  check('start_fresh: a held widget that the user removed installs again, stays held, and the answer warns',
    removed?.ok === true && again?.application === 'applied' && again.warnings.some((line) => line.includes('Start fresh')) && goneHeld?.dataHeld === true, JSON.stringify({ removed, again, goneHeld }))
  const goneFresh = await main('startFresh', GONE)
  check('start_fresh: Start fresh works for it too', goneFresh?.ok === true && await statusOf(GONE, 'live') !== undefined, JSON.stringify(goneFresh))

  await restart()
  const next = await statusOf(HELD, 'live')
  check('start_fresh: after one more start the widget works with its new state', next !== undefined && (await state(HELD))?.rev === 1 && asideOf(home, HELD).length === 1, JSON.stringify({ next, state: await state(HELD) }))
  const hidden = await call('widget_call', { slug: 'main', action: 'startFresh', args: { slug: HELD }, requestId: 'held-main' })
  check('start_fresh: no agent can call it', hidden?.error?.code === 'unknown-widget', JSON.stringify(hidden))
  for (const slug of [HELD, GONE]) await call('widget_remove', { slug })
  await client.close()
}
