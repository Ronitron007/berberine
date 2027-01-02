import type { DesktopUpdateState } from './ipc.ts'
import { formatDesktopMessage, type DesktopMessages } from './locale.ts'
import type { DockNativeItem } from './berberine-dock.ts'
import type { UpdateDialogOptions } from './update-dialog.ts'
import { desktopUpdateErrorSummary } from './update-presentation.ts'

export const UPDATE_ITEM = 'native:update'
export const UP_TO_DATE_MS = 6_000

type Failed = DesktopUpdateState & { readonly phase: 'error' }

export type UpdateNotice =
  | { readonly kind: 'checking' }
  | { readonly kind: 'current' }
  | { readonly kind: 'downloading'; readonly version: string; readonly percent: number; readonly verifying: boolean }
  | { readonly kind: 'ready'; readonly version: string }
  | { readonly kind: 'installing'; readonly version: string }
  | { readonly kind: 'failed'; readonly state: Failed }

export interface UpdateNoticeOwner {
  state(): DesktopUpdateState
  check(): Promise<DesktopUpdateState>
  download(version: string): Promise<DesktopUpdateState>
  install(version: string): Promise<DesktopUpdateState>
  messages(): DesktopMessages
  appVersion(): string
  dock(items: readonly DockNativeItem[]): void
  show(options: UpdateDialogOptions): Promise<{ response: number }>
  focus(): void
  cancel(): void
}

const LOOK = { icon: { lucide: 'download' }, color: '#3B6FD4', foreground: '#FFFFFF' } as const
const CLOSED = -1

function dockValue(notice: UpdateNotice): string {
  switch (notice.kind) {
    case 'checking':
    case 'installing': return '…'
    case 'current': return '✓'
    case 'downloading': return `${String(notice.percent)}%`
    case 'ready': return notice.version
    case 'failed': return '!'
  }
}

export class DesktopUpdateNotice {
  private notice: UpdateNotice | undefined
  private since = 0
  private attentionAt: number | undefined
  private card: symbol | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  private stopped = false
  private asking = false

  constructor(private readonly owner: UpdateNoticeOwner) {}

  get active(): boolean { return this.notice !== undefined }

  confirmedRestart(version: string | undefined): boolean {
    return this.notice?.kind === 'installing' && this.notice.version === version
  }

  start(): void {
    if (this.stopped) return
    const kind = this.notice?.kind
    if (kind !== undefined && kind !== 'current' && kind !== 'failed') { this.show(); return }
    const held = this.held(this.owner.state())
    if (held === undefined) { void this.check(); return }
    this.set(held)
    this.show()
  }

  async ask(options: UpdateDialogOptions): Promise<{ response: number }> {
    this.card = undefined
    this.asking = true
    const answer = await this.owner.show({ ...options, beside: UPDATE_ITEM }).finally(() => { this.asking = false })
    if (answer.response === 0 && this.notice?.kind === 'installing') this.open()
    return answer
  }

  observe(state: DesktopUpdateState): void {
    const { notice } = this
    if (notice === undefined) return
    if (state.phase === 'checking' || (state.phase === 'error' && state.failedOperation === 'configuration')) { this.dismiss(); return }
    if (state.phase === 'error' && state.failedOperation !== 'check') { this.fail({ ...state, phase: 'error' }); return }
    if (state.version === undefined) return
    if (state.phase === 'ready') this.ready(state.version, notice.kind !== 'installing')
    else if (state.phase === 'downloading' || state.phase === 'verifying') {
      const percent = Math.floor(state.percent ?? 0)
      const verifying = state.phase === 'verifying'
      if (notice.kind === 'downloading' && notice.percent === percent && notice.verifying === verifying) return
      this.set({ kind: 'downloading', version: state.version, percent, verifying })
    }
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.timer)
  }

  private async check(): Promise<void> {
    this.set({ kind: 'checking' })
    const state = await this.run('check', () => this.owner.check())
    if (state === undefined || this.stopped || this.notice?.kind !== 'checking') return
    if (state.phase === 'idle') {
      this.set({ kind: 'current' })
      this.open(true)
      this.timer = setTimeout(() => { this.dismiss() }, UP_TO_DATE_MS)
      return
    }
    if (state.version !== undefined && (state.phase === 'available' || (state.phase === 'error' && state.failedOperation === 'download'))) await this.download(state.version)
    else if (state.phase === 'ready') this.observe(state)
    else this.dismiss()
  }

  private held(state: DesktopUpdateState): UpdateNotice | undefined {
    const { version } = state
    if (version === undefined) return undefined
    if (state.phase === 'ready') return { kind: 'ready', version }
    if (state.phase === 'downloading' || state.phase === 'verifying') {
      return { kind: 'downloading', version, percent: Math.floor(state.percent ?? 0), verifying: state.phase === 'verifying' }
    }
    return state.phase === 'error' && state.failedOperation === 'install' ? { kind: 'failed', state: { ...state, phase: 'error' } } : undefined
  }

  private async download(version: string): Promise<void> {
    this.set({ kind: 'downloading', version, percent: 0, verifying: false })
    await this.settle(version, 'download', () => this.owner.download(version))
  }

  private async install(version: string): Promise<void> {
    this.set({ kind: 'installing', version })
    this.open()
    await this.settle(version, 'install', () => this.owner.install(version))
  }

  private async settle(version: string, operation: 'download' | 'install', work: () => Promise<DesktopUpdateState>): Promise<void> {
    const state = await this.run(operation, work)
    if (state === undefined) return
    this.observe(state)
    const { notice } = this
    if (operation === 'download' && notice?.kind === 'downloading' && notice.version === version) this.dismiss()
  }

  private async run(operation: 'check' | 'download' | 'install', work: () => Promise<DesktopUpdateState>): Promise<DesktopUpdateState | undefined> {
    try {
      const state = await work()
      if (operation !== 'check' || state.phase !== 'error' || state.failedOperation !== 'check') return state
      this.fail({ ...state, phase: 'error' })
    } catch (error) {
      console.error(error)
      this.fail({ phase: 'error', failedOperation: operation, message: error instanceof Error ? error.message : String(error),
        ...(this.notice !== undefined && 'version' in this.notice ? { version: this.notice.version } : {}) })
    }
    return undefined
  }

  private fail(state: Failed): void {
    const { notice } = this
    if (notice === undefined) return
    if (notice.kind === 'failed' && notice.state.message === state.message && notice.state.failedOperation === state.failedOperation) return
    this.attentionAt = Date.now()
    this.set({ kind: 'failed', state })
  }

  private ready(version: string, attention: boolean): void {
    if (this.notice?.kind === 'ready' && this.notice.version === version) return
    if (attention) this.attentionAt = Date.now()
    this.set({ kind: 'ready', version })
  }

  private retry({ failedOperation, version }: Failed): void {
    if (version !== undefined && failedOperation === 'download') void this.download(version)
    else if (version !== undefined && failedOperation === 'install') void this.install(version)
    else void this.check()
  }

  private set(notice: UpdateNotice): void {
    if (this.stopped) return
    clearTimeout(this.timer)
    if (this.notice === undefined) this.since = Date.now()
    if (notice.kind !== 'ready' && notice.kind !== 'failed') this.attentionAt = undefined
    this.notice = notice
    if (this.card !== undefined) this.open()
    else this.sync()
  }

  private dismiss(): void {
    clearTimeout(this.timer)
    this.notice = undefined
    this.attentionAt = undefined
    if (this.card !== undefined) {
      this.card = undefined
      this.owner.cancel()
    }
    this.sync()
  }

  private sync(): void {
    const { notice } = this
    this.owner.dock(notice === undefined || this.stopped ? [] : [{
      slug: UPDATE_ITEM, title: this.owner.messages().updatesItem, value: dockValue(notice), look: LOOK,
      minimisedAt: this.since, attentionAt: this.attentionAt,
      open: () => { this.show() },
    }])
  }

  private show(): void {
    if (this.card !== undefined || this.asking) this.owner.focus()
    else this.open()
  }

  private open(quiet = false): void {
    const { notice } = this
    if (notice === undefined || this.stopped) return
    const shown = this.card !== undefined
    const card = Symbol('card')
    this.card = card
    this.attentionAt = undefined
    this.sync()
    void this.owner.show({ ...this.content(notice), cancelId: CLOSED, beside: UPDATE_ITEM, quiet: quiet || shown }).then(({ response }) => {
      if (this.card !== card) return
      this.card = undefined
      if (response !== CLOSED) this.act(notice, response)
      else if (notice.kind === 'current') this.dismiss()
    }, (error: unknown) => {
      console.error(error)
      if (this.card === card) this.card = undefined
    })
  }

  private act(notice: UpdateNotice, button: number): void {
    if (button !== 0 || notice.kind === 'current') this.dismiss()
    else if (notice.kind === 'ready') void this.install(notice.version)
    else if (notice.kind === 'failed') this.retry(notice.state)
  }

  private content(notice: UpdateNotice): UpdateDialogOptions {
    const text = this.owner.messages()
    const title = text.updatesItem
    switch (notice.kind) {
      case 'checking': return { title, message: text.updateChecking, buttons: [] }
      case 'current': return { title, message: text.updateCurrent,
        detail: formatDesktopMessage(text.updateCurrentDetail, { version: this.owner.appVersion() }), buttons: [text.updateAcknowledge] }
      case 'downloading': return { title, message: notice.verifying ? text.updateVerifying : text.updateDownloadInProgress,
        detail: `berberine ${notice.version}`, progress: notice.percent, buttons: [] }
      case 'ready': return { title, message: formatDesktopMessage(text.updateDownloadedTitle, { version: notice.version }),
        detail: text.updateDownloadedDetail, buttons: [text.updateRestart, text.later] }
      case 'installing': return { title, message: text.updateInstalling, detail: `berberine ${notice.version}`, buttons: [] }
      case 'failed': return { title, message: desktopUpdateErrorSummary(notice.state, text),
        technicalDetails: notice.state.technicalDetails ?? notice.state.message ?? '', buttons: [text.updateTryAgain, text.later] }
    }
  }
}
