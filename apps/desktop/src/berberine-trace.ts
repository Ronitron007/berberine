import { BrowserWindow, screen } from 'electron'

export type DesktopTraceStepName = 'app-ready' | 'host-started' | 'host-ready' | 'main-window-open' | 'trace-window-open'

interface DesktopTraceStep {
  readonly time: number
  readonly process: 'main'
  readonly kind: 'step'
  readonly name: DesktopTraceStepName
  readonly state: 'done'
}

interface DesktopTraceTarget {
  readonly url: string
  readonly cookie: string
}

async function sendSteps(target: DesktopTraceTarget, batch: readonly DesktopTraceStep[]): Promise<void> {
  try {
    const response = await fetch(new URL('/api/trace', target.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: target.cookie },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(5000),
    })
    await response.body?.cancel()
    if (!response.ok) console.warn(`berberine-trace: POST /api/trace answered ${String(response.status)}`)
  } catch (error) {
    console.warn('berberine-trace: POST /api/trace failed', error)
  }
}

export class DesktopTraceSteps {
  private readonly steps: DesktopTraceStep[] = []
  private target: DesktopTraceTarget | undefined
  private queue: Promise<void> = Promise.resolve()

  step(name: DesktopTraceStepName): void {
    const step: DesktopTraceStep = { time: Date.now(), process: 'main', kind: 'step', name, state: 'done' }
    this.steps.push(step)
    if (this.target !== undefined) this.post(this.target, [step])
  }

  hostReady(url: string, cookie: string): void {
    this.target = undefined
    this.step('host-ready')
    this.target = { url, cookie }
    this.post(this.target, [...this.steps])
  }

  hostGone(): void {
    this.target = undefined
  }

  private post(target: DesktopTraceTarget, batch: readonly DesktopTraceStep[]): void {
    this.queue = this.queue.then(() => sendSteps(target, batch))
  }
}

const TRACE_WINDOW_URL = 'dsh-app://app/trace'
const debugMode = process.env.BERBERINE_DEBUG === '1'
let traceWindow: BrowserWindow | undefined
export function openTraceWindow(onOpen: () => void): void {
  if (!debugMode) return
  if (traceWindow !== undefined && !traceWindow.isDestroyed()) return
  const area = screen.getPrimaryDisplay().workArea
  const window = new BrowserWindow({
    x: area.x + area.width - 360 - 16,
    y: area.y + 16,
    width: 360,
    height: 480,
    resizable: true,
    frame: false,
    alwaysOnTop: true,
    show: false,
    title: 'berberine trace',
    backgroundColor: '#18181b',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  })
  traceWindow = window
  window.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => { event.preventDefault() })
  let status = 0
  window.webContents.once('did-navigate', (_event, _url, code) => { status = code })
  void window.loadURL(TRACE_WINDOW_URL).then(() => {
    if (window.isDestroyed()) return
    if (status !== 200) {
      console.warn(`berberine-trace: GET /trace answered ${String(status)}`)
      window.destroy()
      return
    }
    window.showInactive()
    onOpen()
  }, (error: unknown) => {
    console.warn('berberine-trace: the trace window did not load', error)
    if (!window.isDestroyed()) window.destroy()
  })
}
