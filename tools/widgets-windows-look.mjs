import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const LOOK_SLUG = 'windows-look'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function lookPart(host) {
  const { call, route, openEvents, helloWindow, waitRows, check } = host
  const dir = join(host.work, 'agent', LOOK_SLUG)
  async function install(window, folder = dir, slug = LOOK_SLUG) {
    mkdirSync(join(folder, 'src'), { recursive: true })
    const text = host.templateText.replaceAll(`'${host.testSlug}'`, `'${slug}'`).replace('    program: PROGRAM,\n', `    program: PROGRAM,\n    window: ${window},\n`)
    writeFileSync(join(folder, 'src', 'index.ts'), text)
    return call('widget_install', { dir: folder })
  }
  const colorOf = async () => (await helloWindow(LOOK_SLUG))?.look?.color
  const live = () => waitRows((rows) => rows.get(LOOK_SLUG)?.status?.kind === 'live')

  const stream = await openEvents()
  await stream.next((frame) => frame.type === 'hello')
  const first = await install("{ icon: { lucide: 'bell' }, color: '#3A7BD5' }")
  const added = await stream.next((frame) => frame.type === 'added' && frame.slug === LOOK_SLUG)
  const got = await call('window_get', { slug: LOOK_SLUG })
  check('a test widget with window.icon and window.color gives them in its added frame, with the foreground Ink or Flashbang, and window_get gives the same look',
    !first.isError && JSON.stringify(added?.window?.look?.icon) === '{"lucide":"bell"}' && added.window.look.color === '#3a7bd5'
      && ['#0a0a0b', '#f3f0e6'].includes(added.window.look.foreground) && JSON.stringify(got.body?.window?.look) === JSON.stringify(added.window.look),
    JSON.stringify({ installed: first.body?.error ?? first.body?.application, added: added?.window?.look, got: got.body }))
  const before = stream.frames.length
  const second = await install("{ icon: { glyph: 'Q' }, color: '#C0392B' }")
  const changed = await stream.next((frame) => stream.frames.indexOf(frame) >= before && frame.type === 'added' && frame.slug === LOOK_SLUG)
  await stream.close()
  check('a reinstall with a new colour and a glyph changes the frame',
    !second.isError && changed?.window?.look?.color === '#c0392b' && JSON.stringify(changed.window.look.icon) === '{"glyph":"Q"}',
    JSON.stringify({ installed: second.body?.error ?? second.body?.application, look: changed?.window?.look }))

  const set = await route('main', 'setLook', { slug: LOOK_SLUG, color: '#00FF00' })
  await install("{ color: '#123456' }")
  await live()
  await sleep(500)
  const afterReinstall = await helloWindow(LOOK_SLUG)
  check('setLook of main stores the colour as an operator choice, and a reinstall with another colour keeps it',
    set.body?.result?.ok === true && set.body.result.look?.color === '#00ff00' && afterReinstall?.look?.color === '#00ff00'
      && afterReinstall.chosen?.includes('color') === true && afterReinstall.look.icon?.glyph === 'WC',
    JSON.stringify({ set: set.body, hello: afterReinstall }))
  const off = await route('main', 'turnOff', { slug: LOOK_SLUG })
  await waitRows((rows) => rows.get(LOOK_SLUG)?.status?.kind === 'turned-off')
  const offRow = (await waitRows(() => true)).get(LOOK_SLUG)
  const on = await route('main', 'turnOn', { slug: LOOK_SLUG })
  await live()
  await sleep(500)
  const afterTurn = await colorOf()
  await host.restart()
  await live()
  const afterRestart = await colorOf()
  check('the colour of the operator stays through Turn off and Turn on and a host start, and the row of a turned-off widget gives it',
    off.body?.result?.ok === true && on.body?.result?.ok === true && offRow?.look?.color === '#00ff00' && afterTurn === '#00ff00' && afterRestart === '#00ff00',
    JSON.stringify({ off: off.body?.result, on: on.body?.result, offRow: offRow?.look, afterTurn, afterRestart }))
  const reset = await route('main', 'resetLook', { slug: LOOK_SLUG })
  const afterReset = await helloWindow(LOOK_SLUG)
  check('resetLook gives the colour of the definition again and clears the choice',
    reset.body?.result?.ok === true && reset.body.result.look?.color === '#123456' && afterReset?.look?.color === '#123456' && afterReset.chosen?.includes('color') === false,
    JSON.stringify({ reset: reset.body, hello: afterReset }))
  await route('main', 'setLook', { slug: LOOK_SLUG, color: '#00FF00', icon: { lucide: 'timer' } })
  const removed = await route('main', 'remove', { slug: LOOK_SLUG })
  const fresh = await install("{ color: '#123456' }")
  await live()
  await sleep(500)
  const freshHello = await helloWindow(LOOK_SLUG)
  check('the Remove of main clears the choice: the next install gives the look of the definition',
    removed.body?.result?.ok === true && !fresh.isError && freshHello?.look?.color === '#123456' && freshHello.look.icon?.glyph === 'WC'
      && freshHello.chosen?.includes('color') === false && freshHello.chosen.includes('icon') === false,
    JSON.stringify({ removed: removed.body?.result, fresh: fresh.body?.error ?? fresh.body?.application, hello: freshHello }))

  const badDir = join(host.work, 'agent', 'windows-look-bad')
  const gateCases = [
    { window: "{ icon: { lucide: 'not-an-icon' } }", field: 'icon' },
    { window: "{ icon: { glyph: 'ABC' } }", field: 'icon' },
    { window: "{ icon: { glyph: '\\u{1F600}' } }", field: 'icon' },
    { window: "{ color: 'red' }", field: 'color' },
  ]
  for (const item of gateCases) {
    const refused = await install(item.window, badDir, 'windows-look-bad')
    const error = refused.body?.error
    check(`widget_install of the bad look ${item.window} gives gate-failed at the test gate, with a next step that names window.${item.field}`,
      refused.isError && error?.code === 'gate-failed' && error.gate === 'test' && error.diagnostics?.some((line) => line.includes(`window.${item.field}`))
        && typeof error.nextStep === 'string' && error.nextStep.includes('field window') && error.nextStep.includes(item.field === 'icon' ? 'icon is { lucide' : 'color is a hex colour'),
      JSON.stringify(error))
  }
}
