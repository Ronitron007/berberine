/** The screenshot of a widget page for `widget_screenshot` (window_manager.tools), with a stub of the page webContents. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NativeImage } from 'electron'
import { captureScale, captureWidget, parseScreenshotRequest, pngSize, SCREENSHOT_MAX_SIDE, SCREENSHOT_MESSAGE, type CaptureTarget } from '../src/berberine-screenshot.ts'

const electron = vi.hoisted(() => ({ createFromBuffer: vi.fn() }))
vi.mock('electron', () => ({ nativeImage: electron }))

/** The start of a PNG of `width` by `height` pixels: the signature and the IHDR chunk. */
function pngHead(width: number, height: number): Buffer {
  const png = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0)
  png.writeUInt32BE(13, 8)
  png.write('IHDR', 12, 'latin1')
  png.writeUInt32BE(width, 16)
  png.writeUInt32BE(height, 20)
  return png
}

/**
 * A stub of a capture of `width` by `height` points, with one representation at `scale`, as a `NativeImage` gives it.
 * `toPNG` of a scale factor gives the pixels of that factor. The mocks of `toPNG` and `resize` come with the image.
 */
function stub(width: number, height: number, scale = 1, png?: Buffer) {
  const pixels = (factor: number | undefined) => pngHead(Math.round(width * (factor ?? 1)), Math.round(height * (factor ?? 1)))
  const toPNG = vi.fn((options?: { scaleFactor?: number }) => png ?? pixels(options?.scaleFactor))
  const resize = vi.fn((size: { width: number; height: number }) => stub(size.width, size.height, scale).capture)
  const capture = {
    isEmpty: () => width === 0, resize, getSize: () => ({ width, height }), getScaleFactors: () => [scale], toPNG,
  } as unknown as NativeImage
  return { capture, toPNG, resize }
}

/** The image of {@link stub}. */
function image(width: number, height: number, scale = 1, png?: Buffer): NativeImage {
  return stub(width, height, scale, png).capture
}

/** The state of a stub page: a load of the page, and a renderer that ended. A test changes it during a capture. */
interface PageState { destroyed?: boolean; loading?: boolean; crashed?: boolean }

/** A window target whose page gives `capture`. */
function target(capture: () => Promise<NativeImage>, state: Partial<Omit<CaptureTarget, 'page'>> & PageState = {}) {
  const capturePage = vi.fn(capture)
  let attached = false
  const tools = {
    isAttached: vi.fn(() => attached),
    attach: vi.fn(() => { attached = true }),
    detach: vi.fn(() => { attached = false }),
    sendCommand: vi.fn((): Promise<{ data: string }> => Promise.resolve({ data: pngHead(640, 600).toString('base64') })),
  }
  const page = {
    capturePage,
    debugger: tools,
    isDestroyed: () => state.destroyed === true,
    isLoading: () => state.loading === true,
    isCrashed: () => state.crashed === true,
  }
  return { target: { page, loaded: state.loaded ?? true, minimised: state.minimised ?? false }, capturePage, tools, state }
}

afterEach(() => { vi.useRealTimers() })

describe('the request of the Host (window_manager.tools)', () => {
  it('takes a call id and a slug of the Host pattern', () => {
    expect(parseScreenshotRequest({ type: SCREENSHOT_MESSAGE, callId: 7, slug: 'sample' })).toEqual({ callId: 7, slug: 'sample' })
  })

  it('refuses another message, a call id that is not a safe integer, and a bad slug', () => {
    expect(parseScreenshotRequest({ type: 'berberine-login-item', callId: 7, slug: 'sample' })).toBeUndefined()
    expect(parseScreenshotRequest({ type: SCREENSHOT_MESSAGE, callId: 1.5, slug: 'sample' })).toBeUndefined()
    expect(parseScreenshotRequest({ type: SCREENSHOT_MESSAGE, callId: 7, slug: '../main' })).toBeUndefined()
    expect(parseScreenshotRequest({ type: SCREENSHOT_MESSAGE, callId: 7 })).toBeUndefined()
    expect(parseScreenshotRequest(null)).toBeUndefined()
  })
})

describe('the capture of a widget page (window_manager.tools)', () => {
  it('gives the PNG of the page in base64 with its size in pixels', async () => {
    const { target: window, capturePage, tools } = target(() => Promise.resolve(image(640, 600)))
    expect(await captureWidget('sample', window)).toEqual({ ok: true, png: pngHead(640, 600).toString('base64'), width: 640, height: 600 })
    expect(capturePage).toHaveBeenCalledOnce()
    expect(tools.sendCommand, 'a good capture has no second capture').not.toHaveBeenCalled()
  })

  it('gives the device pixels of a capture tagged with the display scale 2, not its points (text_size_may_be_points_at_scale_2)', async () => {
    const { capture, toPNG } = stub(320, 300, 2)
    expect(captureScale(capture)).toBe(2)
    expect(await captureWidget('sample', target(() => Promise.resolve(capture)).target)).toMatchObject({ ok: true, width: 640, height: 600 })
    expect(toPNG).toHaveBeenCalledWith({ scaleFactor: 2 })
  })

  it('gives the same pixels for a capture of a display of scale 2 that Electron tags 1, with no double scale', async () => {
    const { capture, toPNG } = stub(640, 600, 1)
    expect(await captureWidget('sample', target(() => Promise.resolve(capture)).target)).toMatchObject({ ok: true, width: 640, height: 600 })
    expect(toPNG).toHaveBeenCalledWith({ scaleFactor: 1 })
  })

  it('scales a page with a side over 1600 device pixels down to 1600, with its aspect ratio, and says so (screenshot_has_no_size_cap)', async () => {
    expect(SCREENSHOT_MAX_SIDE).toBe(1600)
    const wide = stub(2400, 1500)
    const wideAnswer = await captureWidget('sample', target(() => Promise.resolve(wide.capture)).target)
    expect(wideAnswer).toMatchObject({ ok: true, width: 1600, height: 1000, scaledFrom: { width: 2400, height: 1500 } })
    expect(wide.resize).toHaveBeenCalledWith({ width: 1600, height: 1000, quality: 'good' })
    // At scale 2, a page of 2048 by 1000 points is 4096 by 2000 pixels. The image keeps the scale: 800 by 391 points.
    const retina = image(2048, 1000, 2)
    const retinaAnswer = await captureWidget('sample', target(() => Promise.resolve(retina)).target)
    expect(retinaAnswer).toMatchObject({ ok: true, width: 1600, height: 782, scaledFrom: { width: 4096, height: 2000 } })
    const fits = stub(1600, 900)
    const answer = await captureWidget('sample', target(() => Promise.resolve(fits.capture)).target)
    expect(answer).toMatchObject({ ok: true, width: 1600, height: 900 })
    expect(answer).not.toHaveProperty('scaledFrom')
    expect(fits.resize).not.toHaveBeenCalled()
  })

  it('reads the size from the IHDR chunk of the PNG, and refuses bytes that are not a PNG', async () => {
    expect(pngSize(pngHead(17, 23))).toEqual({ width: 17, height: 23 })
    expect(pngSize(Buffer.from('not a png at all, 24 bytes'))).toBeUndefined()
    const answer = await captureWidget('sample', target(() => Promise.resolve(image(320, 300, 1, Buffer.from('png-bytes')))).target)
    expect(answer).toMatchObject({ ok: false, code: 'capture-failed' })
  })

  it('gives no-window for a slug with no window and for a destroyed window, and captures nothing', async () => {
    expect(await captureWidget('sample', undefined)).toMatchObject({ ok: false, code: 'no-window' })
    const { target: window, capturePage } = target(() => Promise.resolve(image(640, 600)), { destroyed: true })
    expect(await captureWidget('sample', window)).toMatchObject({ ok: false, code: 'no-window' })
    expect(capturePage).not.toHaveBeenCalled()
  })

  it('gives window-loading for a first load, a later load, and a renderer that ended, and captures nothing (reload_capture_says_host_failed)', async () => {
    for (const state of [{ loaded: false }, { loading: true }, { crashed: true }]) {
      const { target: window, capturePage } = target(() => Promise.resolve(image(640, 600)), state)
      expect(await captureWidget('sample', window), JSON.stringify(state)).toMatchObject({ ok: false, code: 'window-loading' })
      expect(capturePage).not.toHaveBeenCalled()
    }
  })

  it('gives window-loading for a capture that fails because a load starts during it, and capture-failed when the page stays loaded', async () => {
    const reload = target(() => Promise.reject(new Error('UnknownVizError')))
    reload.capturePage.mockImplementation(() => {
      reload.state.loading = true
      return Promise.reject(new Error('UnknownVizError'))
    })
    expect(await captureWidget('sample', reload.target)).toMatchObject({ ok: false, code: 'window-loading' })
    const crash = target(() => Promise.resolve(image(640, 600)))
    crash.capturePage.mockImplementation(() => {
      crash.state.crashed = true
      return Promise.resolve(image(0, 0))
    })
    expect(await captureWidget('sample', crash.target)).toMatchObject({ ok: false, code: 'window-loading' })
    // A page that loads has no image, so the capture does not try again with the DevTools command.
    expect(reload.tools.sendCommand).not.toHaveBeenCalled()
    const stays = target(() => Promise.reject(new Error('UnknownVizError')))
    stays.tools.sendCommand.mockRejectedValue(new Error('target closed'))
    expect(await captureWidget('sample', stays.target)).toMatchObject({ ok: false, code: 'capture-failed' })
  })

  it('gives capture-failed for an empty image and for a capture that throws', async () => {
    expect(await captureWidget('sample', target(() => Promise.resolve(image(0, 0))).target)).toMatchObject({ ok: false, code: 'capture-failed' })
    const gone = target(() => Promise.reject(new Error('gone')))
    gone.tools.sendCommand.mockRejectedValue(new Error('target closed'))
    const thrown = await captureWidget('sample', gone.target)
    expect(thrown).toMatchObject({ ok: false, code: 'capture-failed' })
    expect(thrown.ok ? '' : thrown.message).toContain('gone')
  })

  it('gives the image of a minimised window with the DevTools command, and lets the page go after the last capture (window_manager.one_state)', async () => {
    electron.createFromBuffer.mockImplementation((png: Buffer) => image(png.readUInt32BE(16), png.readUInt32BE(20), 1, png))
    const { target: window, capturePage, tools } = target(() => Promise.reject(new Error('Current display surface not available for capture')), { minimised: true })
    const want = { ok: true, png: pngHead(640, 600).toString('base64'), width: 640, height: 600 }
    expect(await Promise.all([captureWidget('sample', window), captureWidget('sample', window)])).toEqual([want, want])
    expect(tools.sendCommand).toHaveBeenCalledWith('Page.captureScreenshot', { format: 'png' })
    expect([tools.attach.mock.calls.length, tools.detach.mock.calls.length, tools.isAttached()]).toEqual([1, 1, false])
    expect(await captureWidget('sample', window)).toEqual(want)
    expect(capturePage).not.toHaveBeenCalled()
  })

  it('gives capture-failed for a minimised window when the DevTools command fails, and lets the page go', async () => {
    const { target: window, tools } = target(() => Promise.resolve(image(640, 600)), { minimised: true })
    tools.sendCommand.mockRejectedValue(new Error('target closed'))
    const answer = await captureWidget('sample', window)
    expect(answer).toMatchObject({ ok: false, code: 'capture-failed' })
    expect(answer.ok ? '' : answer.message).toContain('target closed')
    expect(tools.isAttached()).toBe(false)
  })

  it('tries the DevTools capture one time when the capture of a window on screen rejects (agent_fixes.app)', async () => {
    electron.createFromBuffer.mockImplementation((png: Buffer) => image(png.readUInt32BE(16), png.readUInt32BE(20), 1, png))
    const { target: window, capturePage, tools } = target(() => Promise.reject(new Error('Current display surface not available for capture')))
    expect(await captureWidget('sample', window)).toEqual({ ok: true, png: pngHead(640, 600).toString('base64'), width: 640, height: 600 })
    expect(capturePage).toHaveBeenCalledOnce()
    expect(tools.sendCommand.mock.calls).toEqual([['Page.captureScreenshot', { format: 'png' }]])
    expect(tools.isAttached()).toBe(false)
  })

  it('gives the first error when the DevTools capture fails too: it rejects, or its image is empty (agent_fixes.app)', async () => {
    const first = 'Current display surface not available for capture'
    const rejects = target(() => Promise.reject(new Error(first)))
    rejects.tools.sendCommand.mockRejectedValue(new Error('target closed'))
    const empty = target(() => Promise.reject(new Error(first)))
    electron.createFromBuffer.mockImplementation(() => image(0, 0))
    for (const { target: window, tools } of [rejects, empty]) {
      expect(await captureWidget('sample', window)).toEqual({ ok: false, code: 'capture-failed', message: `the capture of the page of sample failed: ${first}` })
      expect(tools.sendCommand).toHaveBeenCalledOnce()
    }
  })

  it('ends the two captures inside one limit of 5 s, with the first error (agent_fixes.app)', async () => {
    vi.useFakeTimers()
    const { target: window, tools } = target(() => new Promise<NativeImage>((_done, fail) => { setTimeout(() => { fail(new Error('the first error')) }, 3_000) }))
    tools.sendCommand.mockReturnValue(new Promise(() => {}))
    let answer: Awaited<ReturnType<typeof captureWidget>> | undefined
    void captureWidget('sample', window).then((value) => { answer = value })
    await vi.advanceTimersByTimeAsync(4_999)
    expect(tools.sendCommand).toHaveBeenCalledOnce()
    expect(answer).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(answer).toEqual({ ok: false, code: 'capture-failed', message: 'the capture of the page of sample failed: the first error' })
  })

  it('starts no DevTools capture when capturePage rejects after the limit, so no debugger stays attached (agent_fixes.app)', async () => {
    vi.useFakeTimers()
    const { target: window, tools } = target(() => new Promise<NativeImage>((_done, fail) => { setTimeout(() => { fail(new Error('too late')) }, 6_000) }))
    tools.sendCommand.mockReturnValue(new Promise(() => {}))
    const answer = captureWidget('sample', window)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await answer).toEqual({ ok: false, code: 'capture-failed', message: 'the capture of the page of sample did not end in 5000 ms' })
    await vi.advanceTimersByTimeAsync(2_000)
    expect(tools.attach).not.toHaveBeenCalled()
    expect(tools.sendCommand).not.toHaveBeenCalled()
  })

  it('gives capture-failed when the capture does not end in 5 s, as for a page that never yields', async () => {
    vi.useFakeTimers()
    const answer = captureWidget('sample', target(() => new Promise<NativeImage>(() => {})).target)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await answer).toMatchObject({ ok: false, code: 'capture-failed' })
  })
})
