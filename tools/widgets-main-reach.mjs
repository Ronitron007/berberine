/**
 * The reach part of `tools/widgets-main.mjs` (`widget_reach.checks`): `widget_list` gives each widget with its status,
 * each tool gives `widget-off` for a widget that the user turned off, and `widget_turn_on` turns it on for good. It
 * starts the host again in the normal way, with a quarantine, and in safe mode, and it ends with a host in safe mode.
 * This module is not a check by itself.
 * @module tools/widgets-main-reach
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const ONE = 'reach-one'
const TWO = 'reach-two'
const GHOST = 'reach-ghost'
const ABOUT = 'A widget for a check of berberine.'
/** The widgets of the timing step, with ONE, TWO, sample, and the second widget of the main check. */
const LISTED = 20
const LIST_LIMIT_MS = 50

const codeOf = (answer) => answer.isError ? answer.body?.error?.code : 'ok'
const stepOf = (answer) => answer.body?.error?.nextStep ?? ''

/** Each tool of `widget_reach.errors`, called for `slug`. */
async function eachTool(call, slug) {
  const since = (await call('widget_changes')).body?.cursor
  const inputs = {
    widget_describe: { slug },
    widget_call: { slug, action: 'get' },
    widget_changes: { slug },
    widget_await: { since, slugs: [slug], timeoutMs: 1_000 },
    widget_screenshot: { slug },
    window_get: { slug },
    window_set: { slug, minimised: false },
  }
  const answers = {}
  for (const [name, input] of Object.entries(inputs)) answers[name] = await call(name, input)
  return answers
}

/** widget_reach.checks: the list, the errors, and the Turn on, in one host start. TWO is off at the end. */
async function turnOnPart({ call, route, waitRows, check, install, settingsFile, turnedOff }) {
  const rowOf = async (slug) => (await call('widget_list')).body?.widgets?.find((widget) => widget.slug === slug)
  await call('widget_call', { slug: ONE, action: 'add', args: { by: 4 }, requestId: 'reach-1' })
  const before = (await call('widget_changes', { slug: ONE })).body
  await call('window_set', { slug: ONE, minimised: true })
  const docked = await rowOf(ONE)
  check('widget_list gives a widget that is on with its status, its about, its revs, and minimised true while it is in the dock',
    docked?.status === 'on' && docked.about === ABOUT && docked.minimised === true && docked.rev === before.rev && typeof docked.programRev === 'number', JSON.stringify(docked))

  for (const slug of [ONE, TWO]) await route('main', 'turnOff', { slug })
  await waitRows((rows) => [ONE, TWO].every((slug) => rows.get(slug)?.status?.kind === 'turned-off'))
  await route('main', 'turnOn', { slug: TWO })
  await waitRows((rows) => rows.get(TWO)?.status?.kind === 'live')
  const { widgets } = (await call('widget_list')).body
  const statuses = widgets.map((widget) => widget.status)
  check('widget_list gives both widgets: the one that is off has its title and its about and no rev, and the rows that are on come first',
    JSON.stringify(widgets.find((widget) => widget.slug === ONE)) === JSON.stringify({ slug: ONE, title: 'Reach One', status: 'off', about: ABOUT })
      && widgets.find((widget) => widget.slug === TWO)?.status === 'on' && statuses.lastIndexOf('on') < statuses.indexOf('off')
      && !widgets.some((widget) => widget.slug === 'main' || widget.slug.endsWith('.b')), JSON.stringify(widgets))

  const off = await eachTool(call, ONE)
  check('each tool gives widget-off for a widget that is off, and its next step names widget_turn_on',
    Object.values(off).every((answer) => codeOf(answer) === 'widget-off' && answer.body.error.message === `${ONE} is turned off` && stepOf(answer).includes('widget_turn_on')),
    JSON.stringify(Object.fromEntries(Object.entries(off).map(([name, answer]) => [name, answer.body?.error ?? answer.body]))))
  const ghost = { ...await eachTool(call, GHOST), widget_turn_on: await call('widget_turn_on', { slug: GHOST }), main: await call('widget_turn_on', { slug: 'main' }) }
  check('each tool, and widget_turn_on, gives unknown-widget for a slug that does not exist, and widget_turn_on for main',
    Object.values(ghost).every((answer) => codeOf(answer) === 'unknown-widget'), JSON.stringify(Object.fromEntries(Object.entries(ghost).map(([name, answer]) => [name, codeOf(answer)]))))

  const settings = existsSync(settingsFile) ? readFileSync(settingsFile, 'utf8') : undefined
  writeFileSync(settingsFile, JSON.stringify({ modes: { window: false } }))
  const refused = await call('widget_turn_on', { slug: ONE })
  const panel = await call('widget_describe', { slug: ONE })
  if (settings === undefined) rmSync(settingsFile)
  else writeFileSync(settingsFile, settings)
  check('with modes.window false, widget_turn_on gives mode-off, and the next step of widget-off names the panel and not the tool',
    codeOf(refused) === 'mode-off' && codeOf(panel) === 'widget-off' && !stepOf(panel).includes('widget_turn_on') && stepOf(panel).includes('panel') && turnedOff().includes(ONE),
    JSON.stringify({ refused: refused.body, panel: panel.body, turnedOff: turnedOff() }))

  // Two calls at the same time: the second one finds no row to turn on in the queue, and gives the row too.
  const [on, twin] = await Promise.all([call('widget_turn_on', { slug: ONE }), call('widget_turn_on', { slug: ONE })])
  const read = await call('widget_call', { slug: ONE, action: 'get' })
  const after = (await call('widget_changes', { slug: ONE })).body
  check('widget_turn_on answers with the status on, also for two calls at the same time; a widget_call right after it works, the state is the one from before, and the window stays in the dock',
    codeOf(on) === 'ok' && on.body.slug === ONE && on.body.status === 'on' && on.body.minimised === true && twin.body?.status === 'on' && read.body?.result?.count === 4
      && JSON.stringify(after?.state) === JSON.stringify(before.state) && !turnedOff().includes(ONE),
    JSON.stringify({ on: on.body, twin: twin.body, read: read.body, before, after, turnedOff: turnedOff() }))

  const since = (await call('widget_changes')).body?.cursor
  const again = await call('widget_turn_on', { slug: ONE })
  const changes = (await call('widget_changes', { since })).body?.changes
  check('a second widget_turn_on gives the same row and changes nothing', JSON.stringify(again.body) === JSON.stringify(on.body) && changes?.length === 0, JSON.stringify({ again: again.body, changes }))

  const renewed = await install(ONE)
  check('widget_turn_on ends the stored Turn off: a later reinstall comes up on', renewed.body?.application === 'applied' && renewed.body.turnedOff === undefined && (await rowOf(ONE))?.status === 'on',
    JSON.stringify(renewed.body?.error ?? renewed.body?.turnedOff ?? renewed.body?.application))

  await route('main', 'turnOff', { slug: TWO })
  await waitRows((rows) => rows.get(TWO)?.status?.kind === 'turned-off')
  const reinstalled = await install(TWO)
  check('a reinstall of a widget that is off keeps it off, and its next step names widget_turn_on', reinstalled.body?.turnedOff?.code === 'turned-off'
    && /widget_turn_on/.test(reinstalled.body.nextStep ?? '') && (await rowOf(TWO))?.status === 'off', JSON.stringify(reinstalled.body?.error ?? reinstalled.body?.nextStep))
}

/** widget_reach.checks: widget_list with 20 widgets, one half of the added ones off, answers in at most 50 ms at the median. */
async function listTimePart({ call, route, check, install }) {
  const count = (await call('widget_list')).body.widgets.length
  const added = Array.from({ length: Math.max(0, LISTED - count) }, (_, index) => `reach-list-${String(index)}`)
  for (const slug of added) await install(slug)
  for (const slug of added.filter((_, index) => index % 2 === 0)) await route('main', 'turnOff', { slug })
  const times = []
  let rows = []
  for (let i = 0; i < 21; i += 1) {
    const from = performance.now()
    rows = (await call('widget_list')).body.widgets
    times.push(performance.now() - from)
  }
  const median = times.sort((a, b) => a - b)[10]
  const off = rows.filter((row) => row.status === 'off').length
  check(`widget_list with ${String(LISTED)} widgets answers in at most ${String(LIST_LIMIT_MS)} ms at the median`, rows.length >= LISTED && off >= 5 && median <= LIST_LIMIT_MS,
    JSON.stringify({ rows: rows.length, off, medianMs: Math.round(median * 10) / 10, maxMs: Math.round(times[20] * 10) / 10 }))
  for (const slug of added) await route('main', 'remove', { slug })
}

/**
 * @param {object} t route, waitRows, body, and check of the main check; connect gives an MCP client; restart starts the
 *   host again with more environment keys; inHost runs code in the host; home and work are its folders.
 */
export async function reachPart({ connect, restart, inHost, route, waitRows, body, check, home, work }) {
  let client
  const call = async (name, args = {}) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const start = async (env) => {
    await client?.close()
    if (env !== undefined) await restart(env)
    client = await connect()
  }
  const install = (slug) => {
    const dir = join(work, 'agent', slug)
    const title = slug === ONE ? 'Reach One' : slug
    for (const file of legacyTemplate(slug, title).body.files) {
      mkdirSync(dirname(join(dir, file.path)), { recursive: true })
      writeFileSync(join(dir, file.path), file.text)
    }
    return call('widget_install', { dir })
  }
  await start()
  const root = join(await inHost("return loader.ctx.get('pluginManager').profile.dir"), 'berberine-widgets')
  const turnedOff = () => JSON.parse(readFileSync(join(root, '.turned-off.json'), 'utf8'))
  const installed = [await install(ONE), await install(TWO)]
  check('the two widgets of the reach part install', installed.every((answer) => answer.body?.application === 'applied'), JSON.stringify(installed.map((answer) => answer.body?.error ?? answer.body?.application)))
  await turnOnPart({ call, route, waitRows, check, install, settingsFile: join(home, 'berberine', 'settings.json'), turnedOff })
  await listTimePart({ call, route, check, install })

  // A host start: the Turn on stays, and so does the Turn off.
  await start({})
  const rows = await waitRows((items) => items.get(ONE)?.status?.kind === 'live')
  const kept = (await call('widget_list')).body?.widgets ?? []
  check('after a host start, the widget that widget_turn_on turned on is on, and the other one is off',
    kept.find((widget) => widget.slug === ONE)?.status === 'on' && kept.find((widget) => widget.slug === TWO)?.status === 'off', JSON.stringify(kept))

  // A quarantine of both widgets, as a crash record writes it: with no hash, it holds each version of the files.
  const quarantineFile = join(home, 'berberine', 'quarantine.json')
  const ids = await Promise.all([ONE, TWO].map(async (slug) => (await route('main', 'widget', { slug })).body?.result?.rows?.[0]?.entryId))
  writeFileSync(quarantineFile, JSON.stringify([ONE, TWO].map((slug, index) => ({ row: ids[index], slugs: [slug], reason: 'the check stopped it', at: Date.now(), root: null, hash: null }))))
  await start({})
  await waitRows((items) => items.get(ONE)?.status?.kind === 'failed')
  const failed = (await call('widget_list')).body?.widgets?.find((widget) => widget.slug === ONE)
  const held = [await call('widget_turn_on', { slug: ONE }), await call('widget_turn_on', { slug: TWO })]
  check('widget_list gives a quarantined widget with the status failed and the reason, and widget_turn_on refuses it with widget-failed, also when it is off, and changes nothing',
    failed?.status === 'failed' && failed.failed.includes('the check stopped it') && failed.title === 'Reach One' && held.every((answer) => codeOf(answer) === 'widget-failed' && answer.body.error.message.includes('the check stopped it'))
      && turnedOff().includes(TWO), JSON.stringify({ ids, rows: rows.get(ONE)?.status, failed, held: held.map((answer) => answer.body), turnedOff: turnedOff() }))

  const { widget_screenshot: _shot, window_get: _get, window_set: _set, ...dead } = await eachTool(call, ONE)
  check('agent_fixes.errors: describe, call, changes, and await give widget-failed for a quarantined widget, with its folder and a next step to widget_reload',
    Object.values(dead).every((answer) => codeOf(answer) === 'widget-failed' && answer.body.error.message.includes('the check stopped it') && answer.body.error.source === join(work, 'agent', ONE) && stepOf(answer).includes('widget_reload')),
    JSON.stringify(Object.fromEntries(Object.entries(dead).map(([name, answer]) => [name, answer.body?.error ?? answer.body]))))

  rmSync(quarantineFile, { force: true })
  await start({ BERBERINE_SAFE_MODE: '1' })
  await waitRows((items) => items.get(ONE)?.status?.kind === 'safe-mode')
  const safe = (await call('widget_list')).body?.widgets?.find((widget) => widget.slug === ONE)
  const refused = [await call('widget_turn_on', { slug: ONE }), await call('widget_turn_on', { slug: TWO })]
  check('in safe mode, widget_list gives the status safe-mode with the message, and widget_turn_on refuses with safe-mode and changes nothing',
    safe?.status === 'safe-mode' && safe.off?.reason === 'safe-mode' && refused.every((answer) => codeOf(answer) === 'safe-mode') && turnedOff().includes(TWO),
    JSON.stringify({ safe, refused: refused.map((answer) => answer.body), turnedOff: turnedOff() }))
  for (const slug of [ONE, TWO]) await route('main', 'remove', { slug })
  await client.close()
}
