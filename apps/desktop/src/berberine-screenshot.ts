/**
 * berberine widget screenshot (`window_manager.tools` in `docs/specs/window-manager.md`). The MCP tool
 * `widget_screenshot` runs in the Host, and the Host asks Electron main over its IPC channel with the message
 * `berberine-screenshot`, as it asks for the render check. Electron main captures the page of the widget window with
 * `webContents.capturePage()` of the page webContents only. The bar is a separate view over the page
 * (`berberine-window-bar.ts`), so the image holds the page only: not the bar, and not the screen around the window.
 * The image has the device pixels of the display: a page of 320 by 300 points is 640 by 600 pixels on a display of
 * scale 2.
 * @module berberine-screenshot
 */
import type { NativeImage } from 'electron'
import { isWidgetSlug } from './berberine-origin.ts'

/** The IPC message of the screenshot, from the Host and back, with the same `callId`. Same name as `@berberine/mcp`. */
export const SCREENSHOT_MESSAGE = 'berberine-screenshot'

/** The capture must end in this time. The Host waits 10 s for the answer. */
const CAPTURE_LIMIT_MS = 5_000

/** The longest wait for a new frame of a minimised page. After it, the last picture of the page is the image. */
const FRAME_LIMIT_MS = 2_000

/** The shortest time of one step of the captures that hold a minimised page visible. */
const FRAME_STEP_MS = 4

/** The isolated world of the frame script. Electron uses the ids up to 999. */
const FRAME_WORLD = 1001

/** It resolves after the page drew one whole frame: the second callback runs after the frame of the first one. */
const FRAME_SCRIPT = 'new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => { done(true) }) }) })'

/** The request of the Host. */
export interface ScreenshotRequest {
  readonly callId: number
  readonly slug: string
}

/**
 * The request of the Host, parsed at the IPC boundary, or undefined for another message.
 * @param message - one IPC message of the Host.
 */
export function parseScreenshotRequest(message: unknown): ScreenshotRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId, slug } = message as Record<string, unknown>
  if (type !== SCREENSHOT_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId) || !isWidgetSlug(slug)) return undefined
  return { callId, slug }
}

/** The widget window of a slug, as `DesktopWidgetWindows.captureTarget` gives it. */
export interface CaptureTarget {
  /** The page webContents of the window. A test passes a stub. */
  readonly page: {
    capturePage(): Promise<NativeImage>
    executeJavaScriptInIsolatedWorld(worldId: number, scripts: { code: string }[]): Promise<unknown>
    isDestroyed(): boolean
    isLoading(): boolean
    isCrashed(): boolean
  }
  /** True after the first load of the page ended. A later load and an ended renderer show in `page`. */
  readonly loaded: boolean
  /** True while the window is in the dock (`window_manager.one_state`). Its page draws no frame. */
  readonly minimised: boolean
}

/**
 * Why Electron main gives no image. `window-loading` is a state that ends soon: the page loads, or its renderer ended
 * and the page has no image until it loads again.
 */
export type ScreenshotRefusal = 'no-window' | 'window-loading' | 'capture-failed'

/**
 * The longest side of an image in device pixels. A page with a longer side gives an image scaled down to this side, with
 * its aspect ratio.
 */
export const SCREENSHOT_MAX_SIDE = 1600

/**
 * The answer to the Host: the PNG in base64 with its size in pixels, or a refusal. `scaledFrom` is the size of the page
 * in device pixels when the image is scaled down to {@link SCREENSHOT_MAX_SIDE}.
 */
export type ScreenshotAnswer =
  | {
    readonly ok: true
    readonly png: string
    readonly width: number
    readonly height: number
    readonly scaledFrom?: { readonly width: number; readonly height: number }
  }
  | { readonly ok: false; readonly code: ScreenshotRefusal; readonly message: string }

/**
 * The size rule of an image (text_size_may_be_points_at_scale_2). `getSize()` of a `NativeImage` gives points: the
 * pixels of a representation divided by its scale factor. A capture holds the device pixels of the page. Electron tags
 * it with the scale factor of the display of the window, or with 1 when the bitmap is already in device pixels. Thus
 * the device pixels are the points times the largest scale factor of the image, and the PNG of that scale factor holds
 * them. The scale factor of the display alone does not work: for a bitmap tagged 1, it would double the pixels.
 * @param image - a capture of a page.
 */
export function captureScale(image: Pick<NativeImage, 'getScaleFactors'>): number {
  return Math.max(1, ...image.getScaleFactors())
}

/**
 * The size of a PNG in pixels, from its IHDR chunk. The answer gives this size, so the size always agrees with the image.
 * @param png - the bytes of a PNG.
 * @returns the size, or undefined for bytes that are not a PNG.
 */
export function pngSize(png: Buffer): { readonly width: number; readonly height: number } | undefined {
  if (png.length < 24 || png.readUInt32BE(0) !== 0x89504e47 || png.toString('latin1', 12, 16) !== 'IHDR') return undefined
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

/**
 * The refusal of a page that has no image now: its first load did not end, a later load runs, or its renderer ended.
 * A reload of the page or of a failed agent page sets `isLoading()`, so `entry.loaded` of the window does not change.
 */
function loading(slug: string, target: CaptureTarget): ScreenshotAnswer | undefined {
  if (target.page.isCrashed()) return { ok: false, code: 'window-loading', message: `the renderer of the page of ${slug} ended, so the page has no image until it loads again` }
  if (!target.loaded || target.page.isLoading()) return { ok: false, code: 'window-loading', message: `the window of ${slug} is loading its page` }
  return undefined
}

/**
 * Capture the page of a minimised window with its newest state. Such a page is hidden, so it draws no frame, and one
 * capture gives the picture from before the window went to the dock. Electron keeps a page visible while a capture of
 * it runs. Thus captures overlap until the page drew a frame, and the capture after that frame is the image. The window
 * itself does not show.
 */
async function captureMinimised(page: CaptureTarget['page']): Promise<NativeImage> {
  let drawn = false
  const frame = page.executeJavaScriptInIsolatedWorld(FRAME_WORLD, [{ code: FRAME_SCRIPT }])
  // A page that ends during the wait also ends it. The last capture then gives the error.
  const mark = (): void => { drawn = true }
  frame.then(mark, mark)
  const hold = (): Promise<unknown> => page.capturePage().catch(() => undefined) // ignore-error: the last capture gives the error
  let held = hold()
  for (const until = Date.now() + FRAME_LIMIT_MS; !drawn && Date.now() < until;) {
    // The next capture starts before the last one ends, so the page stays visible.
    const next = hold()
    await Promise.all([held, new Promise((done) => { setTimeout(done, FRAME_STEP_MS) })])
    held = next
  }
  const [image] = await Promise.all([page.capturePage(), held])
  return image
}

/**
 * Capture the page of the widget window of `slug`, also while the window is minimised. It never rejects.
 * @param slug - the slug of the request.
 * @param target - the window of the slug, or undefined when Electron main has no window for it.
 */
export async function captureWidget(slug: string, target: CaptureTarget | undefined): Promise<ScreenshotAnswer> {
  if (target === undefined || target.page.isDestroyed()) return { ok: false, code: 'no-window', message: `Electron main has no window for ${slug}` }
  const before = loading(slug, target)
  if (before !== undefined) return before
  // A capture that fails because a load or a crash started during it is a page that loads, not a failure.
  const failed = (message: string): ScreenshotAnswer => (target.page.isDestroyed() ? undefined : loading(slug, target)) ?? { ok: false, code: 'capture-failed', message }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<'late'>((done) => { timer = setTimeout(() => { done('late') }, CAPTURE_LIMIT_MS) })
  try {
    // A page that never yields holds its renderer, so the capture never settles. The limit ends the wait.
    const image = await Promise.race([target.minimised ? captureMinimised(target.page) : target.page.capturePage(), late])
    if (image === 'late') return failed(`the capture of the page of ${slug} did not end in ${String(CAPTURE_LIMIT_MS)} ms`)
    if (image.isEmpty()) return failed(`the capture of the page of ${slug} is empty`)
    const scale = captureScale(image)
    const points = image.getSize()
    const pixels = { width: Math.round(points.width * scale), height: Math.round(points.height * scale) }
    // screenshot_has_no_size_cap: a large page scales down before the PNG, so the PNG and its base64 stay small.
    const fit = SCREENSHOT_MAX_SIDE / Math.max(pixels.width, pixels.height)
    const sized = fit >= 1 ? image : image.resize({ width: Math.max(1, Math.round(points.width * fit)), height: Math.max(1, Math.round(points.height * fit)), quality: 'good' })
    const png = sized.toPNG({ scaleFactor: scale })
    const size = pngSize(png)
    if (size === undefined) return failed(`the capture of the page of ${slug} did not give a PNG`)
    return { ok: true, png: png.toString('base64'), width: size.width, height: size.height, ...(fit >= 1 ? {} : { scaledFrom: pixels }) }
  } catch (error) {
    return failed(`the capture of the page of ${slug} failed: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    clearTimeout(timer)
  }
}
