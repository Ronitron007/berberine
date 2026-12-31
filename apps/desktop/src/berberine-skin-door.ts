import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import skin from '../../../berberine/shell/src/skin/default.json' with { type: 'json' }
import { serveWebDocument } from './web-document.ts'

export const PAGE_SKIN = skin

const SHELL_ASSET = /^\/widget\/assets\/[\w.-]+$/u

export const isSkinFile = (path: string): boolean => path === skin.sheet || path === skin.oldPage.sheet || SHELL_ASSET.test(path)

async function isOldPage(pageDir: string): Promise<boolean> {
  const entries = await readdir(pageDir, { recursive: true, withFileTypes: true })
  const sheets = await Promise.all(entries.filter((entry) => entry.isFile() && entry.name.endsWith('.css')).map((entry) => readFile(join(entry.parentPath, entry.name), 'utf8')))
  return !sheets.some((sheet) => sheet.includes(skin.oldPage.lacks))
}

function dress(html: string, old: boolean): string {
  const marks = [...skin.marks, ...(old ? [skin.oldPage.mark] : [])].map((mark) => ` ${mark}="${skin.name}"`).join('')
  const sheets = [skin.sheet, ...(old ? [skin.oldPage.sheet] : [])].map((sheet) => `<link rel="stylesheet" href="${sheet}">`).join('')
  return html.replace(/<html(?=[\s>])/iu, (tag) => `${tag}${marks}`).replace(/<head(?:\s[^>]*)?>/iu, (tag) => `${tag}${sheets}`)
}

export async function dressed(response: Response, pageDir?: string): Promise<Response> {
  if (response.body === null || response.headers.get('content-type')?.startsWith('text/html') !== true) return response
  const old = pageDir !== undefined && await isOldPage(pageDir)
  return new Response(dress(await response.text(), old), { status: response.status, headers: response.headers })
}

export async function serveDressed(request: Request, root: string): Promise<Response> {
  return dressed(await serveWebDocument(request, root))
}
