/** The trace window opens only in debug mode, `DEEPWIDGETS_DEBUG=1` (`floating_widget.window`). */
import { afterEach, describe, expect, it, vi } from 'vitest'

const windows = vi.hoisted(() => [] as { loadURL: ReturnType<typeof vi.fn>; showInactive: ReturnType<typeof vi.fn> }[])

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(function () {
    let navigated: ((event: unknown, url: string, code: number) => void) | undefined
    const window = {
      setVisibleOnAllWorkspaces: vi.fn(),
      isDestroyed: () => false,
      destroy: vi.fn(),
      showInactive: vi.fn(),
      webContents: {
        setWindowOpenHandler: vi.fn(),
        on: vi.fn(),
        once: vi.fn((_name: string, listener: typeof navigated) => { navigated = listener }),
      },
      loadURL: vi.fn(async (url: string) => { navigated?.(undefined, url, 200) }),
    }
    windows.push(window)
    return window
  }),
  screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }) },
}))

/** Load the trace module with `DEEPWIDGETS_DEBUG` set to `value`, as Electron main reads it once at load. */
async function load(value: string | undefined) {
  vi.resetModules()
  vi.stubEnv('DEEPWIDGETS_DEBUG', value)
  return import('../src/deepwidgets-trace.ts')
}

afterEach(() => {
  vi.unstubAllEnvs()
  windows.length = 0
})

describe('the trace window (floating_widget.window)', () => {
  it.each([undefined, '', '0', 'true'])('does not open when DEEPWIDGETS_DEBUG is %j', async (value) => {
    const { openTraceWindow } = await load(value)
    const onOpen = vi.fn()
    openTraceWindow(onOpen)
    await Promise.resolve()
    expect(windows).toHaveLength(0)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('reads DEEPWIDGETS_DEBUG once, when Electron main loads the module', async () => {
    const off = await load(undefined)
    vi.stubEnv('DEEPWIDGETS_DEBUG', '1')
    off.openTraceWindow(vi.fn())
    expect(windows).toHaveLength(0)
    const on = await load('1')
    vi.stubEnv('DEEPWIDGETS_DEBUG', '0')
    on.openTraceWindow(vi.fn())
    expect(windows).toHaveLength(1)
  })

  it('opens once with DEEPWIDGETS_DEBUG=1', async () => {
    const { openTraceWindow } = await load('1')
    const onOpen = vi.fn()
    openTraceWindow(onOpen)
    openTraceWindow(onOpen)
    await vi.waitFor(() => { expect(onOpen).toHaveBeenCalledOnce() })
    expect(windows).toHaveLength(1)
    expect(windows[0]!.loadURL).toHaveBeenCalledWith('dsh-app://app/trace')
    expect(windows[0]!.showInactive).toHaveBeenCalledOnce()
  })
})
