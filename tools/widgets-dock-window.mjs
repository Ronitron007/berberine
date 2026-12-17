/**
 * The host part of `tools/widgets-windows.mjs` for the dock (spec `dock`, part `dock.window`). Each Minimise writes
 * `minimisedAt`, and the frames give it. The route refuses the chip place of the chip before the dock, `chipX` and
 * `chipY`, with `bad-request` (`dock.window.chip`). A stored record from before the dock, with `chipX`, `chipY`, and
 * their `chosen` entries, loses them at the next host start, and a second start changes nothing. A stored record of
 * version 0.3.6 with `shown` false becomes minimised at the next host start (`window_manager.one_state.shown`).
 * This module is not a check by itself: `tools/widgets-windows.mjs` calls it with the helpers of its host.
 * @module tools/widgets-dock-window
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/**
 * The helpers of the host of `tools/widgets-windows.mjs` that this part uses.
 * @typedef {object} HostHelpers
 * @property {(slug: string, change: object) => Promise<{ status: number, body: any }>} windowRoute - POST
 *   /api/widget-windows/<slug> with the host cookie, as Electron main does.
 * @property {(slug: string) => Promise<any>} helloWindow - the window data of `slug` in a new hello frame.
 * @property {() => Promise<{ frames: any[], next: (test: (frame: any, index: number) => boolean, ms?: number) => Promise<any>, close: () => Promise<void> }>} openEvents
 *   - opens GET /api/widgets/events.
 * @property {(between?: () => Promise<void> | void) => Promise<void>} restart - stops the host, runs `between` while
 *   it is down, and starts it again.
 * @property {string} home - the data home of the host.
 * @property {(name: string, ok: boolean, detail?: string) => void} check - records one check.
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Read or change the stored window record of `slug` while the host is down.
 * @param {string} home - the data home.
 * @param {string} slug - the key of the record.
 * @param {(record: any) => any} [edit] - gives the next record. Without it, the record is only read.
 */
function storedWindow(home, slug, edit) {
  // The CLI host keeps the domain in `storages/widgets.json`. After the migration of `perf_storage.migrate`, it is the
  // table `u_widgets_windows` of `storages/widgets.db`.
  const json = join(home, 'storages', 'widgets.json')
  if (existsSync(json) && !existsSync(join(home, 'storages', 'widgets.db'))) {
    const unit = JSON.parse(readFileSync(json, 'utf8'))
    const record = unit.tables?.windows?.[slug]
    if (edit !== undefined) writeFileSync(json, JSON.stringify({ ...unit, tables: { ...unit.tables, windows: { ...unit.tables.windows, [slug]: edit(record) } } }))
    return record
  }
  const db = new DatabaseSync(join(home, 'storages', 'widgets.db'))
  try {
    const row = db.prepare('SELECT value FROM u_widgets_windows WHERE key = ?').get(slug)
    const record = row === undefined ? undefined : JSON.parse(String(row.value))
    if (edit !== undefined) db.prepare('UPDATE u_widgets_windows SET value = ? WHERE key = ?').run(JSON.stringify(edit(record)), slug)
    return record
  } finally {
    db.close()
  }
}

/**
 * Sample is minimised, with the choices layer, locked, and minimised, when this part starts. At the end it is minimised
 * again, with the same choices.
 * @param {HostHelpers} host
 */
export async function dockPart({ windowRoute, helloWindow, openEvents, restart, home, check }) {
  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
  const opened = await windowRoute('sample', { minimised: false })
  const first = await windowRoute('sample', { minimised: true })
  const firstFrame = await stream.next((frame) => frame.type === 'window' && frame.slug === 'sample' && frame.window?.minimised === true)
  await sleep(20)
  await windowRoute('sample', { minimised: false })
  const second = await windowRoute('sample', { minimised: true })
  const secondFrame = await stream.next((frame, index) => index > stream.frames.indexOf(firstFrame) && frame.type === 'window' && frame.slug === 'sample' && frame.window?.minimised === true
    && frame.window.minimisedAt !== firstFrame.window.minimisedAt)
  await stream.close()
  const at = [first.body?.window?.minimisedAt, second.body?.window?.minimisedAt]
  check('each Minimise through the route writes a new minimisedAt, and the window frame gives it (dock.window.items)',
    opened.status === 200 && at.every(Number.isSafeInteger) && at[1] > at[0] && firstFrame?.window?.minimisedAt === at[0] && secondFrame?.window?.minimisedAt === at[1],
    JSON.stringify({ at, first: firstFrame?.window, second: secondFrame?.window }))

  const chip = await windowRoute('sample', { chipX: 10, chipY: 20 })
  const resetChip = await windowRoute('sample', { reset: true, chipX: 1, chipY: 2 })
  check('the route refuses chipX and chipY with bad-request, also with reset (dock.window.chip)',
    chip.status === 400 && chip.body?.error?.code === 'bad-request' && resetChip.status === 400 && resetChip.body?.error?.code === 'bad-request',
    JSON.stringify({ chip: chip.body, resetChip: resetChip.body }))

  let before
  await restart(() => {
    before = storedWindow(home, 'sample', (record) => ({ ...record, chipX: 370, chipY: 240, chosen: [...record.chosen, 'chipX', 'chipY'] }))
  })
  const cleaned = await helloWindow('sample')
  let afterStart
  await restart(() => { afterStart = storedWindow(home, 'sample') })
  let afterSecond
  await restart(() => { afterSecond = storedWindow(home, 'sample') })
  // The record before the edit has no chip place: the start pass must give it back field for field.
  const canon = (record) => JSON.stringify(Object.entries(record ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)))
  check('a host start deletes chipX, chipY, and their chosen entries from a stored record from before the dock, and keeps the rest',
    before !== undefined && !('chipX' in before) && canon(afterStart) === canon(before) && afterStart.minimised === true && Number.isSafeInteger(afterStart.minimisedAt)
      && cleaned?.minimised === true && !('chipX' in cleaned) && JSON.stringify(cleaned.chosen) === JSON.stringify(before.chosen),
    JSON.stringify({ before, afterStart, cleaned }))
  check('a second host start finds no chip place and changes nothing', canon(afterSecond) === canon(afterStart), JSON.stringify({ afterStart, afterSecond }))

  // window_manager.one_state.shown: the record that a Close of version 0.3.6 left, of a window that was open before.
  await restart(() => {
    storedWindow(home, 'sample', ({ minimisedAt: _at, ...record }) => ({ ...record, shown: false, minimised: false, updatedAt: 1_700_000_000_000, chosen: record.chosen.filter((field) => field !== 'minimised') }))
  })
  const changed = await helloWindow('sample')
  let changedStored
  await restart(() => { changedStored = storedWindow(home, 'sample') })
  let changedAgain
  await restart(() => { changedAgain = storedWindow(home, 'sample') })
  check('a host start makes a stored record with shown false minimised, as an operator choice at the time of its last write, and keeps the rest',
    changed?.minimised === true && changed.minimisedAt === 1_700_000_000_000 && !('shown' in changed) && JSON.stringify(changed.chosen) === JSON.stringify(before.chosen)
      && canon(changedStored) === canon({ ...before, minimisedAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000 }) && changedStored.shown === true,
    JSON.stringify({ before, changed, changedStored }))
  check('a second host start finds no hidden window and changes nothing', canon(changedAgain) === canon(changedStored), JSON.stringify({ changedStored, changedAgain }))
}
