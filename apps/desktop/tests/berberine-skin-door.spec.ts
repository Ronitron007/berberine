import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { servePageFile } from '../src/berberine-page-path.ts'
import { isSharedFile, PAGE_SKIN as skin, SCROLL_THUMB, serveDressed } from '../src/berberine-skin-door.ts'

const base = mkdtempSync(join(tmpdir(), 'brne-skin-door-'))
afterAll(() => { rmSync(base, { recursive: true, force: true }) })

const PAGE = '<!doctype html><html lang="en"><head><link rel="stylesheet" href="assets/index.css"></head><body><header>Hi</header></body></html>'
const link = (sheet: string) => `<link rel="stylesheet" href="${sheet}">`
const scroll = `<script type="module" src="${SCROLL_THUMB.script}"></script>`

function page(slug: string, sheet: string, html = PAGE): string {
  const folder = join(base, slug, 'page-0123456789abcdef')
  mkdirSync(join(folder, 'assets'), { recursive: true })
  writeFileSync(join(folder, 'index.html'), html)
  writeFileSync(join(folder, 'assets', 'index.css'), sheet)
  return folder
}

const NOW = page('now', '@layer brne-core, theme, brne-skin, utilities;')
const BEFORE = page('before', '.shadow-raised{box-shadow:none}')
const get = async (folder: string, path: string, method = 'GET') => servePageFile(new Request('http://page/', { method }), folder, path, false)

describe('skins.default: each page wears the default skin', () => {
  it('marks a page and puts the sheet of the skin before each sheet of the page', async () => {
    const html = await (await get(NOW, 'index.html')).text()
    for (const mark of skin.marks) expect(html).toContain(` ${mark}="${skin.name}"`)
    expect(html).toContain(`<html${skin.marks.map((mark) => ` ${mark}="${skin.name}"`).join('')} lang="en"><head>${link(SCROLL_THUMB.sheet)}${link(skin.sheet)}${scroll}<link rel="stylesheet" href="assets/index.css">`)
    expect(html).toContain('<header>Hi</header>')
    expect(html).not.toContain(skin.oldPage.mark)
  })

  it('gives a page from before the skins its own sheet too', async () => {
    const html = await (await get(BEFORE, 'index.html')).text()
    expect(html).toContain(` ${skin.oldPage.mark}="${skin.name}"`)
    expect(html).toContain(`<head>${link(SCROLL_THUMB.sheet)}${link(skin.sheet)}${link(skin.oldPage.sheet)}${scroll}`)
  })

  it('leaves the files of the page on the disk, its other files, and an answer with no body', async () => {
    expect(readFileSync(join(BEFORE, 'index.html'), 'utf8')).toBe(PAGE)
    expect(await (await get(BEFORE, 'assets/index.css')).text()).toBe('.shadow-raised{box-shadow:none}')
    expect(await (await get(BEFORE, 'index.html', 'HEAD')).text()).toBe('')
    expect((await get(BEFORE, 'none.html')).status).toBe(404)
  })

  it('reads only the real style sheets of a page to tell its age', async () => {
    const folder = page('links', '.shadow-raised{box-shadow:none}')
    mkdirSync(join(folder, 'folder.css'))
    symlinkSync(join(NOW, 'assets', 'index.css'), join(folder, 'linked.css'))
    symlinkSync(join(folder, 'gone'), join(folder, 'broken.css'))
    expect(await (await get(folder, 'index.html')).text()).toContain(skin.oldPage.mark)
  })

  it('opens only the shared files and the assets of the shell to the check window and the message window', () => {
    for (const path of [skin.sheet, skin.oldPage.sheet, SCROLL_THUMB.sheet, SCROLL_THUMB.script, '/widget/assets/BricolageGrotesque.ttf']) expect(isSharedFile(path)).toBe(true)
    for (const path of ['/widget/', '/widget/index.html', '/widget/main.html', '/widget/skin.css/', '/widget/assets/..%2fmain.html', '/widget/assets/%2e%2e%2fmain.html', '/api/widgets/main/call']) expect(isSharedFile(path)).toBe(false)
  })

  it('dresses a page whose tags have capitals or no attribute', async () => {
    const html = await (await get(page('capitals', 'brne-skin', '<HTML><HEAD></HEAD></HTML>'), 'index.html')).text()
    expect(html.startsWith('<HTML data-skin-')).toBe(true)
    expect(html).toContain(`<HEAD>${link(SCROLL_THUMB.sheet)}${link(skin.sheet)}${scroll}</HEAD>`)
  })

  it('dresses the shared shell and the message window, and serves a sheet as it is', async () => {
    const html = await (await serveDressed(new Request('dsh-app://shell/index.html'), NOW)).text()
    expect(html).toContain(link(skin.sheet))
    const sheet = await serveDressed(new Request('dsh-app://shell/assets/index.css'), NOW)
    expect(await sheet.text()).toBe('@layer brne-core, theme, brne-skin, utilities;')
  })
})
