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
import { normalizeBinding, presentBinding, bindingKey, type NormalizedBinding } from '@deepseek-ai/dsh-client-shortcuts/protocol'
import type { GlobalShortcut } from 'electron'

/** The IPC message of the shortcuts, from the host and back, with the same `callId`. Same name as `@berberine/widget-main`. */
export const SHORTCUTS_MESSAGE = 'berberine-shortcuts'

/** The two shortcuts (`window_manager.shortcuts`). */
export const SHORTCUT_IDS = ['front', 'minimise'] as const
export type ShortcutId = typeof SHORTCUT_IDS[number]

/** The name of each shortcut in the section Shortcuts. */
export const SHORTCUT_NAMES: Readonly<Record<ShortcutId, string>> = { front: 'Bring all to front', minimise: 'Minimise all' }

/** The default keys that the operator chose on 2026-12-09: ⌃⌥⌘B and ⌃⌥⌘M. */
export const DEFAULT_KEYS: Readonly<Record<ShortcutId, string>> = {
  front: 'Control+Alt+Command+B',
  minimise: 'Control+Alt+Command+M',
}

/** A recording ends after this time with no key (`window_manager.provisional`). */
export const RECORD_LIMIT_MS = 30_000

/** A key press as the page records it: the physical code (`KeyboardEvent.code`) and the modifiers. */
export interface RecordedKey {
  readonly code: string
  readonly control: boolean
  readonly alt: boolean
  readonly shift: boolean
  readonly meta: boolean
}

/** The status of one shortcut (`window_manager.shortcuts.keys`). */
export type ShortcutStatus = 'on' | 'off' | 'in-use'

/** One row of the section Shortcuts. */
export interface ShortcutRow {
  readonly id: ShortcutId
  readonly name: string
  /** The accelerator of the key, or null when the shortcut has no key. */
  readonly accelerator: string | null
  /** The keycaps of the key, such as `['⌃', '⌥', '⌘', 'B']`. Empty when the shortcut has no key. */
  readonly keys: readonly string[]
  readonly status: ShortcutStatus
  /** True when the key is the default key. */
  readonly isDefault: boolean
}

/** The state of the shortcuts that each answer carries. */
export type ShortcutsState =
  | {
    readonly available: true
    readonly rows: readonly ShortcutRow[]
    /** The shortcut whose key the page records now, or null. */
    readonly recording: ShortcutId | null
    /** The path of the shortcut file. */
    readonly file: string
    /** Why the shortcut file does not parse. Each change then gives `bad-file`. */
    readonly fileError?: string
  }
  | { readonly available: false; readonly reason: 'platform' }

/** The code of a refusal (`window_manager.errors`). `write-failed`: the file did not change, and the key stays. */
export type ShortcutRefusal = 'needs-modifier' | 'bad-key' | 'same-key' | 'in-use' | 'bad-file' | 'platform' | 'write-failed'

/** The answer to the host. A refusal also carries the state, so the page shows the keys that stay. */
export type ShortcutsAnswer =
  | { readonly ok: true; readonly state: ShortcutsState }
  | { readonly ok: false; readonly code: ShortcutRefusal; readonly message: string; readonly state: ShortcutsState }

/** One request of the host. */
export type ShortcutsOp =
  | { readonly op: 'get' }
  | { readonly op: 'set'; readonly id: ShortcutId; readonly key: RecordedKey }
  | { readonly op: 'off'; readonly id: ShortcutId }
  | { readonly op: 'reset'; readonly id: ShortcutId }
  | { readonly op: 'record'; readonly id: ShortcutId }
  | { readonly op: 'stop-record' }

/** The request of the host, with its `callId`. */
export type ShortcutsRequest = ShortcutsOp & { readonly callId: number }

const isShortcutId = (value: unknown): value is ShortcutId => value === 'front' || value === 'minimise'

/** Parse a recorded key at the IPC boundary. */
function parseRecordedKey(value: unknown): RecordedKey | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { code, control, alt, shift, meta } = value as Record<string, unknown>
  if (typeof code !== 'string' || code.length === 0 || code.length > 32) return undefined
  if (typeof control !== 'boolean' || typeof alt !== 'boolean' || typeof shift !== 'boolean' || typeof meta !== 'boolean') return undefined
  return { code, control, alt, shift, meta }
}

/** The request of the host, parsed at the IPC boundary, or undefined for another message. */
export function parseShortcutsRequest(message: unknown): ShortcutsRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const value = message as Record<string, unknown>
  if (value.type !== SHORTCUTS_MESSAGE || typeof value.callId !== 'number' || !Number.isSafeInteger(value.callId)) return undefined
  const callId = value.callId
  switch (value.op) {
    case 'get': return { op: 'get', callId }
    case 'stop-record': return { op: 'stop-record', callId }
    case 'off':
    case 'reset':
    case 'record':
      return isShortcutId(value.id) ? { op: value.op, id: value.id, callId } : undefined
    case 'set': {
      const key = parseRecordedKey(value.key)
      return isShortcutId(value.id) && key !== undefined ? { op: 'set', id: value.id, key, callId } : undefined
    }
    default: return undefined
  }
}

/** A key that fails a rule of `window_manager.shortcuts.keys`. */
class KeyRefusal extends Error {
  constructor(readonly code: 'needs-modifier' | 'bad-key', message: string) { super(message) }
}

/**
 * Check a recorded key against the rules of `window_manager.shortcuts.keys` and normalize it. The key must be one
 * key that is not a modifier, of the codes that the DSH protocol knows, and not Escape, which stops a recording. It
 * must have ⌘ or ⌃, because macOS 15 refuses a global key with only ⌥ or ⇧.
 * @throws KeyRefusal - `bad-key` or `needs-modifier`.
 */
export function bindingOf(key: RecordedKey): NormalizedBinding {
  let binding: NormalizedBinding
  try {
    if (key.code === 'Escape') throw new Error('Escape stops a recording')
    binding = normalizeBinding({ code: key.code, modifiers: (['control', 'alt', 'shift', 'meta'] as const).filter(name => key[name]) }, 'macos')
  } catch {
    throw new KeyRefusal('bad-key', `${key.code} can not be a shortcut key: use a letter, a digit, a function key, an arrow, Space, or a punctuation key`)
  }
  if (!binding.modifiers.includes('control') && !binding.modifiers.includes('meta')) {
    throw new KeyRefusal('needs-modifier', 'a shortcut key needs ⌘ or ⌃: macOS refuses a global key with only ⌥ or ⇧')
  }
  return binding
}

/** The Electron accelerator of a binding, as `menuAccelerator` of `keyboard.ts` makes it from the ARIA text. */
export function acceleratorOf(binding: NormalizedBinding): string {
  const aria = presentBinding(binding, 'macos').aria
  if (aria === undefined) throw new Error('a two-key chord has no accelerator')
  return aria.replace('Meta+', 'Command+').replace(/Arrow(Up|Down|Left|Right)$/u, '$1')
}

const ACCELERATOR_MODIFIERS: Readonly<Record<string, NormalizedBinding['modifiers'][number]>> = {
  Control: 'control', Alt: 'alt', Shift: 'shift', Command: 'meta',
}
const ACCELERATOR_KEYS: Readonly<Record<string, string>> = {
  '/': 'Slash', ',': 'Comma', '.': 'Period', '\\': 'Backslash', '`': 'Backquote', '-': 'Minus', '=': 'Equal',
  '[': 'BracketLeft', ']': 'BracketRight', ';': 'Semicolon', '\'': 'Quote', Enter: 'Enter', Space: 'Space', Tab: 'Tab',
  Backspace: 'Backspace', Delete: 'Delete', Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight',
}

/**
 * Read an accelerator of the shortcut file back into a binding. The value must pass the same rules as a recorded key.
 * @returns the binding, or undefined for a value that this module does not write.
 */
export function parseAccelerator(text: string): NormalizedBinding | undefined {
  const parts = text.split('+')
  const keyName = parts.pop()
  if (keyName === undefined || keyName.length === 0) return undefined
  const modifiers = new Set<string>()
  for (const part of parts) {
    const modifier = ACCELERATOR_MODIFIERS[part]
    if (modifier === undefined || modifiers.has(modifier)) return undefined
    modifiers.add(modifier)
  }
  const code = /^[A-Z]$/u.test(keyName) ? `Key${keyName}` : /^[0-9]$/u.test(keyName) ? `Digit${keyName}`
    : /^F([1-9]|1[0-9]|2[0-4])$/u.test(keyName) ? keyName : ACCELERATOR_KEYS[keyName]
  if (code === undefined) return undefined
  try {
    const binding = bindingOf({ code, control: modifiers.has('control'), alt: modifiers.has('alt'), shift: modifiers.has('shift'), meta: modifiers.has('meta') })
    return acceleratorOf(binding) === text ? binding : undefined
  } catch {
    return undefined
  }
}

/** The stored value of one shortcut: an accelerator, null after Turn off, or undefined for the default key. */
type StoredKey = string | null | undefined

/** The parsed shortcut file: the field of each shortcut, and the other fields, which a write keeps. */
interface ShortcutFile {
  readonly keys: Readonly<Record<ShortcutId, StoredKey>>
  readonly rest: Readonly<Record<string, unknown>>
}

/**
 * Parse the text of the shortcut file. A missing file is an empty file. A value that this module does not write, or
 * the same key for both shortcuts, makes the file one that does not parse.
 * @returns the file, or the reason why it does not parse.
 */
export function parseShortcutFile(text: string | null): ShortcutFile | { readonly error: string } {
  if (text === null) return { keys: { front: undefined, minimise: undefined }, rest: {} }
  let value: unknown
  try { value = JSON.parse(text) } catch (error) {
    return { error: `the file is not JSON: ${error instanceof Error ? error.message : String(error)}` }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { error: 'the file is not a JSON object' }
  const { front, minimise, ...rest } = value as Record<string, unknown>
  const keys: Record<ShortcutId, StoredKey> = { front: undefined, minimise: undefined }
  const fields: Readonly<Record<ShortcutId, unknown>> = { front, minimise }
  for (const id of SHORTCUT_IDS) {
    const field = fields[id]
    if (field === undefined || field === null) { keys[id] = field; continue }
    if (typeof field !== 'string' || parseAccelerator(field) === undefined) return { error: `the field ${id} is not a shortcut key: ${JSON.stringify(field)}` }
    keys[id] = field
  }
  const effective = SHORTCUT_IDS.map(id => keys[id] === undefined ? DEFAULT_KEYS[id] : keys[id])
  if (effective[0] !== null && effective[0] === effective[1]) return { error: `both shortcuts have the key ${String(effective[0])}` }
  return { keys, rest }
}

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
  /** The shortcuts whose key did not register at the start. */
  private readonly inUse = new Set<ShortcutId>()
  private recording: { readonly id: ShortcutId; readonly timer: ReturnType<typeof setTimeout> } | undefined
  /** The requests of the host run one at a time, so the file and the keys change in their order. */
  private queue: Promise<unknown> = Promise.resolve()
  private stopped = false

  constructor(options: ShortcutsOptions) {
    this.options = options
    this.shortcut = options.shortcut
  }

  private get available(): boolean { return this.options.platform === 'darwin' }

  /** Read the file and register each key. Call it after the app is ready. A key that another app holds is `in-use`. */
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
        this.inUse.add(id)
        console.warn(`berberine-shortcuts: ${accelerator} of ${id} did not register; another app can hold it`)
      }
    }
  }

  /**
   * Run one request of the host. Requests run one at a time.
   * @param request - the parsed request.
   */
  answer(request: ShortcutsOp): Promise<ShortcutsAnswer> {
    const run = this.queue.then(() => this.run(request))
    this.queue = run.catch(() => undefined)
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
      return this.refuse('in-use', `another app holds ${labelOf(accelerator)}: choose another key`)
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
    this.inUse.delete(id)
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
      const accelerator = this.inUse.has(id) ? this.wanted(id) : this.registered[id]
      const status: ShortcutStatus = this.inUse.has(id) ? 'in-use' : accelerator === null ? 'off' : 'on'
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

/** The keycaps of an accelerator that this module wrote. */
function keysOf(accelerator: string): readonly string[] {
  const binding = parseAccelerator(accelerator)
  return binding === undefined ? [accelerator] : presentBinding(binding, 'macos').keys
}

function labelOf(accelerator: string): string {
  return keysOf(accelerator).join('')
}

function sameKey(a: string, b: string): boolean {
  const first = parseAccelerator(a)
  const second = parseAccelerator(b)
  return first !== undefined && second !== undefined ? bindingKey(first) === bindingKey(second) : a === b
}

/** The text of the shortcut file: the other fields, then the field of each shortcut that is not the default. */
function fileText(stored: Readonly<Record<ShortcutId, StoredKey>>, rest: Readonly<Record<string, unknown>>): string {
  const value: Record<string, unknown> = { ...rest }
  for (const id of SHORTCUT_IDS) if (stored[id] !== undefined) value[id] = stored[id]
  return `${JSON.stringify(value, null, 2)}\n`
}
