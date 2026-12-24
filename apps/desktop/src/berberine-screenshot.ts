import { nativeImage, type Debugger, type NativeImage } from 'electron'
import type { ScreenshotAnswer } from './berberine-screenshot-protocol.ts'

export { parseScreenshotRequest, SCREENSHOT_MESSAGE, type ScreenshotAnswer, type ScreenshotRefusal, type ScreenshotRequest } from './berberine-screenshot-protocol.ts'

const CAPTURE_LIMIT_MS = 5_000

export interface CaptureTarget {
  readonly page: {
    readonly debugger: Pick<Debugger, 'attach' | 'detach' | 'isAttached' | 'sendCommand'>
    capturePage(): Promise<NativeImage>
    isDestroyed(): boolean
    isLoading(): boolean
    isCrashed(): boolean
  }
  readonly loaded: boolean
  readonly minimised: boolean
}

export const SCREENSHOT_MAX_SIDE = 1600

export function captureScale(image: Pick<NativeImage, 'getScaleFactors'>): number {
  return Math.max(1, ...image.getScaleFactors())
}

export function pngSize(png: Buffer): { readonly width: number; readonly height: number } | undefined {
  if (png.length < 24 || png.readUInt32BE(0) !== 0x89504e47 || png.toString('latin1', 12, 16) !== 'IHDR') return undefined
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

function loading(slug: string, target: CaptureTarget): ScreenshotAnswer | undefined {
  if (target.page.isCrashed()) return { ok: false, code: 'window-loading', message: `the renderer of the page of ${slug} ended, so the page has no image until it loads again` }
  if (!target.loaded || target.page.isLoading()) return { ok: false, code: 'window-loading', message: `the window of ${slug} is loading its page` }
  return undefined
}

const captures = new WeakMap<CaptureTarget['page']['debugger'], number>()

async function captureWithTools(page: CaptureTarget['page']): Promise<NativeImage> {
  const tools = page.debugger
  if (!tools.isAttached()) tools.attach('1.3')
  captures.set(tools, (captures.get(tools) ?? 0) + 1)
  try {
    const { data } = await tools.sendCommand('Page.captureScreenshot', { format: 'png' }) as { data: string }
    return nativeImage.createFromBuffer(Buffer.from(data, 'base64'))
  } finally {
    const left = (captures.get(tools) ?? 1) - 1
    captures.set(tools, left)
    if (left === 0 && tools.isAttached()) tools.detach()
  }
}

export async function captureWidget(slug: string, target: CaptureTarget | undefined): Promise<ScreenshotAnswer> {
  if (target === undefined || target.page.isDestroyed()) return { ok: false, code: 'no-window', message: `Electron main has no window for ${slug}` }
  const before = loading(slug, target)
  if (before !== undefined) return before
  const rejected = (error: unknown): string => `the capture of the page of ${slug} failed: ${error instanceof Error ? error.message : String(error)}`
  let first: string | undefined
  let ended = false
  const failed = (message: string): ScreenshotAnswer => (target.page.isDestroyed() ? undefined : loading(slug, target)) ?? { ok: false, code: 'capture-failed', message: first ?? message }
  const capture = async (): Promise<NativeImage> => {
    if (target.minimised) return captureWithTools(target.page)
    try {
      return await target.page.capturePage()
    } catch (error) {
      first = rejected(error)
      if (ended || target.page.isDestroyed() || loading(slug, target) !== undefined) throw error
      return captureWithTools(target.page)
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<'late'>((done) => { timer = setTimeout(() => { ended = true; done('late') }, CAPTURE_LIMIT_MS) })
  try {
    const image = await Promise.race([capture(), late])
    if (image === 'late') return failed(`the capture of the page of ${slug} did not end in ${String(CAPTURE_LIMIT_MS)} ms`)
    if (image.isEmpty()) return failed(`the capture of the page of ${slug} is empty`)
    const scale = captureScale(image)
    const points = image.getSize()
    const pixels = { width: Math.round(points.width * scale), height: Math.round(points.height * scale) }
    const fit = SCREENSHOT_MAX_SIDE / Math.max(pixels.width, pixels.height)
    const sized = fit >= 1 ? image : image.resize({ width: Math.max(1, Math.round(points.width * fit)), height: Math.max(1, Math.round(points.height * fit)), quality: 'good' })
    const png = sized.toPNG({ scaleFactor: scale })
    const size = pngSize(png)
    if (size === undefined) return failed(`the capture of the page of ${slug} did not give a PNG`)
    return { ok: true, png: png.toString('base64'), width: size.width, height: size.height, ...(fit >= 1 ? {} : { scaledFrom: pixels }) }
  } catch (error) {
    return failed(rejected(error))
  } finally {
    clearTimeout(timer)
  }
}
