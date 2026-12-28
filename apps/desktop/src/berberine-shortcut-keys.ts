import { normalizeBinding, presentBinding, bindingKey, type NormalizedBinding } from '@deepseek-ai/dsh-client-shortcuts/protocol'

export const SHORTCUTS_MESSAGE = 'berberine-shortcuts'

export const SHORTCUT_IDS = ['front', 'minimise', 'switcher'] as const
export type ShortcutId = typeof SHORTCUT_IDS[number]

export const SHORTCUT_NAMES: Readonly<Record<ShortcutId, string>> = {
  front: 'Bring all to front', minimise: 'Minimise all', switcher: 'Switch widgets',
}

export const DEFAULT_KEYS: Readonly<Record<ShortcutId, string>> = {
  front: 'Control+Alt+Command+B',
  minimise: 'Control+Alt+Command+M',
  switcher: 'Control+Alt+Right',
}

export type KeyAction = 'front' | 'minimise' | 'next' | 'back'

export function globalKeysOf(id: ShortcutId, accelerator: string): readonly { readonly accelerator: string; readonly action: KeyAction }[] {
  if (id !== 'switcher') return [{ accelerator, action: id }]
  return [{ accelerator, action: 'next' }, { accelerator: accelerator.replace(/Right$/u, 'Left'), action: 'back' }]
}

export function openSwitcherKeysOf(accelerator: string): ReturnType<typeof globalKeysOf> {
  return [{ accelerator: accelerator.replace(/Right$/u, 'Down'), action: 'next' }, { accelerator: accelerator.replace(/Right$/u, 'Up'), action: 'back' }]
}

export const RECORD_LIMIT_MS = 30_000

export interface RecordedKey {
  readonly code: string
  readonly control: boolean
  readonly alt: boolean
  readonly shift: boolean
  readonly meta: boolean
}

export type ShortcutStatus = 'on' | 'off' | 'refused'

export interface ShortcutRow {
  readonly id: ShortcutId
  readonly name: string
  readonly accelerator: string | null
  readonly keys: readonly string[]
  readonly status: ShortcutStatus
  readonly isDefault: boolean
}

export type ShortcutsState =
  | {
    readonly available: true
    readonly rows: readonly ShortcutRow[]
    readonly recording: ShortcutId | null
    readonly file: string
    readonly fileError?: string
  }
  | { readonly available: false; readonly reason: 'platform' }

export type ShortcutRefusal = 'needs-modifier' | 'needs-right-arrow' | 'bad-key' | 'same-key' | 'refused' | 'bad-file' | 'platform' | 'write-failed'

export type ShortcutsAnswer =
  | { readonly ok: true; readonly state: ShortcutsState }
  | { readonly ok: false; readonly code: ShortcutRefusal; readonly message: string; readonly state: ShortcutsState }

export type ShortcutsOp =
  | { readonly op: 'get' }
  | { readonly op: 'set'; readonly id: ShortcutId; readonly key: RecordedKey }
  | { readonly op: 'off'; readonly id: ShortcutId }
  | { readonly op: 'reset'; readonly id: ShortcutId }
  | { readonly op: 'record'; readonly id: ShortcutId }
  | { readonly op: 'stop-record' }

export type ShortcutsRequest = ShortcutsOp & { readonly callId: number }

const isShortcutId = (value: unknown): value is ShortcutId => SHORTCUT_IDS.some(id => id === value)

function parseRecordedKey(value: unknown): RecordedKey | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { code, control, alt, shift, meta } = value as Record<string, unknown>
  if (typeof code !== 'string' || code.length === 0 || code.length > 32) return undefined
  if (typeof control !== 'boolean' || typeof alt !== 'boolean' || typeof shift !== 'boolean' || typeof meta !== 'boolean') return undefined
  return { code, control, alt, shift, meta }
}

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

export class KeyRefusal extends Error {
  constructor(readonly code: 'needs-modifier' | 'needs-right-arrow' | 'bad-key', message: string) { super(message) }
}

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

export function acceleratorFor(id: ShortcutId, key: RecordedKey): string {
  const binding = bindingOf(key)
  if (id === 'switcher' && key.code !== 'ArrowRight') {
    throw new KeyRefusal('needs-right-arrow', 'Switch widgets needs the arrow key →: press the new modifiers with →. The same modifiers with ← go back')
  }
  return acceleratorOf(binding)
}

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

export type StoredKey = string | null | undefined

interface ShortcutFile {
  readonly keys: Readonly<Record<ShortcutId, StoredKey>>
  readonly rest: Readonly<Record<string, unknown>>
}

export function parseShortcutFile(text: string | null): ShortcutFile | { readonly error: string } {
  if (text === null) return { keys: { front: undefined, minimise: undefined, switcher: undefined }, rest: {} }
  let value: unknown
  try { value = JSON.parse(text) } catch (error) {
    return { error: `the file is not JSON: ${error instanceof Error ? error.message : String(error)}` }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { error: 'the file is not a JSON object' }
  const { front, minimise, switcher, ...rest } = value as Record<string, unknown>
  const keys: Record<ShortcutId, StoredKey> = { front: undefined, minimise: undefined, switcher: undefined }
  const fields: Readonly<Record<ShortcutId, unknown>> = { front, minimise, switcher }
  for (const id of SHORTCUT_IDS) {
    const field = fields[id]
    if (field === undefined || field === null) { keys[id] = field; continue }
    if (typeof field !== 'string' || parseAccelerator(field) === undefined || (id === 'switcher' && !field.endsWith('+Right'))) return { error: `the field ${id} is not a shortcut key: ${JSON.stringify(field)}` }
    keys[id] = field
  }
  const ids = SHORTCUT_IDS.filter(id => id !== 'switcher' || keys.switcher !== undefined)
  for (const [index, id] of ids.entries()) {
    const key = wantedKey(keys, id)
    const clash = key === null ? undefined : clashOf(keys, id, key, ids.slice(0, index))
    if (clash !== undefined) return { error: `two shortcuts have the key ${clash.accelerator}` }
  }
  return { keys, rest }
}

export function wantedKey(keys: Readonly<Record<ShortcutId, StoredKey>>, id: ShortcutId): string | null {
  const stored = keys[id]
  return stored === undefined ? DEFAULT_KEYS[id] : stored
}

export function clashOf(
  keys: Readonly<Record<ShortcutId, StoredKey>>, id: ShortcutId, accelerator: string, others: readonly ShortcutId[] = SHORTCUT_IDS,
): { readonly accelerator: string; readonly other: ShortcutId } | undefined {
  const own = globalKeysOf(id, accelerator)
  for (const other of others) {
    const key = wantedKey(keys, other)
    if (other === id || key === null) continue
    const shared = globalKeysOf(other, key).find(item => own.some(mine => sameKey(mine.accelerator, item.accelerator)))
    if (shared !== undefined) return { accelerator: shared.accelerator, other }
  }
  return undefined
}

export function keysOf(accelerator: string): readonly string[] {
  const binding = parseAccelerator(accelerator)
  return binding === undefined ? [accelerator] : presentBinding(binding, 'macos').keys
}

export function labelOf(accelerator: string): string {
  return keysOf(accelerator).join('')
}

export function sameKey(a: string, b: string): boolean {
  const first = parseAccelerator(a)
  const second = parseAccelerator(b)
  return first !== undefined && second !== undefined ? bindingKey(first) === bindingKey(second) : a === b
}

export function fileText(stored: Readonly<Record<ShortcutId, StoredKey>>, rest: Readonly<Record<string, unknown>>): string {
  const value: Record<string, unknown> = { ...rest }
  for (const id of SHORTCUT_IDS) if (stored[id] !== undefined) value[id] = stored[id]
  return `${JSON.stringify(value, null, 2)}\n`
}
