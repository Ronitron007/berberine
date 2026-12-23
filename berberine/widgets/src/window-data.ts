/**
 * The whole window data of one slug, as the frames of the events route, the queries of `main`, and `window_get` give it
 * (`window_manager.data`), and the text of a chip value (`dock.terms`). Pure functions: the runtime in
 * `index.ts` gives them the stored record and the live definition.
 * @module @berberine/widgets/window-data
 */
import { attentionOf, dockChange } from './attention.ts'
import { resolveLook, type LookFields } from './look.ts'
import type { WindowAgentDefaults, WindowCaller, WindowChange, WindowChip, WindowChoice, WindowData, WindowRecord } from './index.ts'

/** The longest text of a chip value, in characters. */
const CHIP_VALUE_MAX = 64

/**
 * window_manager.data: the whole window data of `slug` from `record`. A field that the record does not have takes the
 * agent default of the live registration, else the defaults of a slug with no definition. Thus the frames of a new
 * widget give its agent defaults before their write lands.
 *
 * dock.look.record: the look is the operator choice in the record, else the value of the live definition, else the
 * default look of the title and the slug ({@link resolveLook}).
 *
 * dock.attention: `attention` and `attentionAt` are present only while the dock item of the slug has its dot.
 * @param defaults - the window fields of the live definition, or the defaults when the slug is not live.
 * @param title - the title of the live definition, or the slug when the slug is not live.
 */
export function windowDataOf(slug: string, record: WindowRecord | undefined, defaults: WindowAgentDefaults & LookFields, title: string): WindowData {
  return {
    layer: record?.layer ?? defaults.layer,
    locked: record?.locked ?? false,
    ...(record?.x === undefined || record.y === undefined ? {} : { x: record.x, y: record.y }),
    width: record?.width ?? defaults.width,
    height: record?.height ?? defaults.height,
    resizable: record?.resizable ?? defaults.resizable,
    minimised: record?.minimised ?? false,
    ...(record?.minimisedAt === undefined ? {} : { minimisedAt: record.minimisedAt }),
    ...attentionOf(record),
    chosen: [...(record?.chosen ?? [])],
    look: resolveLook(lookChoices(record), defaults, title, slug),
  }
}

/**
 * The next window record after a change that the runtime accepted (`window_manager.route`, `window_manager.agent_choices`).
 * Each field of an operator change goes into `chosen`, and each field of an agent change leaves it. `reset` deletes the
 * position and its choice.
 * @param choices - the fields of an operator choice, in the order of `chosen` (`WINDOW_CHOICES`).
 */
export function changedRecord(current: WindowRecord | undefined, change: WindowChange, by: WindowCaller, choices: readonly WindowChoice[]): WindowRecord {
  const next: WindowRecord = { ...current, updatedAt: Date.now() }
  if (change.layer !== undefined) next.layer = change.layer
  if (change.locked !== undefined) next.locked = change.locked
  if (change.minimised !== undefined) next.minimised = change.minimised
  dockChange(next, change)
  if (change.x !== undefined && change.y !== undefined) {
    next.x = change.x
    next.y = change.y
  }
  if (change.width !== undefined && change.height !== undefined) {
    next.width = change.width
    next.height = change.height
  }
  const chosen = new Set<WindowChoice>(current?.chosen ?? [])
  // The parse sets only the fields that the change names, and it refuses `icon` and `color` (dock.look.record).
  for (const field of choices.filter((name) => name in change)) {
    if (by === 'operator') chosen.add(field)
    else chosen.delete(field)
  }
  if (change.reset === true) {
    delete next.x
    delete next.y
    chosen.delete('x')
    chosen.delete('y')
  }
  next.chosen = choices.filter((field) => chosen.has(field))
  return next
}

/** The look choices of the operator in `record`: the record keeps no value of the definition (`dock.look.record`). */
function lookChoices(record: WindowRecord | undefined): LookFields {
  return { ...(record?.icon === undefined ? {} : { icon: record.icon }), ...(record?.color === undefined ? {} : { color: record.color }) }
}

/**
 * The text of the chip value (`dock.terms`): a string as it is, a number or a boolean as text, another value as
 * JSON. No value gives undefined, so the dock item shows only the title. The text is at most {@link CHIP_VALUE_MAX} characters.
 */
export function chipText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  let text: string | undefined
  if (typeof value === 'string') text = value
  else if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') text = String(value)
  else {
    try { text = JSON.stringify(value) } catch { text = undefined }
  }
  return text === undefined ? undefined : text.length > CHIP_VALUE_MAX ? `${text.slice(0, CHIP_VALUE_MAX - 1)}…` : text
}

/**
 * dock.terms: the chip value of a slug: the title, and the live value of the state key that `window.chip` of the
 * definition names. A state that can not be read gives the title only.
 * @param key - the key that `window.chip` names, or undefined with no `window.chip`.
 * @param read - reads the state data from memory: the stored state, else the initial state.
 */
export function chipOfState(title: string, key: string | undefined, read: () => unknown): WindowChip {
  if (key === undefined) return { title }
  let data: unknown
  try {
    data = read()
  } catch {
    data = undefined
  }
  const value = typeof data === 'object' && data !== null && !Array.isArray(data) ? chipText((data as Record<string, unknown>)[key]) : undefined
  return value === undefined ? { title } : { title, value }
}
