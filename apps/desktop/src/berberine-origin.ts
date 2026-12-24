import { isAbsolute } from 'node:path'

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/u
const WIDGET_HOST = /^w-([a-z0-9][a-z0-9-]{0,62})\.widget$/u
const STAMP_MAX = 256

const SCHEME = 'dsh-app'

export function isWidgetSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG.test(value)
}

export function widgetHost(slug: string): string {
  return `w-${slug}.widget`
}

export function slugOfHost(host: string): string | undefined {
  return WIDGET_HOST.exec(host)?.[1]
}

export type WidgetPageMode = 'page' | 'shell' | 'failed'

export function widgetUrl(slug: string, mode: WidgetPageMode): string {
  const origin = `${SCHEME}://${widgetHost(slug)}`
  const query = `?slug=${encodeURIComponent(slug)}`
  if (mode === 'page') return `${origin}/widget/${slug}/${query}`
  return `${origin}/widget/${query}${mode === 'failed' ? '&page=failed' : ''}`
}

export type WidgetRoute =
  | { readonly kind: 'page'; readonly path: string; readonly orShell: boolean }
  | { readonly kind: 'shell'; readonly index: boolean }
  | { readonly kind: 'api' }
  | { readonly kind: 'status'; readonly status: 400 | 403 | 404 }

export function widgetRoute(slug: string, pathname: string, hasPage: boolean): WidgetRoute {
  const api = '/api/widgets/'
  if (pathname.startsWith(api)) {
    if (/%2f|%5c/iu.test(pathname)) return { kind: 'status', status: 400 }
    if (pathname.startsWith(`${api}${slug}/`)) return { kind: 'api' }
    const other = pathname.slice(api.length)
    return other.includes('/') ? { kind: 'status', status: 403 } : { kind: 'status', status: 404 }
  }
  if (pathname === '/widget' || pathname === '/widget/') return { kind: 'shell', index: true }
  const base = `/widget/${slug}/`
  if (hasPage && pathname.startsWith(base)) {
    let path: string
    try { path = decodeURIComponent(pathname.slice(base.length)) } catch { return { kind: 'status', status: 400 } }
    return { kind: 'page', path, orShell: slug === 'assets' && path !== '' }
  }
  if (pathname.startsWith('/widget/')) return { kind: 'shell', index: false }
  return { kind: 'status', status: 404 }
}

export interface WidgetPages {
  readonly root: string
  readonly pages: ReadonlyMap<string, string>
}

export function parseWidgetPages(value: unknown): WidgetPages | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { root, pages } = value as Record<string, unknown>
  if (typeof root !== 'string' || !isAbsolute(root) || typeof pages !== 'object' || pages === null || Array.isArray(pages)) return undefined
  const parsed = new Map<string, string>()
  for (const [slug, stamp] of Object.entries(pages)) {
    if (!isWidgetSlug(slug) || typeof stamp !== 'string' || stamp === '' || stamp.length > STAMP_MAX) return undefined
    parsed.set(slug, stamp)
  }
  return { root, pages: parsed }
}

export const WIDGET_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'"

export async function withWidgetCsp(response: Response | Promise<Response>): Promise<Response> {
  const answer = await response
  if (answer.type === 'error') return answer
  const headers = new Headers(answer.headers)
  headers.set('content-security-policy', WIDGET_CSP)
  return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers })
}
