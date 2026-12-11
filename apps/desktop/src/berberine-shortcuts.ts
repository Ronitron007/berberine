/**
 * berberine shortcuts: the global keys Bring all to front and Minimise all of the widget windows
 * (`window_manager.shortcuts` in `docs/specs/window-manager.md`). Electron main owns the keys: only this module calls
 * `globalShortcut`. A key works while another app is in front, because a widget window and the panel do not keep the
 * focus. The operator changes a key in the section Shortcuts of the Settings tab of `main`. The page talks only to the
 * host, so the host passes each request to Electron main with the IPC message `berberine-shortcuts`, as it does for the
 * login item. Electron main keeps the keys in `<home>/berberine/shortcuts.json` and is its only writer
 * (`window_manager.shortcuts.file`). Only macOS registers keys.
 * @module berberine-shortcuts
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { NormalizedBinding } from '@deepseek-ai/dsh-client-shortcuts/protocol'
import type { BrowserWindow, GlobalShortcut } from 'electron'
import {
  acceleratorOf, bindingOf, DEFAULT_KEYS, fileText, KeyRefusal, keysOf, labelOf, parseShortcutFile, RECORD_LIMIT_MS, sameKey, SHORTCUT_IDS,
  SHORTCUT_NAMES, type ShortcutId, type ShortcutRefusal, type ShortcutRow, type ShortcutsAnswer, type ShortcutsOp, type ShortcutsState,
  type ShortcutStatus, type StoredKey,
} from './berberine-shortcut-keys.ts'

export {
  acceleratorOf, bindingOf, DEFAULT_KEYS, parseAccelerator, parseShortcutFile, parseShortcutsRequest, RECORD_LIMIT_MS, SHORTCUTS_MESSAGE,
  type ShortcutsAnswer, type ShortcutsOp, type ShortcutsRequest,
} from './berberine-shortcut-keys.ts'

/**
 * The shortcut file in the data home (`window_manager.shortcuts.file`): its path, a read of its text, and a write in one
 * rename. Electron main is its only writer.
 * @param home - the data home, as `resolveDshHome` gives it.
 */
export function shortcutFileStore(home: string): Pick<ShortcutsOptions, 'file' | 'read' | 'write'> {
  const file = join(home, 'berberine', 'shortcuts.json')
  return {
    file,
    read: () => {
      try { return readFileSync(file, 'utf8') } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw error
      }
    },
    write: text => writeFileAtomic(file, text, { mode: 0o600, dirMode: 0o700 }),
  }
}

/** The calls of `globalShortcut` that this module uses; a test passes a stub. */
export type ShortcutRegistry = Pick<GlobalShortcut, 'register' | 'unregister' | 'isRegistered' | 'setSuspended' | 'isSuspended'>

/** What the shortcuts need from Electron main. */
export interface ShortcutsOptions {
  readonly shortcut: ShortcutRegistry
  readonly platform: NodeJS.Platform
  /** The path of the shortcut file, for the section. */
  readonly file: string
  /** Read the shortcut file: its text, or null when it does not exist. */
  readonly read: () => string | null
  /** Replace the shortcut file in one rename. */
  readonly write: (text: string) => Promise<void>
  /** The function of each shortcut: the one that its key runs. */
  readonly actions: Readonly<Record<ShortcutId, () => void>>
}

/**
 * The global keys of the window manager. `start` reads the file and registers each key. `answer` runs one request of
 * the host, one at a time. `panelClosed` ends a recording, and `stop` unregisters each key at the quit of the app.
 */
export class DesktopShortcuts {
  /** `globalShortcut` of Electron. The smoke check `DSH_SMOKE_KEYS` reads it. */
  readonly shortcut: ShortcutRegistry
  private readonly options: ShortcutsOptions
  private stored: Record<ShortcutId, StoredKey> = { front: undefined, minimise: undefined }
  private rest: Readonly<Record<string, unknown>> = {}
  private fileError: string | undefined
  /** The registered accelerator of each shortcut, or null when it has none. */
  private readonly registered: Record<ShortcutId, string | null> = { front: null, minimise: null }
  /** The shortcuts whose stored key macOS refused at the start (`refused`). */
  private readonly refusedKeys = new Set<ShortcutId>()
  private recording: { readonly id: ShortcutId; readonly timer: ReturnType<typeof setTimeout> } | undefined
  /** The requests of the host run one at a time, so the file and the keys change in their order. */
  private queue: Promise<unknown> = Promise.resolve()
  private stopped = false

  constructor(options: ShortcutsOptions) {
    this.options = options
    this.shortcut = options.shortcut
  }

  private get available(): boolean { return this.options.platform === 'darwin' }

  /**
   * Read the file and register each key. Call it after the app is ready. A key that macOS refuses is `refused`. A key
   * that another app also uses still registers, and both apps get each press (`window_manager.shortcuts.keys`).
   */
  start(): void {
    if (!this.available || this.stopped) return
    let text: string | null
    try { text = this.options.read() } catch (error) {
      text = null
      this.fileError = `the file can not be read: ${error instanceof Error ? error.message : String(error)}`
    }
    const file = this.fileError === undefined ? parseShortcutFile(text) : { error: this.fileError }
    if ('error' in file) {
      // A file that does not parse stays as it is, and the default keys register (`window_manager.shortcuts.file`).
      this.fileError = file.error
      console.warn(`berberine-shortcuts: ${this.options.file}: ${file.error}; the default keys register`)
    } else {
      this.stored = { ...file.keys }
      this.rest = file.rest
    }
    for (const id of SHORTCUT_IDS) {
      const accelerator = this.wanted(id)
      if (accelerator === null) continue
      if (this.register(id, accelerator)) this.registered[id] = accelerator
      else {
        this.refusedKeys.add(id)
        console.warn(`berberine-shortcuts: macOS refused ${accelerator} of ${id}`)
      }
    }
  }

  /**
   * Run one request of the host. Requests run one at a time.
   * @param request - the parsed request.
   */
  answer(request: ShortcutsOp): Promise<ShortcutsAnswer> {
    const run = this.queue.then(() => this.run(request))
    this.queue = run.catch(() => undefined) // ignore-error: the caller of answer gets the failure; the queue only keeps the order
    return run
  }

  /** The panel closed, or its page ended: a recording ends (`window_manager.shortcuts.change`). */
  panelClosed(): void {
    this.endRecording()
  }

  /** Unregister each key at the quit of the app. */
  stop(): void {
    this.stopped = true
    this.endRecording()
    for (const id of SHORTCUT_IDS) {
      const accelerator = this.registered[id]
      if (accelerator !== null) this.shortcut.unregister(accelerator)
      this.registered[id] = null
    }
  }

  /** The function of a shortcut: the one that its key runs. The smoke check `DSH_SMOKE_KEYS` calls it. */
  trigger(id: ShortcutId): void {
    try { this.options.actions[id]() } catch (error) {
      console.warn(`berberine-shortcuts: ${SHORTCUT_NAMES[id]} failed`, error)
    }
  }

  private async run(request: ShortcutsOp): Promise<ShortcutsAnswer> {
    if (!this.available) return this.refuse('platform', 'the shortcuts need macOS')
    switch (request.op) {
      case 'get': return { ok: true, state: this.state() }
      case 'record': return this.record(request.id)
      case 'stop-record':
        this.endRecording()
        return { ok: true, state: this.state() }
      case 'set': {
        this.endRecording()
        let binding: NormalizedBinding
        try { binding = bindingOf(request.key) } catch (error) {
          if (error instanceof KeyRefusal) return this.refuse(error.code, error.message)
          throw error
        }
        return this.change(request.id, acceleratorOf(binding))
      }
      case 'off':
        this.endRecording()
        return this.change(request.id, null)
      case 'reset':
        this.endRecording()
        return this.change(request.id, undefined)
    }
  }

  /** Start a recording: each key stops, so a press of a current key goes to the page and its action does not run. */
  private record(id: ShortcutId): ShortcutsAnswer {
    if (this.fileError !== undefined) return this.refuse('bad-file', this.badFileText())
    this.endRecording()
    this.shortcut.setSuspended(true)
    const timer = setTimeout(() => { if (this.recording?.timer === timer) this.endRecording() }, RECORD_LIMIT_MS)
    this.recording = { id, timer }
    return { ok: true, state: this.state() }
  }

  private endRecording(): void {
    if (this.recording === undefined) return
    clearTimeout(this.recording.timer)
    this.recording = undefined
    this.shortcut.setSuspended(false)
  }

  /**
   * Change the stored key of one shortcut: an accelerator, null for Turn off, or undefined for Reset. The new key
   * registers first. When it does not register, the old key stays. After the write of the file, the old key goes.
   * When the write fails, the old key comes back.
   */
  private async change(id: ShortcutId, next: StoredKey): Promise<ShortcutsAnswer> {
    if (this.fileError !== undefined) return this.refuse('bad-file', this.badFileText())
    const accelerator = next === undefined ? DEFAULT_KEYS[id] : next
    const other = SHORTCUT_IDS.find(value => value !== id) ?? id
    const otherKey = this.wanted(other)
    if (accelerator !== null && otherKey !== null && sameKey(accelerator, otherKey)) {
      return this.refuse('same-key', `${labelOf(accelerator)} is the key of ${SHORTCUT_NAMES[other]}`)
    }
    const old = this.registered[id]
    const fresh = accelerator !== null && accelerator !== old
    if (fresh && !this.register(id, accelerator)) {
      return this.refuse('refused', `macOS refused ${labelOf(accelerator)}: choose another key`)
    }
    const stored = { ...this.stored, [id]: next }
    try {
      await this.options.write(fileText(stored, this.rest))
    } catch (error) {
      if (fresh) this.shortcut.unregister(accelerator)
      return this.refuse('write-failed', `the shortcut file did not change: ${error instanceof Error ? error.message : String(error)}`)
    }
    this.stored = stored
    if (old !== null && old !== accelerator) this.shortcut.unregister(old)
    this.registered[id] = accelerator
    this.refusedKeys.delete(id)
    return { ok: true, state: this.state() }
  }

  /** The key that a shortcut must have: the stored key, or the default key. Null after Turn off. */
  private wanted(id: ShortcutId): string | null {
    const stored = this.stored[id]
    return stored === undefined ? DEFAULT_KEYS[id] : stored
  }

  private register(id: ShortcutId, accelerator: string): boolean {
    try {
      return this.shortcut.register(accelerator, () => { this.trigger(id) })
    } catch (error) {
      console.warn(`berberine-shortcuts: register ${accelerator} threw`, error)
      return false
    }
  }

  private badFileText(): string {
    return `${this.options.file} does not parse (${this.fileError ?? 'unknown'}): fix or delete the file, then restart berberine`
  }

  private refuse(code: ShortcutRefusal, message: string): ShortcutsAnswer {
    return { ok: false, code, message, state: this.state() }
  }

  private state(): ShortcutsState {
    if (!this.available) return { available: false, reason: 'platform' }
    const rows = SHORTCUT_IDS.map((id): ShortcutRow => {
      const accelerator = this.refusedKeys.has(id) ? this.wanted(id) : this.registered[id]
      const status: ShortcutStatus = this.refusedKeys.has(id) ? 'refused' : accelerator === null ? 'off' : 'on'
      return {
        id,
        name: SHORTCUT_NAMES[id],
        accelerator,
        keys: accelerator === null ? [] : keysOf(accelerator),
        status,
        isDefault: accelerator === DEFAULT_KEYS[id],
      }
    })
    return {
      available: true,
      rows,
      recording: this.recording?.id ?? null,
      file: this.options.file,
      ...this.fileError === undefined ? {} : { fileError: this.fileError },
    }
  }
}

/** One widget window as the two shortcuts see it (`window_manager.shortcuts`). */
export interface ShortcutWindow {
  readonly slug: string
  /** The shown state that the Host gave (`main_widget.window_state`). */
  readonly shown: boolean
  /** True while the window is a chip (`window_manager.pill`). */
  readonly minimised: boolean
  readonly window: Pick<BrowserWindow, 'isDestroyed' | 'isVisible' | 'showInactive'>
}

/** The widget windows and the Minimise of their header, as `DesktopWidgetWindows.shortcutWindows` gives them. */
export interface ShortcutWindows {
  readonly windows: readonly ShortcutWindow[]
  /** Minimise of the header: the window becomes a chip, as an operator choice. */
  readonly minimise: (slug: string) => void
}

/** The windows that a shortcut acts on: each shown window that is not minimised. */
function openWindows(windows: readonly ShortcutWindow[]): ShortcutWindow[] {
  return windows.filter(item => item.shown && !item.minimised && !item.window.isDestroyed())
}

/**
 * Minimise all (`window_manager.shortcuts.minimise`): Minimise of the header for each shown window that is not
 * minimised. A hidden window stays hidden and does not get the minimised state.
 */
export function minimiseAll({ windows, minimise }: ShortcutWindows): void {
  for (const item of openWindows(windows)) minimise(item.slug)
}

/**
 * Bring all to front (`window_manager.shortcuts.front`): each shown window that is not minimised comes in front of the
 * windows of the other apps, and the app in front keeps the focus. A window whose page did not load yet is not
 * visible, and it shows when its load ends, as before. It writes no window data.
 */
export function bringAllToFront({ windows }: ShortcutWindows): void {
  // showInactive orders a visible window to the front of its level with no activation of the app.
  for (const item of openWindows(windows)) if (item.window.isVisible()) item.window.showInactive()
}
