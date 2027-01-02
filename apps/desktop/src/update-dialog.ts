/** Main-owned update confirmations; closing or replacing a dialog never grants installation permission. */
import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent, type MessageBoxOptions, type MessageBoxReturnValue } from 'electron'
import type { DesktopLocale } from './locale.ts'
import type { DesktopUpdateOverlays, DesktopUpdateOverlay } from './update-overlay.ts'
// berberine-trim: packaged_app.release_build; added import. The window of a dialog with no visible parent.
import { MESSAGE_PAGE, openMessageWindow, type DesktopMessageWindow, type MessagePlace } from './berberine-message-window.ts'

/** Channels available only to the isolated update-dialog document. */
export const UPDATE_DIALOG_IPC = { status: 'dsh-update-dialog:status', changed: 'dsh-update-dialog:changed', respond: 'dsh-update-dialog:respond',
  // berberine-trim: packaged_app.release_build; added channel. The page of the own window gives its height.
  resize: 'dsh-update-dialog:resize' } as const

/** Text and choices supplied by the main process, never by product documents. */
export interface UpdateDialogView {
  /** Button running a main-owned action; responses are disabled until it settles. */
  readonly busyButton?: number
  /** Identifies the displayed choices; a response from an older prompt is rejected. */
  readonly revision: number
  readonly locale: string
  readonly title: string
  readonly message: string
  readonly detail: string
  readonly buttons: readonly string[]
  readonly cancelId: number
  readonly closeLabel: string
  readonly technicalDetails: string
  readonly technicalDetailsLabel: string
  readonly progress?: number
}

/** Electron message options with separately expandable, main-owned diagnostics. */
export interface UpdateDialogOptions extends MessageBoxOptions {
  readonly technicalDetails?: string
  readonly progress?: number
  readonly beside?: string
  readonly quiet?: boolean
  /** Synchronous auxiliary action that leaves the current prompt and choices open. */
  readonly keepOpenAction?: { index: number; run: () => void }
  /** Main-owned action kept in this dialog; false keeps the prompt open for correction. */
  readonly action?: { index: number; run: () => Promise<boolean> }
}

/** The document can select only a displayed response index. */
export interface UpdateDialogApi {
  status(): Promise<UpdateDialogView | null>
  respond(revision: number, index: number): Promise<void>
  // berberine-trim: packaged_app.release_build; added method.
  /** Give the height of the content to the own window of the dialog. An overlay does not call this. */
  resize(height: number): Promise<void>
  subscribe(listener: (view: UpdateDialogView | null) => void): () => void
}

// main.ts's protocol.handle shell route serves this document and its renderer assets; the modal requires that route.
const page = 'dsh-app://shell/update-dialog.html'

/** One fading backdrop with replaceable confirmation content; aborted checks and mandatory policy cancel ordinary prompts. */
export class DesktopUpdateDialog {
  private disposed = false
  private revision = 0
  // berberine-trim: packaged_app.release_build. With no parent, the dialog has a window of its own.
  // private view: DesktopUpdateOverlay | undefined
  private view: DesktopUpdateOverlay | DesktopMessageWindow | undefined
  private parent: BrowserWindow | undefined
  private closing: ReturnType<typeof setTimeout> | undefined
  private active: {
    view: UpdateDialogView
    finish: (index: number, retain?: boolean) => void
    respond: (index: number) => Promise<void>
  } | undefined

  /** Focus the current explanation or confirmation without replacing it or granting permission. */
  focus(): void {
    // berberine-trim: packaged_app.release_build; added line.
    if (this.active !== undefined && this.parent === undefined) { this.view?.focus(); return }
    if (this.active === undefined || this.parent?.isDestroyed() !== false) return
    this.parent.focus()
    this.view?.webContents.focus()
  }

  /** Whether a shell prompt is awaiting a response. */
  get isOpen(): boolean { return this.active !== undefined }

  /**
   * @param preload - Bundled isolated preload.
   * @param locale - Shell-owned copy or a reader of the current UI language.
   * @param overlays - Application-owned view creation and input tracking.
   */
  constructor(private readonly preload: string, private readonly locale: DesktopLocale | (() => DesktopLocale),
    private readonly overlays: Pick<DesktopUpdateOverlays, 'create'>, private readonly place?: MessagePlace) {
    ipcMain.handle(UPDATE_DIALOG_IPC.status, (event) => { this.owned(event); return this.active?.view ?? null })
    ipcMain.handle(UPDATE_DIALOG_IPC.respond, (event, revision: unknown, index: unknown) => {
      this.owned(event)
      const active = this.active
      if (active === undefined || revision !== active.view.revision) throw new Error('desktop update: stale dialog response')
      if (typeof index !== 'number' || !Number.isInteger(index)
        || (index !== active.view.cancelId && (index < 0 || index >= active.view.buttons.length))) {
        throw new Error('desktop update: invalid dialog response')
      }
      if (active.view.busyButton !== undefined) return
      return active.respond(index)
    })
    // berberine-trim: packaged_app.release_build; added handler.
    ipcMain.handle(UPDATE_DIALOG_IPC.resize, (event, height: unknown) => {
      this.owned(event)
      if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) throw new Error('desktop update: invalid dialog height')
      if (this.view !== undefined && 'fit' in this.view) this.view.fit(height)
    })
  }

  /**
   * @param parent - Window blocked by this confirmation. Undefined: the dialog has a window of its own, which blocks nothing.
   * @param options - Main-owned localized content, response choices, and optional cancellation signal.
   * @returns A displayed response, or cancellation on replacement, abort, close, or load failure; backdrop dismissal fades independently.
   */
  // berberine-trim: packaged_app.release_build. `parent` can be undefined, here and in the lines below.
  // show(parent: BrowserWindow, options: UpdateDialogOptions): Promise<MessageBoxReturnValue> {
  show(parent: BrowserWindow | undefined, options: UpdateDialogOptions): Promise<MessageBoxReturnValue> {
    const locale = typeof this.locale === 'function' ? this.locale() : this.locale
    const buttons = options.buttons ?? [locale.messages.updateAcknowledge]
    const cancelId = options.cancelId ?? buttons.length - 1
    if (this.disposed || options.signal?.aborted === true || parent?.isDestroyed() === true) {
      return Promise.resolve({ response: cancelId, checkboxChecked: false })
    }
    if (this.parent !== parent) { this.cancel(); this.close() }
    this.active?.finish(this.active.view.cancelId, true)
    clearTimeout(this.closing)
    this.closing = undefined
    const existing = this.view
    if (existing !== undefined && 'aim' in existing) existing.aim(options)
    const surface = existing ?? (parent === undefined ? openMessageWindow(this.preload, { beside: options.beside, quiet: options.quiet, place: this.place }) : this.overlays.create(parent, this.preload))
    const url = parent === undefined ? MESSAGE_PAGE : page
    this.view = surface
    this.parent = parent
    let view: UpdateDialogView = { revision: ++this.revision, locale: locale.id, title: options.title ?? '', message: options.message,
      detail: options.detail ?? '', buttons, cancelId, closeLabel: locale.messages.updateClose,
      technicalDetails: options.technicalDetails ?? '', technicalDetailsLabel: locale.messages.updateTechnicalDetails,
      ...(options.progress === undefined ? {} : { progress: options.progress }) }
    return new Promise((resolve) => {
      const abort = (): void => { finish(cancelId) }
      const finish = (response: number, retain = false): void => {
        if (this.active?.view !== view) return
        this.active = undefined
        options.signal?.removeEventListener('abort', abort)
        if (!retain && !surface.webContents.isDestroyed()) {
          surface.webContents.send(UPDATE_DIALOG_IPC.changed, null)
          this.closing = setTimeout(() => { this.close() }, 150)
        }
        resolve({ response, checkboxChecked: false })
      }
      const respond = async (index: number): Promise<void> => {
        const publish = (busy: boolean): void => {
          const { busyButton: _busy, ...rest } = view
          view = { ...rest, revision: ++this.revision, ...(busy ? { busyButton: index } : {}) }
          if (this.active !== undefined) this.active.view = view
          surface.webContents.send(UPDATE_DIALOG_IPC.changed, view)
        }
        if (options.keepOpenAction?.index === index) {
          options.keepOpenAction.run()
          publish(false)
          return
        }
        if (options.action?.index !== index) { finish(index); return }
        publish(true)
        // Keep a fast local read perceptible without delaying the operation itself.
        const held = new Promise<void>((resolveHold) => { setTimeout(resolveHold, 500) })
        try {
          const close = await options.action.run()
          await held
          if (this.active?.view !== view) return
          if (close) finish(index)
          else publish(false)
        } catch (error) {
          await held
          if (this.active?.view === view) publish(false)
          throw error
        }
      }
      this.active = { view, finish, respond }
      options.signal?.addEventListener('abort', abort, { once: true })
      if (existing !== undefined) { surface.webContents.send(UPDATE_DIALOG_IPC.changed, view); return }
      const failed = (): void => { if (this.view === surface) { this.cancel(); this.close() } }
      surface.webContents.once('destroyed', failed)
      surface.webContents.once('render-process-gone', failed)
      surface.webContents.once('preload-error', failed)
      surface.webContents.on('will-navigate', (event, target) => { if (target !== url) event.preventDefault() })
      surface.webContents.on('will-redirect', (event) => { event.preventDefault() })
      surface.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      void surface.loadURL(url).catch(failed)
    })
  }

  /** Cancel the displayed prompt without authorizing any operation. */
  cancel(): void { this.active?.finish(this.active.view.cancelId) }

  /** Close the document and detach its private IPC handlers. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.cancel()
    this.close()
    ipcMain.removeHandler(UPDATE_DIALOG_IPC.status)
    ipcMain.removeHandler(UPDATE_DIALOG_IPC.respond)
    // berberine-trim: packaged_app.release_build; added line.
    ipcMain.removeHandler(UPDATE_DIALOG_IPC.resize)
  }

  private close(): void {
    clearTimeout(this.closing)
    this.closing = undefined
    const surface = this.view
    this.view = undefined
    this.parent = undefined
    surface?.destroy()
  }

  private owned(event: IpcMainInvokeEvent): void {
    const surface = this.view
    if (surface === undefined || event.sender !== surface.webContents
      || event.senderFrame !== surface.webContents.mainFrame || event.senderFrame.url !== (this.parent === undefined ? MESSAGE_PAGE : page)) {
      throw new Error('desktop update: rejected unowned dialog renderer')
    }
  }
}
