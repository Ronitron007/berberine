/**
 * berberine widget screenshot (`window_manager.tools` in `docs/specs/window-manager.md`). The MCP tool
 * `widget_screenshot` runs in the Host, and the Host asks Electron main over its IPC channel with the message
 * `berberine-screenshot`, as it asks for the render check. Electron main captures the page of the widget window with
 * `webContents.capturePage()` of the page webContents only, and the page of a minimised window with a DevTools command.
 * When `capturePage()` rejects, the DevTools command gets one try (`agent_fixes.app`).
 * The bar is a separate view over the page (`berberine-window-bar.ts`), so the image holds the page only: not the bar,
 * and not the screen around the window.
 * The image has the device pixels of the display: a page of 320 by 300 points is 640 by 600 pixels on a display of
 * scale 2.
 * @module berberine-screenshot
 */
import { nativeImage, type Debugger, type NativeImage } from 'electron'
import type { ScreenshotAnswer } from './berberine-screenshot-protocol.ts'

export { parseScreenshotRequest, SCREENSHOT_MESSAGE, type ScreenshotAnswer, type ScreenshotRefusal, type ScreenshotRequest } from './berberine-screenshot-protocol.ts'

/** The capture must end in this time. The Host waits 10 s for the answer. */
const CAPTURE_LIMIT_MS = 5_000

/** The widget window of a slug, as `DesktopWidgetWindows.captureTarget` gives it. */
export interface CaptureTarget {
  /** The page webContents of the window. A test passes a stub. */
  readonly page: {
    readonly debugger: Pick<Debugger, 'attach' | 'detach' | 'isAttached' | 'sendCommand'>
    capturePage(): Promise<NativeImage>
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
 * The longest side of an image in device pixels. A page with a longer side gives an image scaled down to this side, with
 * its aspect ratio.
 */
export const SCREENSHOT_MAX_SIDE = 1600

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

/** The captures that run on the debugger of a page. The last one detaches it. */
const captures = new WeakMap<CaptureTarget['page']['debugger'], number>()

/**
 * Capture a page with a DevTools command: the page of a minimised window, or a page that `capturePage()` rejected
 * (`agent_fixes.app`). The page of a minimised window draws no frame. Thus `capturePage()` gives the picture from before
 * the window went to the dock, and it fails for a window that was never on screen, as after a start of the app. The
 * DevTools command draws the page for the capture, with its newest state. The page gets no event, and the window does
 * not show. The PNG holds the device pixels, so the image has the scale factor 1.
 */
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

/**
 * Capture the page of the widget window of `slug`, also while the window is minimised. It never rejects.
 * @param slug - the slug of the request.
 * @param target - the window of the slug, or undefined when Electron main has no window for it.
 */
export async function captureWidget(slug: string, target: CaptureTarget | undefined): Promise<ScreenshotAnswer> {
  if (target === undefined || target.page.isDestroyed()) return { ok: false, code: 'no-window', message: `Electron main has no window for ${slug}` }
  const before = loading(slug, target)
  if (before !== undefined) return before
  const rejected = (error: unknown): string => `the capture of the page of ${slug} failed: ${error instanceof Error ? error.message : String(error)}`
  /** The error of a `capturePage()` that rejected. When the second capture fails too, in any way, this one goes out. */
  let first: string | undefined
  /** True after the time limit. The answer is out then, so no second capture starts. */
  let ended = false
  // A capture that fails because a load or a crash started during it is a page that loads, not a failure.
  const failed = (message: string): ScreenshotAnswer => (target.page.isDestroyed() ? undefined : loading(slug, target)) ?? { ok: false, code: 'capture-failed', message: first ?? message }
  const capture = async (): Promise<NativeImage> => {
    if (target.minimised) return captureWithTools(target.page)
    try {
      return await target.page.capturePage()
    } catch (error) {
      first = rejected(error)
      // A page that is gone or that loads has no image to capture.
      if (ended || target.page.isDestroyed() || loading(slug, target) !== undefined) throw error
      return captureWithTools(target.page)
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<'late'>((done) => { timer = setTimeout(() => { ended = true; done('late') }, CAPTURE_LIMIT_MS) })
  try {
    // A page that never yields holds its renderer, so the capture never settles. The limit ends the wait.
    const image = await Promise.race([capture(), late])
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
    return failed(rejected(error))
  } finally {
    clearTimeout(timer)
  }
}
