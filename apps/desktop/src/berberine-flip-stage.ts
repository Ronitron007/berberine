import { BrowserWindow } from 'electron'
import { FLIP_URL, WIDGET_BACK_IPC, type FlipStage, type StagePlace } from './berberine-window-back-protocol.ts'

const PERSPECTIVE_MIN = 900
const PERSPECTIVE_PER_WIDTH = 1.2
const EDGE = 2

export function flipRoom({ width, height }: { width: number; height: number }): { x: number; y: number; perspective: number } {
  const perspective = PERSPECTIVE_MIN + PERSPECTIVE_PER_WIDTH * width
  const half = width / 2
  return {
    x: Math.ceil(half * (1 / Math.sqrt(1 - (half / perspective) ** 2) - 1)) + EDGE,
    y: Math.ceil(height / 2 * (perspective / (perspective - half) - 1)) + EDGE,
    perspective,
  }
}

export class FlipWindow {
  readonly id: number
  readonly loaded: Promise<void>
  private readonly window: BrowserWindow

  constructor(private readonly parent: BrowserWindow, preload: string, ended: (reason: string) => void) {
    this.window = new BrowserWindow({
      parent,
      width: 1,
      height: 1,
      frame: false,
      transparent: true,
      roundedCorners: false,
      hasShadow: false,
      focusable: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      enableLargerThanScreen: true,
      skipTaskbar: true,
      show: false,
      title: 'berberine flip',
      webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true },
    })
    const contents = this.window.webContents
    this.id = contents.id
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('render-process-gone', (_event, { reason }) => { ended(`the renderer of the turn ended (${reason})`) })
    this.loaded = contents.loadURL(FLIP_URL)
  }

  show(page: StagePlace, turn: Omit<FlipStage, 'place' | 'perspective'>): void {
    const { x, y, perspective } = flipRoom(page)
    const content = this.parent.getContentBounds()
    const at = { x: content.x + page.x, y: content.y + page.y }
    this.window.setBounds({ x: at.x - x, y: at.y - y, width: page.width + 2 * x, height: page.height + 2 * y })
    const given = this.window.getBounds()
    const stage: FlipStage = { ...turn, perspective, place: { x: at.x - given.x, y: at.y - given.y, width: page.width, height: page.height } }
    this.window.webContents.send(WIDGET_BACK_IPC.stage, stage)
    this.window.showInactive()
  }

  go(): void {
    this.window.webContents.send(WIDGET_BACK_IPC.go)
  }

  hide(): void {
    this.window.hide()
  }

  end(): void {
    if (!this.window.isDestroyed()) this.window.destroy()
  }
}
