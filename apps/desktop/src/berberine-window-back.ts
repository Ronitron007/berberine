import { fileURLToPath } from 'node:url'
import { ipcMain, systemPreferences, WebContentsView, type BrowserWindow, type IpcMainEvent, type WebContents } from 'electron'
import { FlipWindow } from './berberine-flip-stage.ts'
import { captureWidget } from './berberine-screenshot.ts'
import { backUrl, FLIP_MS, parseBackCommand, WIDGET_BACK_IPC, type BackCommand, type WidgetSide } from './berberine-window-back-protocol.ts'
import type { WidgetBar } from './berberine-window-bar.ts'
import { pageBounds } from './berberine-window-header.ts'

const SETTLE_MS = 34
export const BACK_DEADLINE_MS = 8_000

const backPreload = (): string => fileURLToPath(new URL('./preload-widget-bar.cjs', import.meta.url))

export interface WidgetBackOwner {
  readonly slug: string
  readonly window: BrowserWindow
  readonly page: WebContents
  readonly bar: Pick<WidgetBar, 'view' | 'setSide' | 'closeMenuAtPress'>
}

type Phase = 'loading' | 'preparing' | 'drawing' | 'turning' | 'settled'

interface OpenBack {
  readonly view: WebContentsView
  readonly id: number
  flip: FlipWindow | undefined
  side: WidgetSide
  phase: Phase
  timer: ReturnType<typeof setTimeout> | undefined
}

const backs = new Set<WidgetBack>()
let listening = false

function receive(event: IpcMainEvent, value: unknown): void {
  const command = parseBackCommand(value)
  const known = command !== undefined && event.senderFrame === event.sender.mainFrame && [...backs].some(back => back.take(event.sender.id, command))
  if (!known) console.warn('berberine-window-back: dropped a message that is not from the back of a widget')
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
    const open: OpenBack = { view, id: contents.id, flip: undefined, side: 'front', phase: 'loading', timer: undefined }
    this.current = open
    backs.add(this)
    window.contentView.addChildView(view, 0)
    this.fit()
    bar.closeMenuAtPress(contents)
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => { event.preventDefault() })
    contents.on('did-navigate', () => { if (open.phase !== 'loading') this.fail(open, 'its page loaded again') })
    contents.on('render-process-gone', (_event, { reason }) => { this.fail(open, `its renderer ended (${reason})`) })
    this.limit(open)
    void contents.loadURL(backUrl(slug)).catch((error: unknown) => { this.fail(open, error instanceof Error ? error.message : String(error)) })
  }

  take(sender: number, command: BackCommand): boolean {
    const open = this.current
    if (open === undefined || sender !== (command === 'drawn' ? open.flip?.id : open.id)) return false
    if (command === 'ready' && open.phase === 'loading') void this.turn(open, 'back')
    else if (command === 'done') this.done()
    else if (command === 'drawn' && open.phase === 'drawing') this.start(open)
    return true
  }

  done(): void {
    if (this.current?.phase === 'settled') void this.turn(this.current, 'front')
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
    backs.delete(this)
    clearTimeout(open.timer)
    const { window, bar } = this.owner
    bar.setSide('front')
    if (!window.isDestroyed()) {
      window.contentView.removeChildView(open.view)
      window.setOpacity(1)
    }
    open.flip?.end()
    const contents = open.view.webContents
    if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false })
  }

  private async turn(open: OpenBack, to: WidgetSide): Promise<void> {
    open.phase = 'preparing'
    this.limit(open)
    const pictures = systemPreferences.getAnimationSettings().prefersReducedMotion ? undefined : await this.pictures(open)
    if (this.current !== open) return
    open.side = to
    if (pictures === undefined) {
      this.swap(open)
      this.settle(open)
      return
    }
    open.phase = 'drawing'
    pictures.flip.show(pageBounds(this.owner.window.getContentBounds()), { to, ms: FLIP_MS, front: pictures.front, back: pictures.back })
  }

  private async pictures(open: OpenBack): Promise<{ flip: FlipWindow; front: string; back: string } | undefined> {
    const flip = open.flip ??= new FlipWindow(this.owner.window, this.preload, (reason) => { this.fail(open, reason) })
    const picture = async (page: WebContents): Promise<string | undefined> => {
      const shot = await captureWidget(this.owner.slug, { page, loaded: true, minimised: false })
      return shot.ok ? `data:image/png;base64,${shot.png}` : undefined
    }
    const loaded = flip.loaded.then(() => true, (error: unknown) => {
      console.warn(`berberine-window-back: the page of the turn did not load for ${this.owner.slug}`, error)
      return false
    })
    const [ready, front, back] = await Promise.all([loaded, picture(this.owner.page), picture(open.view.webContents)])
    return ready && front !== undefined && back !== undefined ? { flip, front, back } : undefined
  }

  private start(open: OpenBack): void {
    open.phase = 'turning'
    clearTimeout(open.timer)
    this.owner.window.setOpacity(0)
    this.swap(open)
    open.flip?.go()
    open.timer = setTimeout(() => {
      this.owner.window.setOpacity(1)
      open.timer = setTimeout(() => { this.settle(open) }, SETTLE_MS)
    }, FLIP_MS + SETTLE_MS)
  }

  private swap(open: OpenBack): void {
    const { window, bar } = this.owner
    if (open.side === 'back') {
      window.contentView.addChildView(open.view)
      if (bar.view !== undefined) window.contentView.addChildView(bar.view)
    } else window.contentView.addChildView(open.view, 0)
    bar.setSide(open.side)
  }

  private settle(open: OpenBack): void {
    clearTimeout(open.timer)
    const { window, page } = this.owner
    if (open.side === 'front') {
      this.drop()
      if (window.isFocused()) page.focus()
      return
    }
    open.phase = 'settled'
    open.flip?.hide()
    if (window.isFocused()) this.focus()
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
    this.current.view.setBounds(pageBounds(window.getContentBounds()))
  }
}
