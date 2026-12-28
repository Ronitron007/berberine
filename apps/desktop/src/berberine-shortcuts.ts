import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import type { BrowserWindow, GlobalShortcut } from 'electron'
import {
  acceleratorFor, clashOf, DEFAULT_KEYS, fileText, globalKeysOf, KeyRefusal, keysOf, labelOf, openSwitcherKeysOf, parseShortcutFile,
  RECORD_LIMIT_MS, SHORTCUT_IDS, SHORTCUT_NAMES, wantedKey, type KeyAction, type ShortcutId, type ShortcutRefusal, type ShortcutRow,
  type ShortcutsAnswer, type ShortcutsOp, type ShortcutsState, type ShortcutStatus, type StoredKey,
} from './berberine-shortcut-keys.ts'

export {
  acceleratorOf, bindingOf, DEFAULT_KEYS, parseAccelerator, parseShortcutFile, parseShortcutsRequest, RECORD_LIMIT_MS, SHORTCUTS_MESSAGE,
  type ShortcutsAnswer, type ShortcutsOp, type ShortcutsRequest,
} from './berberine-shortcut-keys.ts'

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

export type ShortcutRegistry = Pick<GlobalShortcut, 'register' | 'unregister' | 'isRegistered' | 'setSuspended' | 'isSuspended'>

export interface ShortcutsOptions {
  readonly shortcut: ShortcutRegistry
  readonly platform: NodeJS.Platform
  readonly file: string
  readonly read: () => string | null
  readonly write: (text: string) => Promise<void>
  readonly actions: Readonly<Record<KeyAction, () => void>>
}

export class DesktopShortcuts {
  readonly shortcut: ShortcutRegistry
  private readonly options: ShortcutsOptions
  private stored: Record<ShortcutId, StoredKey> = { front: undefined, minimise: undefined, switcher: undefined }
  private rest: Readonly<Record<string, unknown>> = {}
  private fileError: string | undefined
  private readonly registered: Record<ShortcutId, string | null> = { front: null, minimise: null, switcher: null }
  private readonly refusedKeys = new Set<ShortcutId>()
  private openKeys: ReturnType<typeof openSwitcherKeysOf> = []
  private changing = false
  private recording: { readonly id: ShortcutId; readonly timer: ReturnType<typeof setTimeout> } | undefined
  private queue: Promise<unknown> = Promise.resolve()
  private stopped = false

  constructor(options: ShortcutsOptions) {
    this.options = options
    this.shortcut = options.shortcut
  }

  private get available(): boolean { return this.options.platform === 'darwin' }

  start(): void {
    if (!this.available || this.stopped) return
    let text: string | null
    try { text = this.options.read() } catch (error) {
      text = null
      this.fileError = `the file can not be read: ${error instanceof Error ? error.message : String(error)}`
    }
    const file = this.fileError === undefined ? parseShortcutFile(text) : { error: this.fileError }
    if ('error' in file) {
      this.fileError = file.error
      console.warn(`berberine-shortcuts: ${this.options.file}: ${file.error}; the default keys register`)
    } else {
      this.stored = { ...file.keys }
      this.rest = file.rest
    }
    for (const id of SHORTCUT_IDS) {
      const accelerator = wantedKey(this.stored, id)
      if (accelerator !== null) this.claim(id, accelerator)
    }
  }

  holdForSwitcher(on: boolean): void {
    if (on) this.takeOpenKeys()
    else this.giveOpenKeysBack()
  }

  answer(request: ShortcutsOp): Promise<ShortcutsAnswer> {
    const run = this.queue.then(() => this.run(request))
    this.queue = run.catch(() => undefined) // ignore-error: the caller of answer gets the failure; the queue only keeps the order
    return run
  }

  panelClosed(): void {
    this.endRecording()
  }

  stop(): void {
    this.stopped = true
    this.endRecording()
    this.giveOpenKeysBack()
    for (const id of SHORTCUT_IDS) {
      const accelerator = this.registered[id]
      if (accelerator !== null) this.unregister(id, accelerator)
      this.registered[id] = null
    }
  }

  trigger(action: KeyAction): void {
    try { this.options.actions[action]() } catch (error) {
      console.warn(`berberine-shortcuts: the action ${action} failed`, error)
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
        let accelerator: string
        try { accelerator = acceleratorFor(request.id, request.key) } catch (error) {
          if (error instanceof KeyRefusal) return this.refuse(error.code, error.message)
          throw error
        }
        return this.change(request.id, accelerator)
      }
      case 'off':
        this.endRecording()
        return this.change(request.id, null)
      case 'reset':
        this.endRecording()
        return this.change(request.id, undefined)
    }
  }

  private record(id: ShortcutId): ShortcutsAnswer {
    if (this.fileError !== undefined) return this.refuse('bad-file', this.badFileText())
    this.endRecording()
    this.giveOpenKeysBack()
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

  private takeOpenKeys(): void {
    const { switcher } = this.registered
    if (switcher === null || this.changing || this.openKeys.length > 0 || this.shortcut.isSuspended()) return
    for (const id of SHORTCUT_IDS) {
      const accelerator = this.registered[id]
      if (accelerator !== null) this.unregister(id, accelerator)
    }
    this.openKeys = openSwitcherKeysOf(switcher)
    for (const key of this.openKeys) {
      if (!this.registerCallback(key.accelerator, () => { this.trigger(key.action) })) {
        console.warn(`berberine-shortcuts: macOS refused ${key.accelerator} of the open switcher`)
      }
    }
  }

  private giveOpenKeysBack(): void {
    if (this.openKeys.length === 0) return
    for (const key of this.openKeys) this.shortcut.unregister(key.accelerator)
    this.openKeys = []
    for (const id of SHORTCUT_IDS) {
      const accelerator = this.registered[id]
      if (accelerator !== null && !this.shortcut.isRegistered(accelerator)) this.claim(id, accelerator)
    }
  }

  private claim(id: ShortcutId, accelerator: string): void {
    if (this.register(id, accelerator)) {
      this.registered[id] = accelerator
      return
    }
    this.registered[id] = null
    this.refusedKeys.add(id)
    console.warn(`berberine-shortcuts: macOS refused ${accelerator} of ${id}`)
  }

  private async change(id: ShortcutId, next: StoredKey): Promise<ShortcutsAnswer> {
    if (this.fileError !== undefined) return this.refuse('bad-file', this.badFileText())
    const accelerator = next === undefined ? DEFAULT_KEYS[id] : next
    const clash = accelerator === null ? undefined : clashOf(this.stored, id, accelerator)
    if (clash !== undefined) return this.refuse('same-key', `${labelOf(clash.accelerator)} is a key of ${SHORTCUT_NAMES[clash.other]}`)
    this.giveOpenKeysBack()
    this.changing = true
    try { return await this.swap(id, next, accelerator) } finally { this.changing = false }
  }

  private async swap(id: ShortcutId, next: StoredKey, accelerator: string | null): Promise<ShortcutsAnswer> {
    const old = this.registered[id]
    const fresh = accelerator !== null && accelerator !== old
    if (fresh && !this.register(id, accelerator)) {
      return this.refuse('refused', `macOS refused ${labelOf(accelerator)}: choose another key`)
    }
    const stored = { ...this.stored, [id]: next }
    try {
      await this.options.write(fileText(stored, this.rest))
    } catch (error) {
      if (fresh) this.unregister(id, accelerator)
      return this.refuse('write-failed', `the shortcut file did not change: ${error instanceof Error ? error.message : String(error)}`)
    }
    this.stored = stored
    if (old !== null && old !== accelerator) this.unregister(id, old)
    this.registered[id] = accelerator
    this.refusedKeys.delete(id)
    return { ok: true, state: this.state() }
  }

  private register(id: ShortcutId, accelerator: string): boolean {
    const done: string[] = []
    for (const key of globalKeysOf(id, accelerator)) {
      if (!this.registerCallback(key.accelerator, () => { this.trigger(key.action) })) {
        for (const item of done) this.shortcut.unregister(item)
        return false
      }
      done.push(key.accelerator)
    }
    return true
  }

  private unregister(id: ShortcutId, accelerator: string): void {
    for (const key of globalKeysOf(id, accelerator)) this.shortcut.unregister(key.accelerator)
  }

  private registerCallback(accelerator: string, callback: () => void): boolean {
    try {
      return this.shortcut.register(accelerator, callback)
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
      const accelerator = this.refusedKeys.has(id) ? wantedKey(this.stored, id) : this.registered[id]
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

export interface ShortcutWindow {
  readonly slug: string
  readonly minimised: boolean
  readonly window: Pick<BrowserWindow, 'isDestroyed' | 'isVisible' | 'showInactive'>
}

export interface ShortcutWindows {
  readonly windows: readonly ShortcutWindow[]
  readonly minimise: (slug: string) => void
}

function openWindows(windows: readonly ShortcutWindow[]): ShortcutWindow[] {
  return windows.filter(item => !item.minimised && !item.window.isDestroyed())
}

export function minimiseAll({ windows, minimise }: ShortcutWindows): void {
  for (const item of openWindows(windows)) minimise(item.slug)
}

export function bringAllToFront({ windows }: ShortcutWindows): void {
  for (const item of openWindows(windows)) if (item.window.isVisible()) item.window.showInactive()
}
