/**
 * The stale page part of tools/widgets-main.mjs (spec skins, part skins.old_pages, unit skins.stale_pages). A page
 * widget that widget_install builds has no stalePage in the query widgets of main. When its record page-builds.json
 * names another shell hash for its live build, and when the record is gone, the row has stalePage, and the row keeps
 * its status and its window. With the mode create off,
 * widget_reload of an agent gives mode-off, and reload of main builds the page again and clears the mark. The record then gives the live build the shell hash of the app. This
 * module is not a check by itself: tools/widgets-main.mjs calls it with its helpers.
 * @module tools/widgets-main-stale
 */
import { existsSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { writePageWidget } from './fixtures/page-widget.mjs'

/** The agent page widget of the stale page part (skins.old_pages). */
const STALE_SLUG = 'main-stale'

/**
 * skins.old_pages: the stale mark of the query widgets, and reload of main as the app. A page widget installs with a
 * record of its build. A record with another shell hash, or no record, marks the row. With the mode create off,
 * widget_reload of an agent gives mode-off, and reload of main builds the page again and clears the mark.
 */
export async function stalePagePart({ call, route, listRows, waitRows, check, work }) {
  const dir = join(work, 'agent', STALE_SLUG)
  writePageWidget(dir, STALE_SLUG)
  const installed = await call('widget_install', { dir })
  const slugDir = typeof installed.body?.page === 'string' ? dirname(installed.body.page) : undefined
  check('skins.old_pages: widget_install installs a page widget with a page link', !installed.isError && installed.body?.application === 'applied' && slugDir !== undefined,
    JSON.stringify(installed.body?.error ?? { application: installed.body?.application, page: installed.body?.page }))
  if (slugDir === undefined) return
  const recordFile = join(slugDir, 'page-builds.json')
  const live = () => readlinkSync(join(slugDir, 'page')).split(/[\\/]/).pop()
  const record = () => (existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, 'utf8')).builds : undefined)
  const fresh = (await waitRows((rows) => rows.get(STALE_SLUG)?.status?.kind === 'live')).get(STALE_SLUG)
  const builtShell = record()?.[live()]
  check('skins.old_pages: a page that widget_install just built has no stalePage, and the record names its live build',
    fresh?.status?.kind === 'live' && fresh.stalePage === undefined && /^[0-9a-f]{64}$/.test(builtShell ?? ''), JSON.stringify({ fresh, record: record(), live: live() }))

  const current = (await call('widget_describe', { slug: STALE_SLUG })).body
  check('agent_fixes.stale_page: widget_describe of a current page has no stalePage', typeof current?.hint === 'string' && !Object.hasOwn(current, 'stalePage') && !current.hint.includes('older build'), JSON.stringify(current?.hint))

  // An older shell of the app: the record names another shell hash for the live build.
  writeFileSync(recordFile, `${JSON.stringify({ builds: { ...record(), [live()]: '0'.repeat(64) } }, null, 2)}\n`)
  const older = (await listRows()).get(STALE_SLUG)
  check('skins.old_pages: a live build with another shell hash marks the row stalePage, and the row keeps its status and its window',
    older?.stalePage === true && older.status?.kind === 'live' && older.windowData?.minimised === false, JSON.stringify(older))
  const contract = (await call('widget_describe', { slug: STALE_SLUG })).body
  check('agent_fixes.stale_page: widget_describe gives stalePage for a page from an older build, and its hint names widget_reload',
    contract?.stalePage === true && /older build.*widget_reload first/.test(contract.hint), JSON.stringify({ stalePage: contract?.stalePage, hint: contract?.hint }))
  rmSync(recordFile, { force: true })
  const unrecorded = (await listRows()).get(STALE_SLUG)
  check('skins.old_pages: a live build with no record entry marks the row stalePage', unrecorded?.stalePage === true, JSON.stringify(unrecorded))
  const sampleRow = (await listRows()).get('sample')
  check('skins.old_pages: a widget with no page has no stalePage', sampleRow !== undefined && sampleRow.stalePage === undefined, JSON.stringify(sampleRow))

  const off = await route('main', 'setMode', { mode: 'create', on: false })
  try {
    const agentReload = await call('widget_reload', { slug: STALE_SLUG })
    check('skins.old_pages: with the mode create off, widget_reload of a page widget gives mode-off',
      off.body?.result?.ok !== false && agentReload.isError && agentReload.body?.error?.code === 'mode-off', JSON.stringify({ off: off.body, reload: agentReload.body }))
    const reloaded = await route('main', 'reload', { slug: STALE_SLUG })
    const after = (await waitRows((rows) => rows.get(STALE_SLUG)?.status?.kind === 'live' && rows.get(STALE_SLUG)?.stalePage === undefined)).get(STALE_SLUG)
    check('skins.old_pages: with the mode create off, reload of main builds the page again and clears stalePage',
      reloaded.body?.result?.ok === true && reloaded.body.result.application === 'applied' && after?.status?.kind === 'live' && after.stalePage === undefined
        && record()?.[live()] === builtShell,
      JSON.stringify({ reloaded: reloaded.body, after, record: record(), live: live(), builtShell }))
  } finally {
    await route('main', 'setMode', { mode: 'create', on: true })
  }
  const removed = await route('main', 'remove', { slug: STALE_SLUG })
  check('skins.old_pages: Remove of main removes the page widget and its record', removed.body?.result?.ok === true && !existsSync(recordFile), JSON.stringify(removed.body))
}
