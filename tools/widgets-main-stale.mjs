import { existsSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { writePageWidget } from './fixtures/page-widget.mjs'

const STALE_SLUG = 'main-stale'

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
