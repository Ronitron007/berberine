#!/usr/bin/env node
import { readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compileSkin, wear } from '../berberine/shell/src/skin/compile.ts'
import { LAYERS } from '../berberine/shell/src/skin/contract.ts'
import { readSkin } from '../berberine/shell/src/skin/load.ts'
import { gatePage } from './fixtures/page-gates.mjs'
import { LIBRARY, PAGE_CATALOG } from './fixtures/page-widget.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const { chromium } = createRequire(join(ROOT, 'berberine/storybook/package.json'))('playwright-core')
const SLUG = 'skin-served'
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-skin-served-')))
let failed = 0

function check(name, ok, detail = '') {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === '' ? '' : `: ${String(detail).slice(0, 2000)}`}`)
}

const PARTS = `import { Alert, AlertTitle } from '@berberine/shell/ui/alert.tsx'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { CardTitle } from '@berberine/shell/ui/card.tsx'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'
import { Input } from '@berberine/shell/ui/input.tsx'
import { Switch } from '@berberine/shell/ui/switch.tsx'

export function Parts() {
  return (
    <div className="flex flex-col gap-2 p-4">
      <Button id="press">Save</Button>
      <Button id="tall" size="sm" variant="outline" className="h-10 min-w-20 self-start">On</Button>
      <div className="flex w-16"><Button id="shared" size="sm" variant="outline" className="flex-1">Show the whole list</Button><Button size="sm" className="flex-1">No</Button></div>
      <Button id="wide" size="icon-xs" variant="outline" aria-label="Add" className="size-9">+</Button>
      <Button id="danger" variant="destructive">Delete</Button>
      <Button id="plain" variant="outline">Later</Button>
      <Button id="large" className="text-lg font-normal">Large</Button>
      <Badge id="label" variant="outline">Draft</Badge>
      <Alert id="alert" variant="destructive"><AlertTitle>Not saved</AlertTitle></Alert>
      <CardTitle id="title">Notes</CardTitle>
      <Checkbox id="mark" aria-label="Done" />
      <Checkbox id="ticked" aria-label="Sent" defaultChecked />
      <Switch id="switch" aria-label="Lights" />
      <Input id="field" aria-label="Name" />
      <Input id="wrong" aria-label="Wrong" aria-invalid="true" className="border-border shadow-sm" />
      <div className="relative h-10"><Button id="placed" size="icon-xs" aria-label="Close" className="absolute top-1 right-2"><span id="inside">x</span></Button></div>
      <div id="own" className="brne-plate p-2">A box of the author</div>
    </div>
  )
}
`

const later = JSON.parse(readFileSync(join(ROOT, 'berberine/shell/src/skin/skins/ink.json'), 'utf8'))
later.name = 'made-later'
later.title = 'Made later'
later.shape.corners.md = 13
later.type.text = ['Courier New']
later.surface.raised.rest.lineWidth = 3
later.surface.plate.rest.lineStyle = 'dashed'
later.colours.light.accent = '#8A1C7C'
later.colours.light.accentPressed = '#6E1463'
later.colours.light.onAccent = '#FFFFFF'
later.colours.light.control = '#F1E3EF'
later.shape.sizes.field = { height: 47, side: 21 }
later.surface.check.rest.lineStyle = 'dotted'
later.colours.light.errorNote = '#FBE0E4'
later.colours.light.clearFill = '#E9F7E0'
later.type.styles = { title: { size: 19, line: 24 }, control: { size: 15, line: 20, weight: 500 } }
later.motion.control.time = 210
const skin = readSkin(later)
const other = readSkin(JSON.parse(readFileSync(join(ROOT, 'berberine/shell/src/skin/skins/frost.json'), 'utf8')))
const still = readSkin(JSON.parse(readFileSync(join(ROOT, 'berberine/shell/src/skin/skins/terminal.json'), 'utf8')))

const titled = readSkin(JSON.parse(readFileSync(join(ROOT, 'berberine/shell/src/skin/skins/plain.json'), 'utf8')))
const stately = JSON.parse(readFileSync(join(ROOT, 'berberine/shell/src/skin/skins/ink.json'), 'utf8'))
stately.name = 'stately'
const sign = (x) => ({ shadow: [{ x, y: 0, colour: 'text' }], shift: [0, 0] })
const SIGNS = { inactive: 1, hover: 2, focus: 3, open: 4, pressed: 5, busy: 6, disabled: 7, chosen: 8, 'chosen.inactive': -1, 'chosen.hover': -2, 'chosen.focus': -3, 'chosen.open': -4, 'chosen.pressed': -5, 'chosen.busy': -6, 'chosen.disabled': -7 }
for (const [state, x] of Object.entries(SIGNS)) stately.surface.raised[state] = { ...stately.surface.raised[state], ...sign(x) }
stately.surface.raised.rest.shadow = []
stately.surface.raised.pressed.corner = 2
stately.surface.fade = 60
stately.shape.sizes.focus = { width: 4, gap: 5 }
const states = readSkin(stately)
const COMBINED = [
  [[], undefined], [['inactive'], 'inactive'], [['inactive', 'hover'], 'hover'], [['hover', 'focus'], 'focus'], [['focus', 'open'], 'open'], [['open', 'hover', 'pressed'], 'pressed'],
  [['busy', 'hover'], 'busy'], [['busy', 'disabled'], 'disabled'], [['chosen'], 'chosen'], [['chosen', 'inactive'], 'chosen.inactive'], [['chosen', 'hover'], 'chosen.hover'],
  [['chosen', 'hover', 'pressed'], 'chosen.pressed'], [['chosen', 'focus'], 'chosen.focus'], [['chosen', 'disabled', 'inactive'], 'chosen.disabled'],
]
const SHELL_ASSETS = join(ROOT, 'berberine/shell/dist/widget/assets')

const PLAIN = `<p className="text-xs" data-brne="note">{props.text}</p>`
const CSP = /WIDGET_CSP = "([^"]+)"/.exec(readFileSync(join(ROOT, 'apps/desktop/src/berberine-origin.ts'), 'utf8'))?.[1]
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

function attributesOf(mix) {
  const found = []
  wear({ setAttribute: (name, value) => { found.push(`${name}="${value}"`) }, removeAttribute: () => undefined }, mix)
  return found.join(' ')
}

function serve(folder) {
  const answers = {
    program: { text: 'root = Stack([CardHeader("Skins", s.note), Note(s.note)])\ns = Query("get", {}, {count: 0, note: "ready"})\n', rev: 1, catalog: PAGE_CATALOG },
    call: { ok: true, result: { count: 0, note: 'ready' } },
  }
  return createServer((request, response) => {
    const url = new URL(request.url, 'http://page')
    const send = (type, body) => { response.writeHead(200, { 'content-type': type, 'content-security-policy': CSP }).end(body) }
    const api = /^\/api\/widgets\/[^/]+\/(\w+)$/.exec(url.pathname)?.[1]
    if (api === 'stream') { response.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: {"type":"hello","rev":1,"programRev":1}\n\n'); return }
    if (api !== undefined) { send('application/json', JSON.stringify(answers[api])); return }
    if (url.pathname === '/skin.css') { send('text/css', [skin, other, still, titled, states].map(compileSkin).join('\n')); return }
    const asset = /^\/widget\/assets\/([\w.-]+)$/.exec(url.pathname)?.[1]
    if (asset !== undefined && readdirSync(SHELL_ASSETS).includes(asset)) { send(TYPES[extname(asset)] ?? 'application/octet-stream', readFileSync(join(SHELL_ASSETS, asset))); return }
    const file = url.pathname.replace(`/widget/${SLUG}/`, '') || 'index.html'
    if (!readdirSync(folder, { recursive: true }).includes(file)) { response.writeHead(404).end(); return }
    const body = readFileSync(join(folder, file), extname(file) === '.html' ? 'utf8' : undefined)
    const layers = url.searchParams.get('layers')
    send(TYPES[extname(file)] ?? 'application/octet-stream', layers === null || typeof body !== 'string' ? body : body
      .replace('<html', `<html ${attributesOf(Object.fromEntries(layers.split(',').map((layer) => layer.split(':')).map(([layer, name = skin.name]) => [layer, name])))}`)
      .replace('<head>', '<head><link rel="stylesheet" href="/skin.css">'))
  })
}

const READ = () => {
  const hitOf = (id) => { document.getElementById(id).scrollIntoView({ block: 'center' }); const { left, top, width, height } = document.getElementById(id).getBoundingClientRect(); return document.elementFromPoint(left + width / 2, top + height / 2)?.id }
  const boxOf = (id) => {
    const control = document.getElementById(id)
    control.scrollIntoView({ block: 'center' })
    const { left, top, width, height } = control.getBoundingClientRect()
    const [x, y] = [left + width / 2, top + height / 2]
    return [[x, y], [x - 11, y - 11], [x + 11, y - 11], [x - 11, y + 11], [x + 11, y + 11]].map(([across, down]) => document.elementFromPoint(across, down)?.closest('[id]')?.id)
  }
  const controls = ['press', 'mark', 'ticked', 'switch']
  const boxes = controls.map((id) => boxOf(id))
  const header = document.createElement('div')
  header.id = 'header'
  header.style.cssText = 'position: sticky; top: 0; height: 100vh; margin-bottom: -100vh'
  document.body.prepend(header)
  const covered = controls.map((id) => boxOf(id))
  header.remove()
  const of = (id) => {
    const style = getComputedStyle(document.getElementById(id))
    return Object.fromEntries(['backgroundColor', 'color', 'height', 'width', 'paddingLeft', 'borderTopColor', 'borderTopWidth', 'borderTopStyle', 'borderTopLeftRadius', 'boxShadow', 'fontFamily', 'fontSize', 'lineHeight', 'fontWeight', 'transitionDuration', 'position'].map((key) => [key, style[key]]))
  }
  const plain = of('plain')
  const label = of('label')
  const alert = of('alert')
  const newer = ['--control', '--error-note', '--clear-fill']
  for (const name of newer) document.body.style.setProperty(name, 'initial')
  document.body.getBoundingClientRect()
  for (const change of document.getAnimations()) change.finish()
  const older = of('plain')
  const olderLabel = of('label')
  const olderAlert = of('alert')
  for (const name of newer) document.body.style.removeProperty(name)
  return { controls, boxes, covered, plain, older, label, olderLabel, alert, olderAlert, large: of('large'), placed: of('placed'), tall: of('tall'), shared: of('shared'), wide: of('wide'), underPointer: hitOf('inside'), title: of('title'), mark: of('mark'), press: of('press'), danger: of('danger'), field: of('field'), wrong: of('wrong'), own: of('own') }
}

const sheet = (path) => readFileSync(join(ROOT, 'berberine/shell', path), 'utf8')
check('the build has the base look of the source (run build:artifacts)', sheet('dist/tokens/skin-base.css') === sheet('src/skin/base.css'))

let browser
let server
try {
  const outcome = await gatePage(work, SLUG, { 'page/parts.tsx': PARTS, 'page/library.tsx': `import { Parts } from './parts.tsx'\n${LIBRARY.replace(PLAIN, '<div data-brne="note">{props.text}<Parts /></div>')}` })
  check('the page passes the page gates', outcome.build !== undefined, JSON.stringify(outcome.gates.filter((gate) => !gate.ok)))
  const folder = join(work, 'profile', SLUG, outcome.build.name)
  const built = readdirSync(folder, { recursive: true }).map(String).filter((file) => /\.(?:css|js|html)$/.test(file)).map((file) => readFileSync(join(folder, file), 'utf8')).join('\n')
  check('the build knows nothing of the skin', !built.includes(skin.name))

  server = serve(folder)
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  browser = await chromium.launch({ channel: 'chrome' })
  const errors = []
  const open = async (layers, media = {}) => {
    const page = await browser.newPage({ viewport: { width: 400, height: 500 }, colorScheme: 'light', ...media })
    page.on('console', (message) => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()) })
    page.on('pageerror', (error) => { errors.push(String(error)) })
    await page.goto(`http://127.0.0.1:${String(server.address().port)}/widget/${SLUG}/?slug=${SLUG}${layers === undefined ? '' : `&layers=${layers.join(',')}`}`)
    await page.locator('#press').waitFor({ timeout: 15_000 })
    return page
  }
  const look = async (layers, media) => {
    const page = await open(layers, media)
    const read = await page.evaluate(READ)
    await page.close()
    return read
  }
  const titleFaces = async (layers) => {
    const page = await open(layers)
    const faces = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(({ family }) => family.includes('Bricolage Grotesque')).map(({ status }) => status) })
    await page.close()
    return faces
  }
  const signOf = async (page, on) => {
    const control = page.locator('#plain')
    await page.mouse.move(1, 1)
    await control.evaluate((element, on) => {
      const mark = (state, name, value) => { if (on.includes(state)) element.setAttribute(name, value); else element.removeAttribute(name) }
      document.documentElement.toggleAttribute('data-inactive', on.includes('inactive'))
      mark('open', 'aria-expanded', 'true')
      mark('busy', 'aria-busy', 'true')
      mark('chosen', 'aria-pressed', 'true')
      mark('disabled', 'disabled', '')
      element.blur()
      if (on.includes('focus')) element.focus({ focusVisible: true })
    }, on)
    if (on.includes('hover') || on.includes('pressed')) await control.hover()
    if (on.includes('pressed')) await page.mouse.down()
    const read = await control.evaluate((element) => {
      for (const change of document.getAnimations()) change.finish()
      const { boxShadow, borderTopLeftRadius, opacity, outlineWidth, outlineOffset } = getComputedStyle(element)
      return { x: boxShadow === 'none' ? undefined : Number.parseFloat(boxShadow.replace(/^rgba?\([^)]*\) /, '')), corner: borderTopLeftRadius, opacity, outlineWidth, outlineOffset }
    })
    if (on.includes('pressed')) await page.mouse.up()
    return read
  }
  const eachState = async () => {
    const page = await open([`surface:${states.name}`, `shape:${states.name}`, `colours:${states.name}`])
    const read = {}
    for (const [on] of COMBINED) read[on.join('+')] = await signOf(page, on)
    await page.close()
    return read
  }
  const countClicks = (page) => page.evaluate(() => { document.getElementById('press').addEventListener('click', ({ currentTarget }) => { currentTarget.dataset.clicks = String(Number(currentTarget.dataset.clicks ?? 0) + 1) }) })
  const clicksOutside = async (layers) => {
    const page = await open(layers)
    const { x, y, width, height } = await page.locator('#press').boundingBox()
    await countClicks(page)
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.waitForTimeout(400)
    await page.mouse.move(x + width / 2, 495)
    await page.mouse.up()
    const clicks = await page.locator('#press').getAttribute('data-clicks')
    await page.close()
    return clicks
  }
  const missedAtTheEdge = async (layers) => {
    const page = await open(layers)
    const { x, y, width, height } = await page.locator('#press').boundingBox()
    await countClicks(page)
    const missed = []
    for (const [edge, across, down] of [['top', width / 2, 0.6], ['bottom', width / 2, height - 0.6], ['left', 0.6, height / 2], ['right', width - 0.6, height / 2]]) {
      await page.mouse.move(1, 1)
      await page.waitForTimeout(400)
      const before = await page.locator('#press').getAttribute('data-clicks')
      await page.mouse.move(x + across, y + down)
      await page.waitForTimeout(400)
      await page.mouse.down()
      await page.waitForTimeout(400)
      await page.mouse.up()
      if (await page.locator('#press').getAttribute('data-clicks') === before) missed.push(edge)
    }
    await page.close()
    return missed
  }
  const [plain, whole, colours, surface, shape, type, dark, forced, mixed, motion] = await Promise.all([look(), look(LAYERS), look(['colours']), look(['surface']), look(['shape']), look(['type']), look(LAYERS, { colorScheme: 'dark' }), look(LAYERS, { forcedColors: 'active' }), look([`colours:${skin.name}`, `surface:${other.name}`]), look(['motion'])])

  check('the built page wears a skin that came after the build', whole.press.borderTopWidth === '3px' && whole.press.borderTopLeftRadius === '13px' && whole.press.fontFamily.includes('Courier New') && whole.press.backgroundColor === 'rgb(138, 28, 124)' && whole.press.color === 'rgb(255, 255, 255)', JSON.stringify(whole.press))
  check('a box of the author with a material follows the skin', plain.own.borderTopStyle === 'solid' && whole.own.borderTopStyle === 'dashed', JSON.stringify([plain.own, whole.own]))
  check('a danger Button stays apart from the main Button', whole.danger.backgroundColor !== whole.press.backgroundColor, JSON.stringify(whole.danger))
  check('the colours alone change no surface', colours.press.backgroundColor === whole.press.backgroundColor && colours.press.borderTopWidth === plain.press.borderTopWidth && colours.press.borderTopLeftRadius === plain.press.borderTopLeftRadius, JSON.stringify(colours.press))
  check('the surface alone changes no colour, corner, or font', surface.press.borderTopWidth === '3px' && surface.press.backgroundColor === plain.press.backgroundColor && surface.press.borderTopLeftRadius === plain.press.borderTopLeftRadius && surface.press.fontFamily === plain.press.fontFamily, JSON.stringify(surface.press))
  check('a plain Button has the fill of its own role, and the fill of a card in a page from before that role', whole.plain.backgroundColor === 'rgb(241, 227, 239)' && whole.older.backgroundColor === 'rgb(255, 253, 245)' && plain.plain.backgroundColor === plain.older.backgroundColor, JSON.stringify([whole.plain, whole.older]))
  check('an error message and a quiet Badge have fills of their own, and the old fills in a page from before these roles', whole.alert.backgroundColor === 'rgb(251, 224, 228)' && whole.olderAlert.backgroundColor === 'rgb(255, 253, 245)' && whole.label.backgroundColor === 'rgb(233, 247, 224)' && whole.olderLabel.backgroundColor === 'rgba(0, 0, 0, 0)' && plain.label.backgroundColor === plain.olderLabel.backgroundColor && plain.alert.backgroundColor === plain.olderAlert.backgroundColor, JSON.stringify([whole.alert, whole.olderAlert, whole.label, whole.olderLabel]))
  check('a title and a Button have the text style that the skin gives them', plain.title.fontSize === plain.own.fontSize && type.title.fontSize === '19px' && type.title.lineHeight.startsWith('24') && plain.press.fontSize === '14px' && type.press.fontSize === '15px' && type.press.fontWeight === '500', JSON.stringify([plain.title, type.title, plain.press, type.press]))
  check('a text class of the author wins against the skin', [plain, whole].every(({ large }) => large.fontSize === '18px' && large.fontWeight === '400'), JSON.stringify([plain.large, whole.large]))
  const faces = [await titleFaces(), await titleFaces([`type:${titled.name}`])]
  check('a place class of the author wins on a Button', [plain, whole].every(({ placed }) => placed.position === 'absolute'), JSON.stringify([plain.placed, whole.placed]))
  check('a size class of the author wins on a small Button', [plain, whole].every(({ tall, wide }) => tall.height === '40px' && tall.width === '80px' && wide.height === '36px' && wide.width === '36px'), JSON.stringify([plain.tall, plain.wide, whole.tall, whole.wide]))
  check('a small Button that shares a row stays as wide as its text', [plain, whole].every(({ shared }) => Number.parseFloat(shared.width) > 100), JSON.stringify([plain.shared, whole.shared]))
  check('a Button, a Checkbox, and a Switch take a click on 24 by 24 points', [plain, whole].every(({ controls, boxes }) => boxes.every((box, at) => box.every((id) => id === controls[at]))), JSON.stringify([plain.boxes, whole.boxes]))
  check('a header with no z-index covers a control that scrolls under it, with its click box', [plain, whole].every(({ covered }) => covered.flat().every((id) => id === 'header')), JSON.stringify([plain.covered, whole.covered]))
  check('the pointer reaches the content of a Button', [plain, whole].every(({ underPointer }) => underPointer === 'inside'), JSON.stringify([plain.underPointer, whole.underPointer]))
  check('the title font of a skin loads from the app, and a page with no skin loads none', JSON.stringify(faces) === '[[],["loaded"]]', JSON.stringify(faces))
  check('the motion alone changes only the time', motion.press.transitionDuration === '0.21s' && plain.press.transitionDuration === '0.15s' && JSON.stringify({ ...motion.press, transitionDuration: '' }) === JSON.stringify({ ...plain.press, transitionDuration: '' }), JSON.stringify([plain.press, motion.press]))
  check('a Checkbox has a look of its own', whole.mark.borderTopStyle === 'dotted' && whole.field.borderTopStyle === 'solid' && plain.mark.borderTopStyle === 'solid', JSON.stringify(whole.mark))
  check('a field has the size that the skin gives it', plain.field.height === '32px' && shape.field.height === '47px' && shape.field.paddingLeft === '21px' && surface.field.height === '32px', JSON.stringify([plain.field, shape.field]))
  check('the shape alone changes only the corners and the sizes', shape.press.borderTopLeftRadius === '13px' && shape.press.backgroundColor === plain.press.backgroundColor && shape.press.fontFamily === plain.press.fontFamily, JSON.stringify(shape.press))
  check('the type alone changes only the letters', type.press.fontFamily.includes('Courier New') && type.press.backgroundColor === plain.press.backgroundColor && type.press.borderTopLeftRadius === plain.press.borderTopLeftRadius, JSON.stringify(type.press))
  check('the colours of one skin go with the surface of another', mixed.press.backgroundColor === whole.press.backgroundColor && mixed.press.borderTopWidth === '1px' && mixed.press.boxShadow !== whole.press.boxShadow && mixed.press.boxShadow !== plain.press.boxShadow, JSON.stringify(mixed.press))
  check('the dark mode has colours of its own', dark.own.backgroundColor !== whole.own.backgroundColor && dark.own.color !== whole.own.color, JSON.stringify(dark.own))
  check('a class of the author does not hide an error', [plain, whole, dark].every(({ field, wrong }) => wrong.borderTopColor !== field.borderTopColor), JSON.stringify([plain.wrong, whole.wrong]))
  check('forced colours take the shadow away and keep a line, also with a class of the author', forced.wrong.boxShadow === 'none' && forced.wrong.borderTopStyle === 'solid' && forced.own.borderTopStyle === 'solid', JSON.stringify([forced.wrong, forced.own]))
  const seen = await eachState()
  const wrongStates = COMBINED.filter(([on, wins]) => seen[on.join('+')].x !== SIGNS[wins]).map(([on, wins]) => ({ on, wins, read: seen[on.join('+')].x }))
  check('of two states that are true, the later one of the spec shows, and a chosen Button has looks of its own', wrongStates.length === 0, JSON.stringify(wrongStates))
  check('the corner of a press ends with the press', seen['open+hover+pressed'].corner === '2px' && seen[''].corner !== '2px' && seen.chosen.corner === seen[''].corner, JSON.stringify(seen))
  check('a skin sets how strong a control that is off shows, and the size of the focus mark', seen['busy+disabled'].opacity === '0.6' && seen[''].opacity === '1' && seen['hover+focus'].outlineWidth === '4px' && seen['hover+focus'].outlineOffset === '5px', JSON.stringify(seen))
  const missed = [...await missedAtTheEdge(), ...await missedAtTheEdge(LAYERS)]
  check('a slow click on each edge of a Button that moves arrives', missed.length === 0, JSON.stringify(missed))
  const outside = [await clicksOutside(), await clicksOutside(LAYERS), await clicksOutside([`surface:${still.name}`])]
  check('a press that ends away from a Button does not count, also when the skin does not move it', outside.every((clicks) => clicks === null), JSON.stringify(outside))
  check('the page shows no error, also none of the content security policy', errors.length === 0, JSON.stringify(errors))
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
} finally {
  await browser?.close()
  server?.closeAllConnections()
  server?.close()
}
if (failed === 0) rmSync(work, { recursive: true, force: true })
console.log(failed === 0 ? 'skin-served: pass' : `skin-served: ${String(failed)} failed (work ${work})`)
process.exit(failed === 0 ? 0 : 1)
