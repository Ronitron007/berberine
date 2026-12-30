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

const PARTS = `import { Button } from '@berberine/shell/ui/button.tsx'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'
import { Input } from '@berberine/shell/ui/input.tsx'

export function Parts() {
  return (
    <div className="flex flex-col gap-2 p-4">
      <Button id="press">Save</Button>
      <Button id="danger" variant="destructive">Delete</Button>
      <Button id="plain" variant="outline">Later</Button>
      <Checkbox id="mark" aria-label="Done" />
      <Input id="field" aria-label="Name" />
      <Input id="wrong" aria-label="Wrong" aria-invalid="true" className="border-border shadow-sm" />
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
const skin = readSkin(later)
const other = readSkin(JSON.parse(readFileSync(join(ROOT, 'berberine/shell/src/skin/skins/frost.json'), 'utf8')))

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
    if (url.pathname === '/skin.css') { send('text/css', `${compileSkin(skin)}\n${compileSkin(other)}`); return }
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
  const of = (id) => {
    const style = getComputedStyle(document.getElementById(id))
    return Object.fromEntries(['backgroundColor', 'color', 'height', 'paddingLeft', 'borderTopColor', 'borderTopWidth', 'borderTopStyle', 'borderTopLeftRadius', 'boxShadow', 'fontFamily'].map((key) => [key, style[key]]))
  }
  const plain = of('plain')
  document.body.style.setProperty('--control', 'initial')
  document.body.getBoundingClientRect()
  for (const change of document.getAnimations()) change.finish()
  const older = of('plain')
  document.body.style.removeProperty('--control')
  return { plain, older, mark: of('mark'), press: of('press'), danger: of('danger'), field: of('field'), wrong: of('wrong'), own: of('own') }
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
  const look = async (layers, media = {}) => {
    const page = await browser.newPage({ viewport: { width: 400, height: 500 }, colorScheme: 'light', ...media })
    page.on('console', (message) => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()) })
    page.on('pageerror', (error) => { errors.push(String(error)) })
    await page.goto(`http://127.0.0.1:${String(server.address().port)}/widget/${SLUG}/?slug=${SLUG}${layers === undefined ? '' : `&layers=${layers.join(',')}`}`)
    await page.locator('#press').waitFor({ timeout: 15_000 })
    const read = await page.evaluate(READ)
    await page.close()
    return read
  }
  const [plain, whole, colours, surface, shape, type, dark, forced, mixed] = await Promise.all([look(), look(LAYERS), look(['colours']), look(['surface']), look(['shape']), look(['type']), look(LAYERS, { colorScheme: 'dark' }), look(LAYERS, { forcedColors: 'active' }), look([`colours:${skin.name}`, `surface:${other.name}`])])

  check('the built page wears a skin that came after the build', whole.press.borderTopWidth === '3px' && whole.press.borderTopLeftRadius === '13px' && whole.press.fontFamily.includes('Courier New') && whole.press.backgroundColor === 'rgb(138, 28, 124)' && whole.press.color === 'rgb(255, 255, 255)', JSON.stringify(whole.press))
  check('a box of the author with a material follows the skin', plain.own.borderTopStyle === 'solid' && whole.own.borderTopStyle === 'dashed', JSON.stringify([plain.own, whole.own]))
  check('a danger Button stays apart from the main Button', whole.danger.backgroundColor !== whole.press.backgroundColor, JSON.stringify(whole.danger))
  check('the colours alone change no surface', colours.press.backgroundColor === whole.press.backgroundColor && colours.press.borderTopWidth === plain.press.borderTopWidth && colours.press.borderTopLeftRadius === plain.press.borderTopLeftRadius, JSON.stringify(colours.press))
  check('the surface alone changes no colour, corner, or font', surface.press.borderTopWidth === '3px' && surface.press.backgroundColor === plain.press.backgroundColor && surface.press.borderTopLeftRadius === plain.press.borderTopLeftRadius && surface.press.fontFamily === plain.press.fontFamily, JSON.stringify(surface.press))
  check('a plain Button has the fill of its own role, and the fill of a card in a page from before that role', whole.plain.backgroundColor === 'rgb(241, 227, 239)' && whole.older.backgroundColor === 'rgb(255, 253, 245)' && plain.plain.backgroundColor === plain.older.backgroundColor, JSON.stringify([whole.plain, whole.older]))
  check('a Checkbox has a look of its own', whole.mark.borderTopStyle === 'dotted' && whole.field.borderTopStyle === 'solid' && plain.mark.borderTopStyle === 'solid', JSON.stringify(whole.mark))
  check('a field has the size that the skin gives it', plain.field.height === '32px' && shape.field.height === '47px' && shape.field.paddingLeft === '21px' && surface.field.height === '32px', JSON.stringify([plain.field, shape.field]))
  check('the shape alone changes only the corners and the sizes', shape.press.borderTopLeftRadius === '13px' && shape.press.backgroundColor === plain.press.backgroundColor && shape.press.fontFamily === plain.press.fontFamily, JSON.stringify(shape.press))
  check('the type alone changes only the letters', type.press.fontFamily.includes('Courier New') && type.press.backgroundColor === plain.press.backgroundColor && type.press.borderTopLeftRadius === plain.press.borderTopLeftRadius, JSON.stringify(type.press))
  check('the colours of one skin go with the surface of another', mixed.press.backgroundColor === whole.press.backgroundColor && mixed.press.borderTopWidth === '1px' && mixed.press.boxShadow !== whole.press.boxShadow && mixed.press.boxShadow !== plain.press.boxShadow, JSON.stringify(mixed.press))
  check('the dark mode has colours of its own', dark.own.backgroundColor !== whole.own.backgroundColor && dark.own.color !== whole.own.color, JSON.stringify(dark.own))
  check('a class of the author does not hide an error', [plain, whole, dark].every(({ field, wrong }) => wrong.borderTopColor !== field.borderTopColor), JSON.stringify([plain.wrong, whole.wrong]))
  check('forced colours take the shadow away and keep a line, also with a class of the author', forced.wrong.boxShadow === 'none' && forced.wrong.borderTopStyle === 'solid' && forced.own.borderTopStyle === 'solid', JSON.stringify([forced.wrong, forced.own]))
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
