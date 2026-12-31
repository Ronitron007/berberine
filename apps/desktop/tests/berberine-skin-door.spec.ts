import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { servePageFile } from '../src/berberine-page-path.ts'
import { PAGE_SKIN as skin, serveDressed } from '../src/berberine-skin-door.ts'

const base = mkdtempSync(join(tmpdir(), 'brne-skin-door-'))
afterAll(() => { rmSync(base, { recursive: true, force: true }) })

const PAGE = '<!doctype html><html lang="en"><head><link rel="stylesheet" href="assets/index.css"></head><body><header>Hi</header></body></html>'
const link = (sheet: string) => `<link rel="stylesheet" href="${sheet}">`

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
    expect(html).toContain(`<html${skin.marks.map((mark) => ` ${mark}="${skin.name}"`).join('')} lang="en"><head>${link(skin.sheet)}<link rel="stylesheet" href="assets/index.css">`)
    expect(html).toContain('<header>Hi</header>')
    expect(html).not.toContain(skin.oldPage.mark)
  })

  it('gives a page from before the skins its own sheet too', async () => {
    const html = await (await get(BEFORE, 'index.html')).text()
    expect(html).toContain(` ${skin.oldPage.mark}="${skin.name}"`)
    expect(html).toContain(`<head>${link(skin.sheet)}${link(skin.oldPage.sheet)}`)
  })

  it('leaves the files of the page on the disk, its other files, and an answer with no body', async () => {
    expect(readFileSync(join(BEFORE, 'index.html'), 'utf8')).toBe(PAGE)
    expect(await (await get(BEFORE, 'assets/index.css')).text()).toBe('.shadow-raised{box-shadow:none}')
    expect(await (await get(BEFORE, 'index.html', 'HEAD')).text()).toBe('')
    expect((await get(BEFORE, 'none.html')).status).toBe(404)
  })

  it('dresses a page whose tags have capitals or no attribute', async () => {
    const html = await (await get(page('capitals', 'brne-skin', '<HTML><HEAD></HEAD></HTML>'), 'index.html')).text()
    expect(html.startsWith('<HTML data-skin-')).toBe(true)
    expect(html).toContain(`<HEAD>${link(skin.sheet)}</HEAD>`)
  })

  it('dresses the shared shell and the message window, and serves a sheet as it is', async () => {
    const html = await (await serveDressed(new Request('dsh-app://shell/index.html'), NOW)).text()
    expect(html).toContain(link(skin.sheet))
    const sheet = await serveDressed(new Request('dsh-app://shell/assets/index.css'), NOW)
    expect(await sheet.text()).toBe('@layer brne-core, theme, brne-skin, utilities;')
  })
})
