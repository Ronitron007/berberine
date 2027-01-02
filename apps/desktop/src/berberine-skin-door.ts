import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import skin from '../../../berberine/shell/src/skin/default.json' with { type: 'json' }
import { serveWebDocument } from './web-document.ts'

export const PAGE_SKIN = skin

export const SCROLL_THUMB = { sheet: '/widget/scroll-thumb.css', script: '/widget/scroll-thumb.js' }

const SHARED: readonly string[] = [skin.sheet, skin.oldPage.sheet, SCROLL_THUMB.sheet, SCROLL_THUMB.script]
const SHELL_ASSET = /^\/widget\/assets\/[\w.-]+$/u

export const isSharedFile = (path: string): boolean => SHARED.includes(path) || SHELL_ASSET.test(path)

async function isOldPage(pageDir: string): Promise<boolean> {
  const entries = await readdir(pageDir, { recursive: true, withFileTypes: true })
  const sheets = await Promise.all(entries.filter((entry) => entry.isFile() && entry.name.endsWith('.css')).map((entry) => readFile(join(entry.parentPath, entry.name), 'utf8')))
  return !sheets.some((sheet) => sheet.includes(skin.oldPage.lacks))
}

function dress(html: string, old: boolean): string {
  const marks = [...skin.marks, ...(old ? [skin.oldPage.mark] : [])].map((mark) => ` ${mark}="${skin.name}"`).join('')
  const sheets = [SCROLL_THUMB.sheet, skin.sheet, ...(old ? [skin.oldPage.sheet] : [])].map((sheet) => `<link rel="stylesheet" href="${sheet}">`).join('')
  const script = `<script type="module" src="${SCROLL_THUMB.script}"></script>`
  return html.replace(/<html(?=[\s>])/iu, (tag) => `${tag}${marks}`).replace(/<head(?:\s[^>]*)?>/iu, (tag) => `${tag}${sheets}${script}`)
}

export async function dressed(response: Response, pageDir?: string): Promise<Response> {
  if (response.body === null || response.headers.get('content-type')?.startsWith('text/html') !== true) return response
  const old = pageDir !== undefined && await isOldPage(pageDir)
  return new Response(dress(await response.text(), old), { status: response.status, headers: response.headers })
}

export async function serveDressed(request: Request, root: string): Promise<Response> {
  return dressed(await serveWebDocument(request, root))
}
