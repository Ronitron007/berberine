#!/usr/bin/env node
/**
 * Host check of the kit matching switches of the main widget (spec kit_matching, S10, unit 5; plan finding 22). It starts
 * the CLI host of this checkout with a new home, and calls the query `settings` and the mutation `setKitMatching` of
 * `main` through POST /api/widgets/main/call, as the page of main does.
 * - No key in the settings file: `settings.kitMatching` is ok with `set` false and no switch, and no mode of `modes` is a kit matching switch.
 * - The first change, scanAtInstall true, writes both keys: askFirst false and scanAtInstall true. The file keeps its other keys.
 * - The next change, askFirst true, gives both true, and the file keeps its other keys.
 * - The switches turn off as well as on: scanAtInstall false, then askFirst false. Each false is written, not dropped, and with
 *   both keys false `set` stays true, so the section does not show "Not set".
 * - A call with no switch refuses with status 422, and the file stays as it was.
 * - A settings file that does not parse: `settings.kitMatching` has `error`, setKitMatching refuses with settings-unreadable,
 *   the file stays as it was, and the other sections of `settings` still answer.
 * Prints `widgets-kit-matching-main: pass` and exits 0 only when every check passes.
 * Needs `corepack pnpm run build:artifacts` first. A run starts a host: it waits for a ticket of the smoke queue.
 * It does not use port 47615.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Host, checks, short } from '../.agents/skills/widget-state-models/widget_install/replay/lib.mjs'

const work = mkdtempSync(join(process.env.WIDGETS_KIT_MATCHING_TMP ?? tmpdir(), 'widgets-kit-matching-main-'))
const host = new Host(work)
const { check, done } = checks('widgets-kit-matching-main')
const file = join(host.home, 'berberine', 'settings.json')

/** One action of main through its call route, as a page calls it. */
async function route(action, args = {}) {
  const answer = await fetch(`${host.base}/api/widgets/main/call`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: host.cookie }, body: JSON.stringify({ action, args }) })
  const text = await answer.text()
  try {
    return { status: answer.status, body: JSON.parse(text) }
  } catch (error) {
    return { status: answer.status, body: { unreadable: text.slice(0, 300), error: String(error) } }
  }
}
const refusedWith = (answer) => answer.body?.ok === true && answer.body.result?.ok === false ? answer.body.result.code : undefined
const kitMatching = async () => (await route('settings')).body?.result?.kitMatching
const onDisk = () => JSON.parse(readFileSync(file, 'utf8'))

try {
  await host.start()

  // No key.
  const before = await route('settings')
  const absent = before.body?.result?.kitMatching
  check('no key: settings.kitMatching is ok, set is false, and no switch is set',
    absent?.ok === true && absent.set === false && absent.file === file && absent.askFirst === undefined && absent.scanAtInstall === undefined, short(absent))
  const modeNames = before.body?.result?.modes?.modes?.map((mode) => mode.name) ?? []
  check('no key: neither switch is a mode of the modes section', modeNames.length > 0 && !modeNames.some((name) => /askFirst|scanAtInstall|kit/iu.test(name)), short(modeNames))

  // The first change writes both keys, and keeps the other keys of the file.
  writeFileSync(file, `${JSON.stringify({ modes: { create: true }, kit: { refuseBuilds: ['esbuild'] } }, null, 2)}\n`)
  const first = await route('setKitMatching', { scanAtInstall: true })
  check('the first change, scanAtInstall true, answers with both switches', first.body?.ok === true && first.body.result?.askFirst === false && first.body.result.scanAtInstall === true && first.body.result.set === true, short(first.body))
  check('the first change writes both keys, and keeps each other key',
    JSON.stringify(onDisk()) === JSON.stringify({ modes: { create: true }, kit: { refuseBuilds: ['esbuild'] }, kitMatching: { askFirst: false, scanAtInstall: true } }), short(onDisk()))
  const afterFirst = await kitMatching()
  check('the query settings reads the change', afterFirst?.ok === true && afterFirst.set === true && afterFirst.askFirst === false && afterFirst.scanAtInstall === true, short(afterFirst))

  // The next change gives the other switch, and keeps the first.
  const second = await route('setKitMatching', { askFirst: true })
  check('the next change, askFirst true, answers with both switches true', second.body?.ok === true && second.body.result?.askFirst === true && second.body.result.scanAtInstall === true, short(second.body))
  check('the next change keeps each other key', JSON.stringify(onDisk()) === JSON.stringify({ modes: { create: true }, kit: { refuseBuilds: ['esbuild'] }, kitMatching: { askFirst: true, scanAtInstall: true } }), short(onDisk()))

  // A false is written too: a handler that drops false values would pass each check above.
  const offScan = await route('setKitMatching', { scanAtInstall: false })
  check('scanAtInstall false answers askFirst true and scanAtInstall false, and writes the false',
    offScan.body?.ok === true && offScan.body.result?.askFirst === true && offScan.body.result.scanAtInstall === false
      && JSON.stringify(onDisk().kitMatching) === JSON.stringify({ askFirst: true, scanAtInstall: false }), short({ answer: offScan.body, file: onDisk() }))
  const offAsk = await route('setKitMatching', { askFirst: false })
  const bothOff = await kitMatching()
  check('askFirst false then gives both keys false on disk, and the query keeps set true',
    offAsk.body?.ok === true && JSON.stringify(onDisk().kitMatching) === JSON.stringify({ askFirst: false, scanAtInstall: false })
      && bothOff?.ok === true && bothOff.set === true && bothOff.askFirst === false && bothOff.scanAtInstall === false, short({ answer: offAsk.body, query: bothOff, file: onDisk() }))
  const backOn = await route('setKitMatching', { askFirst: true })
  check('a switch turns on again after both were off', backOn.body?.ok === true && backOn.body.result?.askFirst === true && backOn.body.result.scanAtInstall === false, short(backOn.body))

  // A call with no switch is refused, and writes nothing.
  const kept = readFileSync(file, 'utf8')
  const empty = await route('setKitMatching', {})
  check('a call with no switch is refused with 422, and the file stays as it was', empty.status === 422 && readFileSync(file, 'utf8') === kept, short(empty))

  // A settings file that does not parse.
  const broken = '{ "kitMatching": { "askFirst": '
  writeFileSync(file, broken)
  const unreadable = await route('settings')
  const refused = await route('setKitMatching', { askFirst: false })
  check('a file that does not parse: settings.kitMatching has its error, and the other sections still answer',
    unreadable.body?.ok === true && typeof unreadable.body.result?.kitMatching?.error === 'string' && unreadable.body.result.port?.ok === true, short(unreadable.body?.result?.kitMatching))
  check('a file that does not parse: setKitMatching refuses with settings-unreadable and keeps the file', refusedWith(refused) === 'settings-unreadable' && readFileSync(file, 'utf8') === broken, short(refused.body))
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack : String(error))
} finally {
  await host.stop()
  done(work)
}
