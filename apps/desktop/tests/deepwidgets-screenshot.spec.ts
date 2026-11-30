/** The screenshot of a widget page for `widget_screenshot` (window_manager.tools), with a stub of the page webContents. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NativeImage } from 'electron'
import { captureWidget, parseScreenshotRequest, SCREENSHOT_MESSAGE, type CaptureTarget } from '../src/deepwidgets-screenshot.ts'

/** A stub of a captured image of `width` by `height` pixels, with `png` as its PNG bytes. */
function image(width: number, height: number, png = 'png-bytes'): NativeImage {
  return { isEmpty: () => width === 0, getSize: () => ({ width, height }), toPNG: () => Buffer.from(png) } as unknown as NativeImage
}

/** The state of a stub page: a load of the page, and a renderer that ended. A test changes it during a capture. */
interface PageState { destroyed?: boolean, loading?: boolean, crashed?: boolean }

/** A window target whose page gives `capture`. */
function target(capture: () => Promise<NativeImage>, state: Partial<Omit<CaptureTarget, 'page'>> & PageState = {}) {
  const capturePage = vi.fn(capture)
  const page = { capturePage, isDestroyed: () => state.destroyed === true, isLoading: () => state.loading === true, isCrashed: () => state.crashed === true }
  return { target: { page, shown: state.shown ?? true, loaded: state.loaded ?? true }, capturePage, state }
}

afterEach(() => { vi.useRealTimers() })

describe('the request of the Host (window_manager.tools)', () => {
  it('takes a call id and a slug of the Host pattern', () => {
    expect(parseScreenshotRequest({ type: SCREENSHOT_MESSAGE, callId: 7, slug: 'sample' })).toEqual({ callId: 7, slug: 'sample' })
  })

  it('refuses another message, a call id that is not a safe integer, and a bad slug', () => {
    expect(parseScreenshotRequest({ type: 'deepwidgets-login-item', callId: 7, slug: 'sample' })).toBeUndefined()
    expect(parseScreenshotRequest({ type: SCREENSHOT_MESSAGE, callId: 1.5, slug: 'sample' })).toBeUndefined()
    expect(parseScreenshotRequest({ type: SCREENSHOT_MESSAGE, callId: 7, slug: '../main' })).toBeUndefined()
    expect(parseScreenshotRequest({ type: SCREENSHOT_MESSAGE, callId: 7 })).toBeUndefined()
    expect(parseScreenshotRequest(null)).toBeUndefined()
  })
})

describe('the capture of a widget page (window_manager.tools)', () => {
  it('gives the PNG of the page in base64 with its size in pixels', async () => {
    const { target: window, capturePage } = target(() => Promise.resolve(image(640, 600)))
    expect(await captureWidget('sample', window)).toEqual({ ok: true, png: Buffer.from('png-bytes').toString('base64'), width: 640, height: 600 })
    expect(capturePage).toHaveBeenCalledOnce()
  })

  it('gives no-window for a slug with no window and for a destroyed window, and captures nothing', async () => {
    expect(await captureWidget('sample', undefined)).toMatchObject({ ok: false, code: 'no-window' })
    const { target: window, capturePage } = target(() => Promise.resolve(image(640, 600)), { destroyed: true })
    expect(await captureWidget('sample', window)).toMatchObject({ ok: false, code: 'no-window' })
    expect(capturePage).not.toHaveBeenCalled()
  })

  it('gives window-hidden for a window that the user hid, and captures nothing', async () => {
    const { target: window, capturePage } = target(() => Promise.resolve(image(640, 600)), { shown: false })
    expect(await captureWidget('sample', window)).toMatchObject({ ok: false, code: 'window-hidden' })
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
    expect(await captureWidget('sample', target(() => Promise.reject(new Error('UnknownVizError'))).target)).toMatchObject({ ok: false, code: 'capture-failed' })
  })

  it('gives capture-failed for an empty image and for a capture that throws', async () => {
    expect(await captureWidget('sample', target(() => Promise.resolve(image(0, 0))).target)).toMatchObject({ ok: false, code: 'capture-failed' })
    const thrown = await captureWidget('sample', target(() => Promise.reject(new Error('gone'))).target)
    expect(thrown).toMatchObject({ ok: false, code: 'capture-failed' })
    expect(thrown.ok ? '' : thrown.message).toContain('gone')
  })

  it('gives capture-failed when the capture does not end in 5 s, as for a page that never yields', async () => {
    vi.useFakeTimers()
    const answer = captureWidget('sample', target(() => new Promise<NativeImage>(() => {})).target)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await answer).toMatchObject({ ok: false, code: 'capture-failed' })
  })
})
