#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WIDGET_CSP } from '../apps/desktop/src/berberine-origin.ts'
import { servePageFile } from '../apps/desktop/src/berberine-page-path.ts'
import { probeScript } from '../apps/desktop/src/berberine-render-check.ts'
import { serveDressed } from '../apps/desktop/src/berberine-skin-door.ts'
import { checkList } from './fixtures/check-list.mjs'
import { appKit, gatePage } from './fixtures/page-gates.mjs'
import { coreStyles, LIBRARY, PAGE_CATALOG } from './fixtures/page-widget.mjs'
import { isGoodScroll, scrollPlaces } from './fixtures/scroll-page.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BEFORE_SKINS = '4280e8dbf'
const [NOW, BEFORE] = ['skin-default-now', 'skin-default-before']
const SHELL_DIST = join(ROOT, 'berberine/shell/dist')
const { chromium } = createRequire(join(ROOT, 'berberine/storybook/package.json'))('playwright-core')
const skin = JSON.parse(readFileSync(join(ROOT, 'berberine/shell/src/skin/default.json'), 'utf8'))
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-skin-default-')))
const { check, finish } = checkList('skin-default')

const PLAIN_NOTE = `<p className="text-xs" data-brne="note">{props.text}</p>`
const PARTS = `import { useState } from 'react'
import { Alert, AlertTitle } from '@berberine/shell/ui/alert.tsx'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Card, CardContent, CardTitle } from '@berberine/shell/ui/card.tsx'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'
import { Input } from '@berberine/shell/ui/input.tsx'
import { Popover } from '@berberine/shell/ui/popover.tsx'
import { Progress } from '@berberine/shell/ui/progress.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { Slider } from '@berberine/shell/ui/slider.tsx'
import { StatusLine } from '@berberine/shell/ui/status-line.tsx'
import { Switch } from '@berberine/shell/ui/switch.tsx'
import { Tabs, TabsList, TabsTrigger } from '@berberine/shell/ui/tabs.tsx'
import { Textarea } from '@berberine/shell/ui/textarea.tsx'

export function Parts() {
  const [text, setText] = useState('')
  return (
    <div className="flex flex-col gap-2 p-4">
      <Button id="press" onClick={() => { setText('Saved') }}>Save</Button>
      <Button id="later" variant="outline">Later</Button>
      <Button id="danger" variant="destructive">Delete</Button>
      <Button id="ghost" variant="ghost">More</Button>
      <Button id="link" variant="outline" asChild><a href="#link">Open</a></Button>
      <button id="own" role="tab" type="button" className="text-sm">Own</button>
      <Popover label="Details" trigger="Details"><p>Inside</p></Popover>
      <Badge id="badge" variant="outline">Draft</Badge>
      <Badge id="filled">New</Badge>
      <Alert id="alert" variant="destructive"><AlertTitle>Not saved</AlertTitle></Alert>
      <Card id="card"><CardContent><CardTitle id="title">Notes</CardTitle></CardContent></Card>
      <Checkbox id="mark" aria-label="Done" />
      <Checkbox id="ticked" aria-label="Sent" defaultChecked />
      <Switch id="switch" aria-label="Lights" />
      <Switch id="lit" aria-label="Fan" defaultChecked />
      <Input id="field" aria-label="Name" />
      <Textarea label="Text" value="" onValueChange={() => undefined} />
      <SegmentedControl label="Range" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} value="a" onValueChange={() => undefined} />
      <Tabs defaultValue="c"><TabsList><TabsTrigger value="c">C</TabsTrigger><TabsTrigger value="d">D</TabsTrigger></TabsList></Tabs>
      <Slider label="Volume" min={0} max={10} value={4} onValueCommit={() => undefined} />
      <Progress id="progress" value={40} />
      <div id="line"><StatusLine text={text} /></div>
    </div>
  )
}
`
const PAINT = ['backgroundColor', 'backgroundImage', 'color', 'boxShadow', 'borderTopColor']
const READ = (paint) => {
  for (const change of document.getAnimations()) change.finish()
  const of = (element) => {
    const style = getComputedStyle(element)
    const unseen = { color: element.textContent === '', borderTopColor: style.borderTopWidth === '0px' || style.borderTopColor === 'rgba(0, 0, 0, 0)' || style.borderTopColor === style.backgroundColor }
    return Object.fromEntries(paint.map((key) => [key, unseen[key] === true ? 'unseen' : style[key]]))
  }
  const named = Object.fromEntries([...document.querySelectorAll('[id]')].filter((element) => element.id !== 'root').map((element) => [element.id, of(element)]))
  const under = (text) => {
    const word = [...document.querySelectorAll('[data-brne=segmented-control] *')].findLast((element) => element.textContent === text)
    const { left, top, width, height } = word.getBoundingClientRect()
    const fills = document.elementsFromPoint(left + width / 2, top + height / 2).filter((element) => element.closest('[data-brne=segmented-control]') !== null).map((element) => getComputedStyle(element))
    return { backgroundColor: fills.map((style) => style.backgroundColor).filter((colour) => colour !== 'rgba(0, 0, 0, 0)').join(' on '), backgroundImage: fills.map((style) => style.backgroundImage).filter((image) => image !== 'none').join(' on '), color: getComputedStyle(word).color }
  }
  const items = { chosen: under('A'), other: under('B') }
  return { ...named, ...items, area: of(document.querySelector('textarea')), page: of(document.body) }
}
const GROOVES = { tabs: '[data-slot=tabs-list]', segments: '[data-brne=segmented-control] :is(.brne-track, .brne-well)', slider: '[data-brne=slider] :is(.brne-track, .brne-well)', progress: '#progress', checkbox: '#mark', switch: '#switch' }
const LABELS = { tab: '[data-slot=tabs-list] [aria-selected=false]', segment: '[data-brne=segmented-control-item]:not([data-checked])' }
const SEEN = ({ grooves, labels }) => {
  for (const change of document.getAnimations()) change.finish()
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  const laid = (colours) => {
    for (const colour of ['#fff', ...colours]) { pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1) }
    return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3)
  }
  const fills = (element) => element === null ? [] : [...fills(element.parentElement), getComputedStyle(element).backgroundColor]
  const light = (colour) => colour.map((part) => part / 255).map((part) => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4).reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0)
  const contrast = (element) => {
    const [less, more] = [laid(fills(element)), laid([...fills(element), getComputedStyle(element).color])].map(light).sort((a, b) => a - b)
    return (more + 0.05) / (less + 0.05)
  }
  const only = (selector) => document.querySelector(selector) ?? (() => { throw new Error(`the page has no ${selector}`) })()
  const each = (list, read) => Object.fromEntries(Object.entries(list).map(([name, selector]) => [name, read(only(selector))]))
  return { grooves: each(grooves, (element) => laid(fills(element))), labels: each(labels, contrast) }
}

function oldKit() {
  const folder = join(work, 'before')
  mkdirSync(folder)
  const packed = execFileSync('git', ['archive', BEFORE_SKINS, 'berberine/shell', 'berberine/widget-kit', 'tsconfig.base.json', 'tsconfig.base.client.json'], { cwd: ROOT, maxBuffer: 1 << 28 })
  execFileSync('tar', ['-x', '-C', folder], { input: packed })
  for (const name of ['shell', 'widget-kit']) symlinkSync(join(ROOT, 'berberine', name, 'node_modules'), join(folder, 'berberine', name, 'node_modules'))
  const tokens = join(folder, 'berberine/shell/dist/tokens')
  mkdirSync(tokens, { recursive: true })
  for (const file of ['base.css', 'design-platform.css']) copyFileSync(join(SHELL_DIST, 'tokens', file), join(tokens, file))
  for (const file of ['berberine-tokens.css', 'glass.css']) copyFileSync(join(folder, 'berberine/shell/src', file), join(tokens, file))
  const kit = appKit()
  return { ...kit, core: { ...kit.core, '@berberine/shell': join(folder, 'berberine/shell'), '@berberine/widget-kit': join(folder, 'berberine/widget-kit') } }
}

async function build(slug, kit) {
  const outcome = await gatePage(work, slug, { 'page/parts.tsx': PARTS, 'page/library.tsx': `import { Parts } from './parts.tsx'\n${LIBRARY.replace(PLAIN_NOTE, '<div data-brne="note">{props.text}<Parts /></div>')}` }, kit)
  const refused = JSON.stringify(outcome.gates.filter((gate) => !gate.ok))
  check(`the page ${slug} passes the page gates`, outcome.build !== undefined, refused)
  if (outcome.build === undefined) throw new Error(`no build of ${slug}`)
  return join(work, 'profile', slug, outcome.build.name)
}

function serve(folders) {
  const answers = {
    program: { text: 'root = Stack([CardHeader("Skins", s.note), Note(s.note)])\ns = Query("get", {}, {count: 0, note: "ready"})\n', rev: 1, catalog: PAGE_CATALOG },
    call: { ok: true, result: { count: 0, note: 'ready' } },
  }
  return createServer(async (request, response) => {
    const url = new URL(request.url, 'http://page')
    const api = /^\/api\/widgets\/[^/]+\/(\w+)$/.exec(url.pathname)?.[1]
    if (api === 'stream') { response.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: {"type":"hello","rev":1,"programRev":1}\n\n'); return }
    if (api !== undefined) { response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answers[api])); return }
    const [, , slug, ...path] = url.pathname.split('/')
    const answer = folders[slug] === undefined ? await serveDressed(new Request(url), SHELL_DIST) : await servePageFile(new Request(url), folders[slug], path.join('/'), true)
    response.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? 'text/plain', 'content-security-policy': WIDGET_CSP }).end(Buffer.from(await answer.arrayBuffer()))
  })
}

let browser
let server
try {
  check('the shell build has both sheets of the skin (run build:artifacts)', [skin.sheet, skin.oldPage.sheet].every((sheet) => existsSync(join(SHELL_DIST, sheet))))
  const [now, before] = await Promise.all([build(NOW), build(BEFORE, oldKit())])
  server = serve({ [NOW]: now, [BEFORE]: before })
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const base = `http://127.0.0.1:${String(server.address().port)}/widget`
  browser = await chromium.launch({ channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'] })
  const errors = []
  const open = async (slug, colorScheme) => {
    const page = await browser.newPage({ viewport: { width: 400, height: 1000 }, colorScheme })
    page.on('console', (message) => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()) })
    page.on('pageerror', (error) => { errors.push(String(error)) })
    await page.goto(`${base}/${slug}/?slug=${slug}`)
    await page.locator('#press').waitFor({ timeout: 10_000 }).catch(() => { throw new Error(`the page ${slug} shows no part: ${errors.join('\n').slice(0, 2000)}`) })
    return page
  }
  await Promise.all(['light', 'dark'].map(async (mode) => {
    const [newer, older] = await Promise.all([NOW, BEFORE].map((slug) => open(slug, mode)))
    const [want, got] = await Promise.all([newer, older].map((page) => page.evaluate(READ, PAINT)))
    const differences = (got) => Object.keys(want).flatMap((id) => PAINT.filter((key) => want[id][key] !== got[id]?.[key]).map((key) => `${id}.${key} ${got[id]?.[key]} for ${want[id][key]}`))
    for (const page of [newer, older]) {
      const { lost } = JSON.parse(await page.evaluate(probeScript(coreStyles())))
      check(`${mode}: the install check of the app finds each fixed style on a page of ${page === newer ? 'today' : 'before the skins'}`, lost.length === 0, lost.join('\n'))
    }
    const other = differences(got)
    check(`${mode}: each part of a page from before the skins has the paint of a page of today`, other.length === 0, other.join('\n'))
    const bare = await older.evaluate((mark) => { const was = document.documentElement.getAttribute(mark); document.documentElement.removeAttribute(mark); return was }, skin.oldPage.mark)
    const without = differences(await older.evaluate(READ, PAINT))
    await older.evaluate(([mark, was]) => { document.documentElement.setAttribute(mark, was) }, [skin.oldPage.mark, bare])
    check(`${mode}: without its own sheet that page has another paint`, without.length > 10, without.join('\n'))
    const own = await Promise.all([newer, older].map((page) => page.locator('#own').evaluate((element) => getComputedStyle(element).fontSize)))
    check(`${mode}: a tab that an agent drew itself keeps its text size on a page from before the skins`, own[0] === own[1], own.join(' and '))
    const popup = await Promise.all([newer, older].map(async (page) => {
      const seen = []
      await page.getByRole('button', { name: 'Details' }).click()
      const content = page.locator('[data-brne=popover-content]')
      await content.waitFor()
      const media = await page.context().newCDPSession(page)
      const parts = []
      for (const value of ['no-preference', 'reduce']) {
        await media.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }, { name: 'prefers-reduced-transparency', value }] })
        seen.push(await content.evaluate((element) => { const { backgroundColor, backdropFilter } = getComputedStyle(element); return `${backgroundColor} ${backdropFilter}` }))
        parts.push(await page.evaluate(SEEN, { grooves: GROOVES, labels: LABELS }))
      }
      const name = page === newer ? 'today' : 'before the skins'
      const moved = Object.keys(GROOVES).filter((groove) => parts[0].grooves[groove].some((part, at) => Math.abs(part - parts[1].grooves[groove][at]) > 2))
      check(`${mode}: with Reduce Transparency, each groove on a page of ${name} keeps its colour`, moved.length === 0, moved.map((groove) => `${groove} ${parts.map(({ grooves }) => grooves[groove].join(',')).join(' then ')}`).join('\n'))
      const faint = parts.flatMap(({ labels }) => Object.entries(labels)).filter(([, contrast]) => contrast < 4.5)
      check(`${mode}: a label that is not chosen on a page of ${name} has a contrast of 4.5, also with Reduce Transparency`, faint.length === 0, JSON.stringify(parts.map(({ labels }) => labels)))
      await media.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] })
      await page.keyboard.press('Escape')
      await content.waitFor({ state: 'hidden' })
      return seen
    }))
    check(`${mode}: an open Popover of a page from before the skins has the glass of today, and none with Reduce Transparency`, popup[0].join() === popup[1].join() && popup[1][0].includes('blur') && popup[1][1].endsWith(' none'), JSON.stringify(popup))
    await Promise.all([[newer, 'today'], [older, 'before the skins']].map(async ([page, name]) => {
      const height = () => page.locator('#line').evaluate((element) => element.getBoundingClientRect().height)
      const empty = await height()
      await page.locator('#press').click()
      await page.locator('#line', { hasText: 'Saved' }).waitFor()
      const full = await height()
      check(`${mode}: a StatusLine of ${name} does not move the page when its text comes`, empty === full && full > 0, `${String(empty)} then ${String(full)}`)
      for (const [place, seen] of Object.entries(await scrollPlaces(page))) {
        check(`${mode}: the ${place} of ${name} scrolls with no system scroll bar, and the slim mark shows on top and fades`, isGoodScroll(seen), JSON.stringify(seen))
      }
    }))
  }))
  check('no page has an error in its console', errors.length === 0, errors.join('\n'))
} finally {
  await browser?.close()
  server?.closeAllConnections()
  server?.close()
  rmSync(work, { recursive: true, force: true })
}
finish()
