/**
 * The notes part of `tools/widgets-main.mjs` (`contract.notes`): only the Remove of main deletes the notes of a widget,
 * and the switch of the mode `memory` writes `modes.memory` and keeps each other key. This module is not a check by itself.
 * @module tools/widgets-main-notes
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/** The widget `slug` is live when this part starts and when it ends. */
export async function notesPart({ call, route, waitRows, check, slug, dir, settingsFile }) {
  const notes = async () => (await call('widget_describe', { slug })).body?.notes
  const added = await call('widget_memory', { slug, op: 'add', text: 'A note of the check.' })
  const before = await notes()
  const agentRemoved = await call('widget_remove', { slug })
  await call('widget_install', { dir })
  const kept = await notes()
  check('an agent widget_remove keeps the notes of the widget', !added.isError && before?.length === 1 && !agentRemoved.isError && JSON.stringify(kept) === JSON.stringify(before), JSON.stringify({ before, kept }))
  const removed = await route('main', 'remove', { slug })
  const installed = await call('widget_install', { dir })
  await waitRows((rows) => rows.get(slug)?.status?.kind === 'live')
  const after = await notes()
  check('the Remove of main deletes the notes: the next widget_install has none',
    removed.body?.result?.ok === true && !installed.isError && Array.isArray(after) && after.length === 0, JSON.stringify({ removed: removed.body, installed: installed.body?.error, after }))

  const old = existsSync(settingsFile) ? readFileSync(settingsFile, 'utf8') : undefined
  writeFileSync(settingsFile, JSON.stringify({ note: 'kept', modes: { create: true, window: false }, kit: { refuseBuilds: ['core-js'] } }))
  const off = await route('main', 'setMode', { mode: 'memory', on: false })
  const written = JSON.parse(readFileSync(settingsFile, 'utf8'))
  const refused = await call('widget_memory', { slug, op: 'add', text: 'refused' })
  const on = await route('main', 'setMode', { mode: 'memory', on: true })
  const works = await call('widget_memory', { slug, op: 'add', text: 'works' })
  await call('widget_memory', { slug, op: 'remove', id: works.body?.note?.id })
  const shown = off.body?.result?.modes?.find((mode) => mode.name === 'memory')
  check('setMode of memory writes modes.memory and keeps each other key: widget_memory gives mode-off, and works after the switch goes on',
    shown?.on === false && shown.setting === 'modes.memory'
      && JSON.stringify(written) === JSON.stringify({ note: 'kept', modes: { create: true, window: false, memory: false }, kit: { refuseBuilds: ['core-js'] } })
      && refused.isError && refused.body?.error?.code === 'mode-off' && on.body?.result?.ok === true && !works.isError,
    JSON.stringify({ off: off.body, written, refused: refused.body, on: on.body, works: works.body }))
  if (old === undefined) rmSync(settingsFile)
  else writeFileSync(settingsFile, old)
}
