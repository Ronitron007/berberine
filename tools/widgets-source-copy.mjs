#!/usr/bin/env node
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { agentDeps, checks, Host, program, short, writeWidget } from '../.agents/skills/widget-state-models/widget_install/replay/lib.mjs'
import { legacyTemplateText } from './fixtures/legacy-widget-template.mjs'
import { NEXT_LIBRARY, writePageWidget } from './fixtures/page-widget.mjs'

const PLAIN = 'copy-plain'
const PAGED = 'copy-paged'
const OLD = { locked: 'copy-a-locked', gone: 'copy-b-gone', same: 'copy-c-same', edited: 'copy-d-edited' }
const COPY_LIMIT_MS = 10_000
const OLD_NOTE = '<p className="text-xs" data-brne="note">{props.text}</p>'
const KIT_LIMIT_MS = 180_000

const work = mkdtempSync(join(tmpdir(), 'berberine-source-copy-'))
const host = new Host(work)
const { check, done } = checks('widgets-source-copy')
const root = join(host.home, 'profiles/web/berberine-widgets')
const bundleOf = (slug) => join(root, agentDeps(host.home, slug)[0]?.endsWith('.b') ? `${slug}.b` : slug)
const describe = async (slug) => (await host.call('widget_describe', { slug })).body
const count = async (slug) => (await host.call('widget_call', { slug, action: 'get' })).body?.result?.count
const code = (answer) => answer.body?.error?.code

async function panelSource(slug) {
  const answer = await fetch(`${host.base}/api/widgets/main/call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: host.cookie },
    body: JSON.stringify({ action: 'widget', args: { slug } }),
  })
  return (await answer.json()).result?.source
}

function filesOf(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  return Object.fromEntries(files.map((entry) => join(entry.parentPath, entry.name)).sort().map((file) => [relative(dir, file), readFileSync(file, 'utf8')]))
}

async function untilSome(find, limit) {
  for (const until = Date.now() + limit; Date.now() < until; await sleep(10)) {
    const found = find()
    if (found !== undefined) return found
  }
  return undefined
}

function snapshot() {
  const staging = join(root, '.page-staging')
  const name = existsSync(staging) ? readdirSync(staging).find((entry) => entry.startsWith('source-')) : undefined
  return name !== undefined && existsSync(join(staging, name, 'page', 'library.tsx')) ? name : undefined
}

async function installPaged(during) {
  for (const until = Date.now() + KIT_LIMIT_MS; ; await sleep(1_000)) {
    const dir = writePageWidget(join(work, 'agent', PAGED), PAGED)
    const [answer] = await Promise.all([host.call('widget_install', { dir }), during(dir)])
    if (code(answer) !== 'kit-unavailable' || Date.now() > until) return answer
  }
}

try {
  await host.start()
  const text = legacyTemplateText(PLAIN, 'Copy')
  const folder = writeWidget(work, PLAIN, text, program('FIRST'))
  writeFileSync(join(folder, 'src', 'extra.ts'), 'export const extra = 1\n')
  const written = filesOf(folder)
  const first = await host.call('widget_install', { dir: folder })
  check('the widget installs', !first.isError, short(first.body?.error))
  await host.call('widget_call', { slug: PLAIN, action: 'add', args: { by: 5 }, requestId: 'one' })
  const kept = join(bundleOf(PLAIN), '.source')
  check('the bundle folder holds a copy of each source file', existsSync(kept) && JSON.stringify(filesOf(kept)) === JSON.stringify(written), kept)
  const known = await describe(PLAIN)
  check('while the source folder exists, widget_describe names it and gives no note', known?.source === folder && known?.sourceNote === undefined, short(known?.source))

  rmSync(folder, { recursive: true, force: true })
  const gone = await describe(PLAIN)
  check('with the source folder gone, widget_describe names the copy and tells the agent to work in a new folder', gone?.source === kept && String(gone?.sourceNote).includes('new folder'), short({ source: gone?.source, note: gone?.sourceNote }))
  const again = await host.call('widget_reload', { slug: PLAIN })
  check('Reload works with the source folder gone, and the state stays', !again.isError && await count(PLAIN) === 5, short(again.body?.error))
  check('the new bundle holds the same copy', bundleOf(PLAIN) !== join(kept, '..') && existsSync(join(bundleOf(PLAIN), '.source')) && JSON.stringify(filesOf(join(bundleOf(PLAIN), '.source'))) === JSON.stringify(written))
  const panel = await panelSource(PLAIN)
  check('with the source folder gone, the panel names the copy', panel === join(bundleOf(PLAIN), '.source'), short(panel))
  const inApp = await host.call('widget_install', { dir: join(bundleOf(PLAIN), '.source') })
  check('widget_install refuses the copy of the app and tells the agent to copy it to a new folder', code(inApp) === 'bad-source' && String(inApp.body?.error?.nextStep).includes('new folder') && (await describe(PLAIN))?.sourceNote === (gone?.sourceNote) && await count(PLAIN) === 5, short(inApp.body?.error))

  writeWidget(work, PLAIN, 'this is not TypeScript (')
  const live = bundleOf(PLAIN)
  const broken = await host.call('widget_reload', { slug: PLAIN })
  check('when the source folder comes back, Reload reads it again', code(broken) === 'gate-failed', short(broken.body?.error?.code))
  check('a refused Reload keeps the copy of the version that runs', bundleOf(PLAIN) === live && existsSync(join(live, '.source')) && JSON.stringify(filesOf(join(live, '.source'))) === JSON.stringify(written) && await count(PLAIN) === 5)

  let seen
  const installed = await installPaged(async (paged) => {
    seen = await untilSome(snapshot, 5_000)
    writeFileSync(join(paged, 'page', 'library.tsx'), NEXT_LIBRARY)
  })
  const copied = join(bundleOf(PAGED), '.source', 'page', 'library.tsx')
  const built = join(root, PAGED, 'page')
  const next = existsSync(built) && Object.values(filesOf(built)).some((file) => file.includes('next: '))
  check('a change of the source folder during the checks reaches neither the built page nor the copy', !installed.isError && seen !== undefined && existsSync(copied) && readFileSync(copied, 'utf8').includes(OLD_NOTE) && existsSync(built) && !next, short({ error: installed.body?.error, seen, next }))
  check('no work folder is left', !existsSync(join(root, '.page-staging')) || readdirSync(join(root, '.page-staging')).length === 0)

  writeFileSync(join(bundleOf(PAGED), 'berberine-widget.json'), JSON.stringify({ slug: PAGED }))
  await host.call('widget_turn_off', { slug: PLAIN })
  const beside = await panelSource(PLAIN)
  check('a damaged record of one widget leaves the panel the source of the others', beside === folder, short(beside))

  const removed = await host.call('widget_remove', { slug: PLAIN })
  check('Remove deletes the copy and leaves the source folder', !removed.isError && !existsSync(join(root, PLAIN)) && !existsSync(join(root, `${PLAIN}.b`)) && existsSync(join(work, 'agent', PLAIN, 'src', 'index.ts')), short(removed.body?.error))

  const folders = {}
  for (const slug of Object.values(OLD)) {
    folders[slug] = writeWidget(work, slug, legacyTemplateText(slug, slug), program('OLD'))
    await host.call('widget_install', { dir: folders[slug] })
  }
  await host.stop()
  const keptOf = (slug) => join(bundleOf(slug), '.source')
  const namesCopy = (body, slug) => body?.source === keptOf(slug) && String(body.sourceNote).includes('the copy that the app keeps')
  for (const slug of Object.values(OLD)) rmSync(keptOf(slug), { recursive: true, force: true })
  const locked = join(folders[OLD.locked], 'src', 'locked.ts')
  writeFileSync(locked, 'export {}\n')
  chmodSync(locked, 0o000)
  rmSync(folders[OLD.gone], { recursive: true, force: true })
  writeFileSync(join(folders[OLD.edited], 'src', 'later.ts'), 'export {}\n')
  await host.start()
  const copies = await untilSome(() => [OLD.same, OLD.edited].every((slug) => existsSync(keptOf(slug))) ? true : undefined, COPY_LIMIT_MS)
  check('a host start copies the source of a widget from before the copy, also after a widget whose copy fails', copies === true && existsSync(join(keptOf(OLD.same), 'src', 'index.ts')))
  check('a widget whose copy fails gets no half copy, and the host log names it', !existsSync(keptOf(OLD.locked)) && readFileSync(host.log, 'utf8').includes(`${OLD.locked} was not copied`))
  check('each of these widgets still runs', (await Promise.all(Object.values(OLD).map(count))).every((value) => value === 0))
  for (const slug of [OLD.same, OLD.edited]) rmSync(folders[slug], { recursive: true, force: true })
  const [same, edited, lost] = await Promise.all([OLD.same, OLD.edited, OLD.gone].map(describe))
  check('widget_describe says that a copy can be newer only when the source changed after the install', namesCopy(same, OLD.same) && namesCopy(edited, OLD.edited) && !same.sourceNote.includes('newer') && edited.sourceNote.includes('newer'), short({ same: same?.sourceNote, edited: edited?.sourceNote }))
  const reloadLost = await host.call('widget_reload', { slug: OLD.gone })
  check('a widget whose source was already gone says so, and Reload keeps it as it is', String(lost?.sourceNote).includes('no copy') && code(reloadLost) === 'bad-source' && await count(OLD.gone) === 0, short(reloadLost.body?.error))
  const late = await host.call('widget_reload', { slug: OLD.edited })
  const after = await describe(OLD.edited)
  check('Reload from a late copy works, and its new copy is no late copy', !late.isError && namesCopy(after, OLD.edited) && !after.sourceNote.includes('newer'), short(late.body?.error))
} catch (error) {
  check('the check runs to its end', false, error instanceof Error ? error.stack : String(error))
} finally { await host.stop() }
done(work)
