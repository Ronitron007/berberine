import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const NAME_SLUG = 'windows-name'
const CODE = 'Name from code'
const NEXT_CODE = 'Next name from code'
const PICKED = 'Groceries for “Asha” 🛒'

const names = (row) => row === undefined ? undefined : [row.title, row.codeTitle ?? null]
const everywhere = (got, title, code) => [got.panel, got.list, got.describe].every((pair) => JSON.stringify(pair) === JSON.stringify([title, code])) && got.window === title
const result = (answer) => answer.body?.result

function widgetOf(host) {
  const { call, openEvents, waitRows } = host
  const dir = join(host.work, 'agent', NAME_SLUG)
  async function write(title) {
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'index.ts'), host.templateText.replaceAll(`'${host.testSlug}'`, `'${NAME_SLUG}'`).replace(/title: '[^']*'/u, `title: '${title}'`))
  }
  async function install(title) {
    await write(title)
    return call('widget_install', { dir })
  }
  const status = (kind) => waitRows((rows) => rows.get(NAME_SLUG)?.status?.kind === kind)
  async function seen() {
    const row = (await waitRows(() => true)).get(NAME_SLUG)
    const listed = (await call('widget_list', {})).body?.widgets?.find((one) => one.slug === NAME_SLUG)
    const described = row?.status?.kind === 'live' ? (await call('widget_describe', { slug: NAME_SLUG })).body : undefined
    const stream = await openEvents()
    const hello = await stream.next((frame) => frame.type === 'hello')
    await stream.close()
    return { panel: names(row), list: names(listed), describe: names(described), window: hello?.chips?.[NAME_SLUG]?.title, save: described?.memories?.save?.split('\n')[0] }
  }
  return { write, install, status, seen }
}

async function setPart({ route, openEvents, check }, { install, status, seen }) {
  const first = await install(CODE)
  await status('live')
  const before = await seen()
  check('with no picked name, the panel, the window, and the agent answers give the title of the code and no codeTitle',
    !first.isError && everywhere(before, CODE, null), JSON.stringify({ installed: first.body?.error ?? first.body?.application, before }))

  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
  const set = await route('main', 'setName', { slug: NAME_SLUG, name: `  ${PICKED} ` })
  const frame = await stream.next((one) => one.type === 'window' && one.slug === NAME_SLUG)
  await stream.close()
  const after = await seen()
  check('setName of main trims the name and gives it at once: in a window frame, in the panel, and in widget_list and widget_describe, with the title of the code as codeTitle',
    JSON.stringify(names(result(set))) === JSON.stringify([PICKED, CODE]) && frame?.chip?.title === PICKED && everywhere(after, PICKED, CODE),
    JSON.stringify({ set: set.body, frame: frame?.chip, after }))
  check('the text that agents save has the picked name and the slug', after.save?.startsWith(`${NAME_SLUG} ("Groceries for`) === true, JSON.stringify(after.save))
}

async function refusePart({ call, route, check }, { seen }) {
  const refused = {}
  for (const [key, args] of Object.entries({
    empty: { slug: NAME_SLUG, name: '   ' }, hidden: { slug: NAME_SLUG, name: '\u200b' }, long: { slug: NAME_SLUG, name: 'x'.repeat(61) }, lines: { slug: NAME_SLUG, name: 'one\ntwo' },
    main: { slug: 'main', name: 'Mine' }, unknown: { slug: 'no-such-widget', name: 'Mine' },
  })) refused[key] = result(await route('main', 'setName', args))?.code
  refused.resetMain = result(await route('main', 'resetName', { slug: 'main' }))?.code
  const agent = await call('widget_call', { slug: 'main', action: 'setName', args: { slug: NAME_SLUG, name: 'Agent name' } })
  const windowSet = await call('window_set', { slug: NAME_SLUG, name: 'Agent name' })
  const still = await seen()
  check('setName refuses an empty, a hidden, a long, and a two-line name with bad-name, and main and an unknown slug with unknown-widget; an agent can not set a name',
    JSON.stringify(refused) === JSON.stringify({ empty: 'bad-name', hidden: 'bad-name', long: 'bad-name', lines: 'bad-name', main: 'unknown-widget', unknown: 'unknown-widget', resetMain: 'unknown-widget' })
      && agent.isError && windowSet.isError && everywhere(still, PICKED, CODE), JSON.stringify({ refused, agent: agent.body, windowSet: windowSet.body, still }))
  const sixty = await route('main', 'setName', { slug: NAME_SLUG, name: 'x'.repeat(60) })
  const again = await route('main', 'setName', { slug: NAME_SLUG, name: PICKED })
  check('setName takes a name of 60 characters', result(sixty)?.ok === true && result(again)?.ok === true, JSON.stringify(sixty.body))
}

async function keepPart({ call, route, restart, check }, { write, install, status, seen }) {
  const second = await install(NEXT_CODE)
  await status('live')
  const reinstalled = await seen()
  await write(CODE)
  const reload = await call('widget_reload', { slug: NAME_SLUG })
  await status('live')
  const reloaded = await seen()
  check('the name stays through a widget_install and a widget_reload that change the title of the code, and codeTitle follows the code',
    !second.isError && !reload.isError && everywhere(reinstalled, PICKED, NEXT_CODE) && everywhere(reloaded, PICKED, CODE), JSON.stringify({ reload: reload.body?.error, reinstalled, reloaded }))

  await route('main', 'turnOff', { slug: NAME_SLUG })
  await status('turned-off')
  const off = await seen()
  await route('main', 'turnOn', { slug: NAME_SLUG })
  await status('live')
  const on = await seen()
  check('the name shows for a turned-off widget in the panel and in widget_list with the title of the code, and stays through Turn off and Turn on',
    [off.panel, off.list].every((pair) => JSON.stringify(pair) === JSON.stringify([PICKED, CODE])) && everywhere(on, PICKED, CODE), JSON.stringify({ off, on }))

  const removed = await call('widget_remove', { slug: NAME_SLUG })
  const back = await install(CODE)
  await status('live')
  const kept = await seen()
  check('the name stays through an agent widget_remove and a widget_install', !removed.isError && !back.isError && everywhere(kept, PICKED, CODE), JSON.stringify(kept))
  await restart()
  await status('live')
  const restarted = await seen()
  check('the name stays through a host start', everywhere(restarted, PICKED, CODE), JSON.stringify(restarted))
}

async function offPart({ route, inHost, check }, { status, seen }) {
  await route('main', 'turnOff', { slug: NAME_SLUG })
  await status('turned-off')
  const reset = await route('main', 'resetName', { slug: NAME_SLUG })
  const plain = await seen()
  check('resetName of a turned-off widget gives the title of the code', [names(result(reset)), plain.panel, plain.list].every((pair) => JSON.stringify(pair) === JSON.stringify([CODE, null])), JSON.stringify({ reset: reset.body, plain }))
  await inHost("await loader.ctx.get('widgetRecords').forgetWindow(arg); return true", NAME_SLUG)
  const set = await route('main', 'setName', { slug: NAME_SLUG, name: PICKED })
  const look = await route('main', 'setLook', { slug: NAME_SLUG, color: '#112233' })
  const named = await seen()
  check('setName and setLook work for a turned-off widget that has no window record',
    [names(result(set)), named.panel, named.list].every((pair) => JSON.stringify(pair) === JSON.stringify([PICKED, CODE])) && result(look)?.ok === true, JSON.stringify({ set: set.body, look: look.body, named }))
  await route('main', 'turnOn', { slug: NAME_SLUG })
  await status('live')
  const on = await seen()
  check('that name stays through its Turn on', everywhere(on, PICKED, CODE), JSON.stringify(on))
}

async function clearPart({ route, check }, { install, status, seen }) {
  const reset = await route('main', 'resetName', { slug: NAME_SLUG })
  const plain = await seen()
  check('resetName gives the title of the code again', JSON.stringify(names(result(reset))) === JSON.stringify([CODE, null]) && everywhere(plain, CODE, null), JSON.stringify({ reset: reset.body, plain }))
  await route('main', 'setName', { slug: NAME_SLUG, name: PICKED })
  const gone = await route('main', 'remove', { slug: NAME_SLUG })
  const late = result(await route('main', 'setName', { slug: NAME_SLUG, name: PICKED }))?.code
  await install(CODE)
  await status('live')
  const fresh = await seen()
  check('the Remove of main clears the name, and setName then refuses the slug', result(gone)?.ok === true && late === 'unknown-widget' && everywhere(fresh, CODE, null), JSON.stringify({ gone: gone.body, late, fresh }))
}

export async function namePart(host) {
  const widget = widgetOf(host)
  for (const part of [setPart, refusePart, keepPart, offPart, clearPart]) await part(host, widget)
}
