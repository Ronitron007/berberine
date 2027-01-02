import { isAbsolute } from 'node:path'
import type { BrowserWindow } from 'electron'
import { isCheckBuild, servePageFile } from './berberine-page-path.ts'
import { isSharedFile } from './berberine-skin-door.ts'

export const RENDER_CHECK_HOST = 'widget-check'

const WIDTH = 320
const HEIGHT = 300
const READY_LIMIT_MS = 10_000
const CHECK_LIMIT_MS = 15_000
const SETTLE_MS = 400
const POLL_MS = 100
const MAX_LINES = 5

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/u

export type RenderAnswer = { readonly ok: true; readonly result: unknown } | { readonly ok: false; readonly message: string }

export interface RenderCheckJob {
  readonly slug: string
  readonly pageDir: string
  readonly program: string
  readonly catalog: string
  readonly answers: Readonly<Record<string, RenderAnswer>>
  readonly coreCss: string
}

export interface RenderCheckResult {
  readonly ok: boolean
  readonly diagnostics: readonly string[]
  readonly warnings: readonly string[]
}

export function parseRenderCheckJob(value: unknown): RenderCheckJob | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const job = value as Record<string, unknown>
  const { slug, pageDir, program, catalog, answers, coreCss } = job
  if (typeof slug !== 'string' || !SLUG.test(slug) || typeof pageDir !== 'string' || !isAbsolute(pageDir)
    || !isCheckBuild(pageDir, slug) || typeof program !== 'string' || typeof catalog !== 'string' || catalog === ''
    || typeof coreCss !== 'string' || typeof answers !== 'object' || answers === null) return undefined
  const parsed: Record<string, RenderAnswer> = {}
  for (const [name, answer] of Object.entries(answers)) {
    if (typeof answer !== 'object' || answer === null) return undefined
    const item = answer as Record<string, unknown>
    if (item.ok === true) parsed[name] = { ok: true, result: item.result }
    else if (item.ok === false && typeof item.message === 'string') parsed[name] = { ok: false, message: item.message }
    else return undefined
  }
  return { slug, pageDir, program, catalog, answers: parsed, coreCss }
}

interface PageDiagnostics {
  readonly catalog?: unknown
  readonly state?: unknown
  readonly errors?: unknown
}

interface ProbeResult {
  readonly dw: PageDiagnostics | null
  readonly height: number
  readonly scrollWidth: number
  readonly innerWidth: number
  readonly lost: readonly string[]
}

export function probeScript(coreCss: string): string {
  const boxes = [
    { probe: 'brne-surface', props: ['background-color', 'border-top-left-radius', 'padding-top', 'padding-left', 'box-sizing'] },
    { probe: 'brne-state', props: ['display', 'flex-direction', 'row-gap', 'align-items', 'padding-top', 'color'] },
    { probe: 'brne-state strong', props: ['color', 'font-weight'] },
    { probe: 'brne-state--error', props: ['display', 'flex-direction', 'padding-top', 'color'] },
    { probe: 'brne-state--error strong', props: ['color', 'font-weight'] },
    { probe: 'brne-skeleton', props: ['height', 'border-top-left-radius', 'background-color'] },
  ]
  const markup = '<div class="brne-surface" data-probe="brne-surface">'
    + '<div class="brne-state" data-probe="brne-state"><strong data-probe="brne-state strong">x</strong><div class="brne-skeleton" data-probe="brne-skeleton"></div><div class="brne-skeleton"></div></div>'
    + '<div class="brne-state brne-state--error" data-probe="brne-state--error"><strong data-probe="brne-state--error strong">x</strong><span>y</span></div>'
    + '</div>'
  return `(() => {
  const boxes = ${JSON.stringify(boxes)}
  const markup = ${JSON.stringify(markup)}
  const body = document.body
  const height = body === null ? 0 : body.getBoundingClientRect().height
  const scrollWidth = document.documentElement.scrollWidth
  const make = () => { const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:${String(WIDTH)}px;visibility:hidden;pointer-events:none'; (body ?? document.documentElement).append(box); return box }
  const light = make()
  light.innerHTML = markup
  const host = make()
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = ${JSON.stringify(coreCss)}
  shadow.append(style)
  shadow.append(document.createRange().createContextualFragment(markup))
  const lost = []
  for (const { probe, props } of boxes) {
    const have = getComputedStyle(light.querySelector('[data-probe="' + probe + '"]'))
    const want = getComputedStyle(shadow.querySelector('[data-probe="' + probe + '"]'))
    for (const prop of props) {
      const a = have.getPropertyValue(prop)
      const b = want.getPropertyValue(prop)
      if (a !== b) lost.push('.' + probe + ' ' + prop + ' is ' + a + ', the brne-core value is ' + b)
    }
  }
  light.remove()
  host.remove()
  return JSON.stringify({ dw: window.__dw ?? null, height, scrollWidth, innerWidth: window.innerWidth, lost })
})()`
}

const delay = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms) })
const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export class DesktopRenderCheck {
  private job: RenderCheckJob | undefined
  private queue: Promise<unknown> = Promise.resolve()
  private stopped = false
  private window: BrowserWindow | undefined

  run(job: RenderCheckJob): Promise<RenderCheckResult> {
    const next = this.queue.then(() => this.check(job)).catch((error: unknown): RenderCheckResult => ({
      ok: false, diagnostics: [`load-failed: ${error instanceof Error ? error.message : String(error)}`], warnings: [],
    }))
    this.queue = next
    return next
  }

  stop(): void {
    this.stopped = true
    if (this.window !== undefined && !this.window.isDestroyed()) this.window.destroy()
  }

  async handle(request: Request, shell: (request: Request) => Promise<Response>): Promise<Response> {
    const job = this.job
    if (job === undefined) return new Response(null, { status: 404 })
    const url = new URL(request.url)
    const api = `/api/widgets/${job.slug}/`
    if (url.pathname.startsWith(api)) return this.api(job, url.pathname.slice(api.length), request)
    const base = `/widget/${job.slug}/`
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 404 })
    if (!url.pathname.startsWith(base)) return isSharedFile(url.pathname) ? shell(request) : new Response(null, { status: 404 })
    let path: string
    try { path = decodeURIComponent(url.pathname.slice(base.length)) } catch { return new Response(null, { status: 400 }) }
    return servePageFile(request, job.pageDir, path, true)
  }

  private async api(job: RenderCheckJob, route: string, request: Request): Promise<Response> {
    if (route === 'program' && request.method === 'GET') return json(200, { rev: 0, text: job.program, catalog: job.catalog })
    if (route === 'stream' && request.method === 'GET') {
      const hello = new TextEncoder().encode(`data: ${JSON.stringify({ type: 'hello', rev: 0, programRev: 0 })}\n\n`)
      const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(hello) } })
      return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } })
    }
    if (route === 'call' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { action?: unknown } | null
      const name = typeof body?.action === 'string' ? body.action : ''
      const answer = Object.hasOwn(job.answers, name) ? job.answers[name] : undefined
      if (answer === undefined) return json(404, { ok: false, error: { code: 'unknown-action', message: `the render check has no test-run answer for ${name}` } })
      if (!answer.ok) return json(500, { ok: false, error: { code: 'handler-error', message: answer.message } })
      return json(200, { ok: true, result: answer.result })
    }
    return new Response(null, { status: 404 })
  }

  private async check(job: RenderCheckJob): Promise<RenderCheckResult> {
    if (this.stopped) return { ok: false, diagnostics: ['load-failed: the app is quitting'], warnings: [] }
    this.job = job
    const { BrowserWindow } = await import('electron')
    const window = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      useContentSize: true,
      frame: false,
      show: false,
      title: `berberine render check ${job.slug}`,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false },
    })
    this.window = window
    const errors: string[] = []
    let gone: string | undefined
    window.webContents.on('console-message', (event) => {
      if (event.level === 'error') errors.push(event.message.split('\n')[0] ?? event.message)
    })
    window.webContents.on('render-process-gone', (_event, details) => { gone = details.reason })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event) => { event.preventDefault() })
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<'late'>((done) => { timer = setTimeout(() => { done('late') }, CHECK_LIMIT_MS) })
    const work = (async (): Promise<RenderCheckResult> => {
      await window.loadURL(`dsh-app://${RENDER_CHECK_HOST}/widget/${job.slug}/?slug=${encodeURIComponent(job.slug)}`)
      return this.judge(window, job, errors, () => gone, Date.now() + READY_LIMIT_MS)
    })()
    try {
      const outcome = await Promise.race([work, late])
      if (outcome !== 'late') return outcome
      work.catch(() => undefined)
      const detail = [...new Set(errors)].slice(0, MAX_LINES).join(' | ')
      return { ok: false, diagnostics: [`not-ready: the page did not load and reach ready in ${String(CHECK_LIMIT_MS)} ms. A loop or a long synchronous job holds the page${detail === '' ? '' : `: ${detail}`}`], warnings: [] }
    } finally {
      clearTimeout(timer)
      this.job = undefined
      this.window = undefined
      if (!window.isDestroyed()) {
        window.webContents.forcefullyCrashRenderer()
        window.destroy()
      }
    }
  }

  private async judge(
    window: BrowserWindow, job: RenderCheckJob, errors: string[], gone: () => string | undefined, until: number,
  ): Promise<RenderCheckResult> {
    const uncaught = (): string[] => errors.filter(line => line.startsWith('Uncaught'))
    let state: unknown
    while (Date.now() < until && gone() === undefined && uncaught().length === 0) {
      const text: unknown = await window.webContents.executeJavaScript('JSON.stringify(window.__dw ?? null)')
      state = typeof text === 'string' ? (JSON.parse(text) as PageDiagnostics | null)?.state : undefined
      if (state === 'ready' || state === 'error') break
      await delay(POLL_MS)
    }
    const lost = gone()
    if (lost !== undefined) return { ok: false, diagnostics: [`render-error: the page renderer ended: ${lost}`], warnings: [] }
    if (state === 'ready') await delay(SETTLE_MS)
    const probeText: unknown = await window.webContents.executeJavaScript(probeScript(job.coreCss))
    const probe = JSON.parse(typeof probeText === 'string' ? probeText : 'null') as ProbeResult | null
    if (probe === null) return { ok: false, diagnostics: ['load-failed: the probe of the page gave no result'], warnings: [] }
    const pageErrors = Array.isArray(probe.dw?.errors) ? probe.dw.errors.filter((item): item is string => typeof item === 'string') : []
    const thrown = uncaught()
    const diagnostics: string[] = []
    const detail = [...new Set(errors)].slice(0, MAX_LINES).join(' | ')
    const pageCatalog = probe.dw?.catalog
    if (typeof pageCatalog === 'string' && pageCatalog !== job.catalog) {
      diagnostics.push(`wrong-catalog: the page has the catalog ${JSON.stringify(pageCatalog)} (CATALOG_ID of page/child.tsx), and the widget has the catalog ${JSON.stringify(job.catalog)}, so the page refused the program`)
    } else if (pageErrors.includes('runtime: render-error') || thrown.length > 0) {
      diagnostics.push(`render-error: a component threw while the page rendered the program of the test run${detail === '' ? '' : `: ${detail}`}`)
    } else if (state !== 'ready') {
      diagnostics.push(`not-ready: the page did not reach ready in ${String(READY_LIMIT_MS)} ms (state ${JSON.stringify(state ?? null)})${detail === '' ? '' : `: ${detail}`}`)
    }
    for (const line of probe.lost.slice(0, MAX_LINES)) diagnostics.push(`lost-core-styles: ${line}`)
    const warnings: string[] = []
    const other = pageErrors.filter(item => item !== 'runtime: render-error')
    if (other.length > 0) warnings.push(`the page reported program errors: ${other.slice(0, MAX_LINES).join(', ')}`)
    if (probe.height === 0) warnings.push('the body of the page has no height in the render check')
    if (probe.scrollWidth > probe.innerWidth) warnings.push(`the content of the page is ${String(probe.scrollWidth)} px wide, wider than the window (${String(probe.innerWidth)} px)`)
    return { ok: diagnostics.length === 0, diagnostics, warnings }
  }
}
