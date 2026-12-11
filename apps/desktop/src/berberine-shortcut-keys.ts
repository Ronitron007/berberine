/**
 * berberine shortcut keys: the IPC protocol of the section Shortcuts, the rules of a shortcut key, and the shortcut
 * file (`window_manager.shortcuts` in `docs/specs/window-manager.md`). `berberine-shortcuts.ts` registers the keys.
 * @module berberine-shortcut-keys
 */
import { normalizeBinding, presentBinding, bindingKey, type NormalizedBinding } from '@deepseek-ai/dsh-client-shortcuts/protocol'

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
export type ShortcutStatus = 'on' | 'off' | 'refused'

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
export type ShortcutRefusal = 'needs-modifier' | 'bad-key' | 'same-key' | 'refused' | 'bad-file' | 'platform' | 'write-failed'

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
export class KeyRefusal extends Error {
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
export type StoredKey = string | null | undefined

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

/** The keycaps of an accelerator that this module wrote. */
export function keysOf(accelerator: string): readonly string[] {
  const binding = parseAccelerator(accelerator)
  return binding === undefined ? [accelerator] : presentBinding(binding, 'macos').keys
}

/** The keycaps of an accelerator as one label, such as ⌃⌥⌘M. */
export function labelOf(accelerator: string): string {
  return keysOf(accelerator).join('')
}

/** True when two accelerators name the same key. */
export function sameKey(a: string, b: string): boolean {
  const first = parseAccelerator(a)
  const second = parseAccelerator(b)
  return first !== undefined && second !== undefined ? bindingKey(first) === bindingKey(second) : a === b
}

/** The text of the shortcut file: the other fields, then the field of each shortcut that is not the default. */
export function fileText(stored: Readonly<Record<ShortcutId, StoredKey>>, rest: Readonly<Record<string, unknown>>): string {
  const value: Record<string, unknown> = { ...rest }
  for (const id of SHORTCUT_IDS) if (stored[id] !== undefined) value[id] = stored[id]
  return `${JSON.stringify(value, null, 2)}\n`
}
