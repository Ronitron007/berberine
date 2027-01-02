import { fileURLToPath } from 'node:url'
import { ipcMain, systemPreferences, WebContentsView, type BrowserWindow, type IpcMainEvent, type WebContents } from 'electron'
import { captureWidget } from './berberine-screenshot.ts'
import { backUrl, FLIP_MS, parseBackCommand, WIDGET_BACK_IPC, type BackTurn, type WidgetSide } from './berberine-window-back-protocol.ts'
import type { WidgetBar } from './berberine-window-bar.ts'

const SETTLE_MS = 34
export const BACK_DEADLINE_MS = 8_000

const backPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))
const turnTime = (): number => systemPreferences.getAnimationSettings().prefersReducedMotion ? 0 : FLIP_MS

export interface WidgetBackOwner {
  readonly slug: string
  readonly window: BrowserWindow
  readonly page: WebContents
  readonly bar: Pick<WidgetBar, 'view' | 'setSide' | 'closeMenuAtPress'>
}

type Phase = 'loading' | 'capturing' | 'turning' | 'settled'

interface OpenBack {
  readonly view: WebContentsView
  readonly id: number
  side: WidgetSide
  phase: Phase
  ms: number
  timer: ReturnType<typeof setTimeout> | undefined
}

const byContents = new Map<number, WidgetBack>()
let listening = false

function receive(event: IpcMainEvent, value: unknown): void {
  const back = byContents.get(event.sender.id)
  const command = parseBackCommand(value)
  if (back === undefined || command === undefined || event.senderFrame !== event.sender.mainFrame) {
    console.warn('berberine-window-back: dropped a message that is not from the back of a widget')
    return
  }
  if (command === 'ready') back.ready()
  else if (command === 'turning') back.turning()
  else back.done()
}

export class WidgetBack {
  private current: OpenBack | undefined

  constructor(private readonly owner: WidgetBackOwner, private readonly preload: string = backPreload()) {
    owner.window.on('resize', () => { this.fit() })
    owner.window.once('closed', () => { this.drop() })
  }

  open(): void {
    const { slug, window, bar } = this.owner
    if (this.current !== undefined || window.isDestroyed() || !window.isVisible()) return
    if (!listening) {
      listening = true
      ipcMain.on(WIDGET_BACK_IPC.command, receive)
    }
    const view = new WebContentsView({ webPreferences: {
      preload: this.preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, focusOnNavigation: false,
    } })
    const contents = view.webContents
    const open: OpenBack = { view, id: contents.id, side: 'front', phase: 'loading', ms: 0, timer: undefined }
    this.current = open
    byContents.set(contents.id, this)
    view.setBackgroundColor('#00000000')
    window.contentView.addChildView(view)
    if (bar.view !== undefined) window.contentView.addChildView(bar.view)
    this.fit()
    bar.closeMenuAtPress(contents)
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-navigate', () => { if (open.phase !== 'loading') this.fail(open, 'its page loaded again') })
    contents.on('render-process-gone', (_event, { reason }) => { this.fail(open, `its renderer ended (${reason})`) })
    this.limit(open)
    void contents.loadURL(backUrl(slug)).catch((error: unknown) => { this.fail(open, error instanceof Error ? error.message : String(error)) })
  }

  ready(): void {
    const open = this.current
    if (open?.phase === 'loading') void this.turn(open, 'back')
  }

  done(): void {
    if (this.current?.phase === 'settled') void this.turn(this.current, 'front')
  }

  turning(): void {
    const open = this.current
    if (open?.phase !== 'turning') return
    clearTimeout(open.timer)
    this.owner.bar.setSide(open.side)
    if (open.ms === 0) { this.settle(open); return }
    this.owner.bar.view?.setVisible(false)
    open.timer = setTimeout(() => { this.settle(open) }, open.ms + SETTLE_MS)
  }

  focus(): boolean {
    const contents = this.current?.view.webContents
    if (contents === undefined || this.current?.side !== 'back') return false
    if (!contents.isFocused()) contents.focus()
    return true
  }

  drop(): void {
    const open = this.current
    if (open === undefined) return
    this.current = undefined
    clearTimeout(open.timer)
    const { window, bar } = this.owner
    const contents = open.view.webContents
    byContents.delete(open.id)
    bar.setSide('front')
    if (!window.isDestroyed()) {
      bar.view?.setVisible(true)
      window.contentView.removeChildView(open.view)
    }
    if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false })
  }

  private async turn(open: OpenBack, to: WidgetSide): Promise<void> {
    open.phase = 'capturing'
    this.limit(open)
    const ms = turnTime()
    const shot = ms === 0 ? undefined
      : await captureWidget(this.owner.slug, { page: this.owner.page, loaded: true, minimised: false })
    if (this.current !== open) return
    open.side = to
    open.phase = 'turning'
    open.ms = shot?.ok === true ? ms : 0
    const turn: BackTurn = { to, ms: open.ms, image: shot?.ok === true ? `data:image/png;base64,${shot.png}` : undefined }
    open.view.webContents.send(WIDGET_BACK_IPC.turn, turn)
  }

  private settle(open: OpenBack): void {
    if (this.current !== open) return
    if (open.side === 'front') {
      this.drop()
      if (this.owner.window.isFocused()) this.owner.page.focus()
      return
    }
    open.phase = 'settled'
    this.owner.bar.view?.setVisible(true)
    if (this.owner.window.isFocused()) this.focus()
  }

  private limit(open: OpenBack): void {
    clearTimeout(open.timer)
    open.timer = setTimeout(() => { this.fail(open, `it did not answer in ${String(BACK_DEADLINE_MS / 1000)} s`) }, BACK_DEADLINE_MS)
  }

  private fail(open: OpenBack, reason: string): void {
    if (this.current !== open) return
    console.warn(`berberine-window-back: the settings of ${this.owner.slug} went away: ${reason}; the window shows the widget`)
    this.drop()
  }

  private fit(): void {
    const { window } = this.owner
    if (this.current === undefined || window.isDestroyed()) return
    const { width, height } = window.getContentBounds()
    this.current.view.setBounds({ x: 0, y: 0, width, height })
  }
}
