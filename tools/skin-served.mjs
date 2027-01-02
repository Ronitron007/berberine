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
import { gatePage } from './fixtures/page-gates.mjs'
import { LIBRARY, PAGE_CATALOG } from './fixtures/page-widget.mjs'
import { arrivals, LATER, moving, STILL } from './fixtures/skin-arrival.mjs'
import { COMBINED, IN_A_CHOSEN_ROW, laid, other, PARTS, SIGNS, skin, spread, states, still, titled } from './fixtures/skin-parts.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const { chromium } = createRequire(join(ROOT, 'berberine/storybook/package.json'))('playwright-core')
const SLUG = 'skin-served'
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-skin-served-')))
let failed = 0

function check(name, ok, detail = '') {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === '' ? '' : `: ${String(detail).slice(0, 2000)}`}`)
}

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
    if (url.pathname === '/skin.css') { send('text/css', [skin, other, still, titled, states, laid, spread, moving].map(compileSkin).join('\n')); return }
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
  const outcome = await gatePage(work, SLUG, { 'page/parts.tsx': PARTS, 'page/later.tsx': LATER, 'page/library.tsx': `import { Parts } from './parts.tsx'\n${LIBRARY.replace(PLAIN, '<div data-brne="note">{props.text}<Parts /></div>')}` })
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
  const knobPlaces = async (layers, media) => {
    const page = await open(layers, media)
    const places = await page.evaluate(async () => {
      const control = document.getElementById('switch')
      const seen = new Set([control.firstElementChild.getBoundingClientRect().left])
      control.click()
      for (const end = performance.now() + 500; performance.now() < end; await new Promise(requestAnimationFrame)) seen.add(control.firstElementChild.getBoundingClientRect().left)
      return seen.size
    })
    await page.close()
    return places
  }
  const titleFaces = async (layers) => {
    const page = await open(layers)
    const faces = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(({ family }) => family.includes('Bricolage Grotesque')).map(({ status }) => status) })
    await page.close()
    return faces
  }
  const shadowOf = (locator) => locator.evaluate((element) => {
    for (const change of document.getAnimations()) change.finish()
    const { boxShadow } = getComputedStyle(element)
    return boxShadow === 'none' ? undefined : Number.parseFloat(boxShadow.replace(/^rgba?\([^)]*\) /, ''))
  })
  const chosenRow = async () => {
    const page = await open([`surface:${states.name}`, `colours:${states.name}`])
    const [row, button] = ['[aria-label=Open] > li', '[aria-label=Open] > li > button'].map((selector) => page.locator(selector))
    const read = []
    for (const [on] of IN_A_CHOSEN_ROW) {
      await page.mouse.move(1, 1)
      await button.evaluate((element, on) => {
        document.documentElement.toggleAttribute('data-inactive', on.includes('inactive'))
        element.blur()
        if (on.includes('focus')) element.focus({ focusVisible: true })
      }, on)
      if (on.includes('hover')) await button.hover()
      if (on.includes('pressed')) await page.mouse.down()
      read.push([await shadowOf(row), await shadowOf(button)])
      if (on.includes('pressed')) await page.mouse.up()
    }
    await page.close()
    return read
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
  const measured = async (layers) => {
    const page = await open(layers)
    const at = (selector) => page.locator(selector).first()
    const box = (selector) => at(selector).evaluate((element) => { const { left, top, width, height } = element.getBoundingClientRect(); return { left, top, width, height } })
    const style = (selector, name) => at(selector).evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), name)
    const below = async (control, popup) => {
      await at(control).click()
      await at(popup).waitFor()
      await page.waitForTimeout(600)
      const [from, to] = [await box(control), await box(popup)]
      const read = { gap: Math.round(Math.max(to.top - from.top - from.height, from.top - to.top - to.height)), width: Math.round(to.width), padding: await style(popup, 'padding') }
      await page.keyboard.press('Escape')
      await at(popup).waitFor({ state: 'hidden' })
      return read
    }
    const knob = async (id, during = () => undefined) => {
      await at(id).hover()
      await during()
      await page.waitForTimeout(400)
      const [track, mark] = [await box(id), await box(`${id} [data-slot=switch-thumb]`)]
      return { width: Math.round(mark.width), high: Math.round(mark.height), middle: Math.round(mark.left + mark.width / 2 - track.left), across: Math.round(mark.top + mark.height / 2 - track.top) }
    }
    const row = '[aria-label=Days] > li'
    const read = {
      avatar: await style('[data-brne=avatar]', 'border-top-left-radius'), badge: [await style('#label', 'height'), await style('#label', 'padding-left')], icon: [await style('#icon', 'width'), await style('#small-icon', 'width')],
      off: await knob('#switch'), on: await knob('#lit'), pressed: await knob('#switch', () => page.mouse.down()),
      rows: await Promise.all([`${row}:nth-child(1)`, `${row}:nth-child(1) button`, `${row}:nth-child(2)`, `${row}:nth-child(3)`, '[aria-label=Own] > li'].map((selector) => style(selector, 'border-radius'))),
      line: [await style(row, 'border-bottom-width'), (await style(row, 'border-image-source')).includes('30px'), await style(`${row}:nth-child(3)`, 'border-image-source')],
      start: [await style(`${row}:nth-child(2) > div > span`, 'padding-left'), await style(`${row}:nth-child(2) > div > span`, 'padding-right')],
      segments: [await style('[data-brne=segmented-control] [role]', 'column-gap'), await style('[data-brne=segmented-control-item]', 'padding-left'), Math.round((await box('[data-brne=segmented-control] .brne-track')).width), Math.round((await box('[data-brne=segmented-control].max-w-none .brne-track')).width)],
    }
    await page.mouse.up()
    Object.assign(read, { popup: await below('[data-brne=popover-trigger]', '[data-brne=popover-content]'), menu: await below('[data-brne=select-trigger]', '[data-brne=select-content]') })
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
  const arranged = async (layers) => {
    const page = await open(layers)
    const found = await page.evaluate(() => {
      const root = document.getElementById('laid')
      const all = (selector) => [...root.querySelectorAll(selector)]
      const box = (element) => element.getBoundingClientRect()
      const text = (element) => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect() }
      const [ours, hidden] = all('[data-brne=number-input]')
      const fieldOf = (part) => { const [label, control] = [part.firstElementChild, part.querySelector('input:not([type=hidden]), textarea, button')]; return [text(label), box(control)] }
      const beside = (part) => { const [label, control] = fieldOf(part); return Math.round(control.left - label.right) >= 12 && label.top < control.bottom && label.bottom > control.top }
      const footer = root.querySelector('[data-slot=card-footer]')
      const [cancel, store] = [...footer.children].map(box)
      const tabs = root.querySelector('[data-slot=tabs-list]')
      const [lunch, dinner] = all('[data-brne=list-row]').map(box)
      const title = text(root.querySelector('[data-slot=card-title]'))
      const pieces = all('label, input:not([type=hidden]), textarea, button, [data-brne=list-row], [data-slot=card-title]').filter((piece) => box(piece).width > 1).map(box)
      return {
        beside: [ours, ...all('[data-brne=textarea], [data-brne=chip-group], [data-brne=select]')].map(beside),
        lost: Math.round(box(hidden.querySelector('input')).left - box(hidden).left),
        ends: [Math.round(cancel.left - box(footer).left), Math.round(box(footer).right - store.right)],
        shared: Math.abs(cancel.width - store.width) < 1,
        tabs: Math.round(box(tabs.parentElement).width - box(tabs).width) === 0,
        between: Math.round(dinner.top - lunch.bottom),
        middle: Math.abs((title.left + title.right) / 2 - (box(root).left + box(root).right) / 2) < 1,
        backward: pieces.filter((piece, at) => at > 0 && piece.bottom <= pieces[at - 1].top + 1).length + pieces.filter((piece, at) => at > 0 && Math.abs(piece.top - pieces[at - 1].top) < 2 && piece.left < pieces[at - 1].left).length,
        wide: root.scrollWidth <= root.clientWidth,
      }
    })
    await page.locator('#laid [data-brne=select] [role=combobox]').click()
    const option = page.getByRole('option', { name: 'Kilogram' })
    await option.waitFor()
    found.tickFirst = await option.evaluate((row) => row.querySelector('svg').getBoundingClientRect().left < row.firstElementChild.getBoundingClientRect().left)
    await page.keyboard.press('Escape')
    await page.locator('#laid [data-brne=dialog-trigger]').click()
    found.dialogMiddle = await page.locator('[data-brne=dialog-content]').evaluate((dialog) => {
      const range = document.createRange()
      range.selectNodeContents(dialog.querySelector('h2'))
      const [title, around] = [range.getBoundingClientRect(), dialog.getBoundingClientRect()]
      return Math.abs((title.left + title.right) / 2 - (around.left + around.right) / 2) < 1
    })
    await page.close()
    return found
  }
  const drawnMarks = async (layers) => {
    const page = await open(layers)
    const style = (selector) => page.locator(selector).first().evaluate((element) => { const { color, outlineColor, outlineStyle, strokeWidth, strokeLinecap, width } = getComputedStyle(element); return { color, outlineColor, outlineStyle, strokeWidth, strokeLinecap, width } })
    const marks = []
    for (const control of ['#laid [role=tab]:text-is("Day")', '#plain']) {
      await page.locator(control).focus()
      await page.keyboard.press('Shift')
      await page.waitForTimeout(400)
      marks.push(await style(control))
    }
    const found = { marks, lines: await Promise.all(['usual', 'own', 'classed'].map((name) => style(`#${name}-line`))), chevron: await style('#laid [data-brne=select] [role=combobox] svg'), link: await style('#link') }
    await page.close()
    return found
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
  const rows = await chosenRow()
  check('a chosen row keeps its look below the look of its button, which takes a hover and the looks of a chosen thing', JSON.stringify(rows) === JSON.stringify(IN_A_CHOSEN_ROW.map(([, looks]) => looks.map((state) => SIGNS[state]))), JSON.stringify(rows))
  const [usual, sized] = [await measured(), await measured([`shape:${states.name}`])]
  const same = (name, today, given) => { check(name, JSON.stringify(today(usual)) === JSON.stringify(given[0]) && JSON.stringify(today(sized)) === JSON.stringify(given[1]), JSON.stringify([today(usual), today(sized)])) }
  same('a skin sets the corner of an Avatar, the size of a Badge, and the icon of a Button', ({ avatar, badge, icon }) => [avatar, ...badge, ...icon], [['4px', '20px', '8px', '16px', '16px'], ['16px', '26px', '13px', '22px', '14px']])
  same('the knob of a Switch has a size when it is off, on, and pressed, stays in the middle of its end, and leaves the gap', ({ off, on, pressed }) => [off, on, pressed].map(({ width, high, middle, across }) => [width, high, middle, across]), [[[14, 14, 9, 9], [14, 14, 23, 9], [14, 14, 9, 9]], [[12, 12, 16, 16], [20, 20, 36, 16], [26, 26, 16, 16]]])
  same('a skin sets the corners of the rows and of the ends of a List, and a corner class of the author wins', ({ rows }) => rows, [['0px', '4px', '0px', '0px', '8px'], ['15px 15px 3px 3px', '15px 15px 3px 3px', '3px', '3px 3px 15px 15px', '9px']])
  same('a skin sets the line between two rows and the space at the start and the end of a row', ({ line, start }) => [...line, ...start], [['1px', false, 'none', '10px', '10px'], ['2px', true, 'none', '18px', '6px']])
  same('a skin sets the gap and the side of a segment, and how wide the control becomes, and max-w-none of the author wins', ({ segments }) => segments, [['0px', '4px', 344, 344], ['7px', '9px', 200, 344]])
  same('a skin sets the distance, the width, and the inner space of a Popover and of a menu', ({ popup, menu }) => [popup, menu], [[{ gap: 4, width: 256, padding: '12px' }, { gap: 4, width: 96, padding: '4px' }], [{ gap: 13, width: 222, padding: '17px 21px' }, { gap: 13, width: 190, padding: '6px' }]])
  const [today, moved, filled] = [await arranged(), await arranged([`arrangement:${laid.name}`]), await arranged([`arrangement:${spread.name}`])]
  const forms = ({ beside, lost, shared, tabs, between, middle, tickFirst, dialogMiddle }) => ({ beside, lost, shared, tabs, between, middle, tickFirst, dialogMiddle })
  check('the default look keeps each piece in its place', JSON.stringify(forms(today)) === JSON.stringify({ beside: [false, false, false, false], lost: 0, shared: false, tabs: false, between: 0, middle: false, tickFirst: false, dialogMiddle: false }), JSON.stringify(today))
  check('a skin picks the form of each part', JSON.stringify(forms(moved)) === JSON.stringify({ beside: [true, true, true, true], lost: 0, shared: false, tabs: true, between: 4, middle: true, tickFirst: true, dialogMiddle: true }), JSON.stringify(moved))
  check('the Buttons stand at the start, at the end, or share the width', today.ends[0] < today.ends[1] && moved.ends[0] > moved.ends[1] && filled.shared && filled.ends[0] === filled.ends[1], JSON.stringify([today, moved, filled].map(({ ends }) => ends)))
  check('no form turns the order of the page around, and nothing is wider than its place', [today, moved, filled].every(({ backward, wide }) => backward === 0 && wide), JSON.stringify([today, moved, filled].map(({ backward, wide }) => [backward, wide])))
  const [bare, inked, airy] = [await drawnMarks(), await drawnMarks(LAYERS), await drawnMarks([`shape:${other.name}`])]
  check('the focus mark on a chosen tab with a strong fill has the colour of its label, and the mark on a Button keeps its own', inked.marks[0].outlineStyle === 'solid' && inked.marks[0].outlineColor === inked.marks[0].color && inked.marks[1].outlineColor !== inked.marks[1].color && bare.marks[0].outlineColor === bare.marks[1].outlineColor, JSON.stringify([bare.marks, inked.marks]))
  check('a skin sets the line and the size of an icon, and a line of the author wins', JSON.stringify([bare, inked, airy].map(({ lines, chevron }) => [...lines.map(({ strokeWidth }) => strokeWidth), chevron.width])) === JSON.stringify([['2px', '1px', '1px', '16px'], ['2.75px', '1px', '1px', '16px'], ['1.5px', '1px', '1px', '18px']]) && inked.lines[0].strokeLinecap === 'square', JSON.stringify([bare, inked, airy].map(({ lines, chevron }) => [lines, chevron])))
  check('a link has a colour of its own', bare.link.color === plain.title.color && inked.link.color === 'rgb(27, 77, 255)', JSON.stringify([bare.link, plain.title, inked.link]))
  const [silent, arriving, calm] = [await arrivals(open), await arrivals(open, [`motion:${moving.name}`]), await arrivals(open, [`motion:${moving.name}`], { reducedMotion: 'reduce' })]
  check('a new row of a List and of a Table and a new Alert move in, and they come to rest', JSON.stringify(arriving.added) === JSON.stringify({ ...STILL, moved: ['alert', 'list-row', 'table-row'] }), JSON.stringify(arriving))
  check('a row that opens with its page or with its List, or whose List shows again, stays still', [arriving.first, arriving.opened, arriving.shown].every((seen) => JSON.stringify(seen) === JSON.stringify(STILL)), JSON.stringify(arriving))
  check('nothing arrives in the default look or with Reduce Motion', [silent, calm].every((seen) => Object.values(seen).every((one) => JSON.stringify(one) === JSON.stringify(STILL))), JSON.stringify([silent, calm]))
  const missed = [...await missedAtTheEdge(), ...await missedAtTheEdge(LAYERS)]
  const slides = [await knobPlaces(), await knobPlaces(LAYERS), await knobPlaces(undefined, { reducedMotion: 'reduce' })]
  check('the knob of a Switch slides, and it jumps only with Reduce Motion', slides[0] > 3 && slides[1] > 3 && slides[2] === 2, JSON.stringify(slides))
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
