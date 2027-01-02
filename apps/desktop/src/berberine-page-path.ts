import { readFile, realpath } from 'node:fs/promises'
import { basename, dirname, extname, relative, resolve, sep } from 'node:path'
import { dressed } from './berberine-skin-door.ts'

const BUILD_TMP = /^page-[0-9a-f]{16}\.tmp$/u

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png',
}

export type PageFile = { readonly file: string } | { readonly status: 403 | 404 }

export async function pageFile(pageDir: string, path: string, allowTmp: boolean): Promise<PageFile> {
  const root = resolve(pageDir)
  const target = resolve(root, path === '' ? 'index.html' : path)
  if (!target.startsWith(root + sep)) return { status: 403 }
  let real: string
  let slugDir: string
  try {
    real = await realpath(target)
    slugDir = await realpath(dirname(root))
  } catch {
    return { status: 404 }
  }
  if (!real.startsWith(slugDir + sep)) return { status: 403 }
  const build = relative(slugDir, real).split(sep)[0] ?? ''
  if (!allowTmp && BUILD_TMP.test(build)) return { status: 403 }
  return { file: real }
}

export function isCheckBuild(pageDir: string, slug: string): boolean {
  return BUILD_TMP.test(basename(pageDir)) && basename(dirname(pageDir)) === slug
}

export async function servePageFile(request: Request, pageDir: string, path: string, allowTmp: boolean): Promise<Response> {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
  const found = await pageFile(pageDir, path, allowTmp)
  if ('status' in found) return new Response(null, { status: found.status })
  let body: Buffer
  try { body = await readFile(found.file) } catch { return new Response(null, { status: 404 }) }
  return dressed(new Response(request.method === 'HEAD' ? null : new Uint8Array(body), {
    headers: { 'content-type': MIME[extname(found.file)] ?? 'application/octet-stream', 'cache-control': 'no-store' },
  }), pageDir)
}
