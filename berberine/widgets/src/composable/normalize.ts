/**
 * The normalizer of slot state (composable slot, unit `slot.host`, spec S10, plan delta D3). The prototype stored one flat
 * slot. The contract stores slots by id, and a widget-level `valuesRev`. Each slot action reads the state through
 * {@link normalize}, so the first read already gives the nested state, and the first write of a slot action stores it in
 * one write. Nested input comes back as it is, by reference, so a second pass changes nothing.
 * @module @berberine/widgets/composable/normalize
 */
import { renameToggle } from './rename.ts'
import type { Check, Drawing, FlatState, SlotState } from './types.ts'

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** True for the nested state of the contract. */
export const isNested = (state: unknown): state is SlotState =>
  isRecord(state) && isRecord(state.values) && typeof state.valuesRev === 'number' && isRecord(state.slots)

/** True for the flat state of the prototype. */
export const isFlat = (state: unknown): state is FlatState =>
  isRecord(state) && isRecord(state.values) && Array.isArray(state.drawings) && typeof state.slotRev === 'number' && !('slots' in state)

/**
 * One drawing of the flat state, with the verdict of `check`. A drawing that passes after the rename of `Toggle` keeps the
 * new text. A drawing that fails keeps its text as it was, with the errors.
 */
function upgrade(drawing: FlatState['drawings'][number], check: (text: string) => Check, checkedAgainst?: string): Drawing {
  const renamed = renameToggle(drawing.text).text
  const result = check(renamed)
  return { ...(checkedAgainst === undefined ? {} : { checkedAgainst }), name: drawing.name, text: result.ok ? renamed : drawing.text, before: drawing.before, validated: result.ok, validationErrors: result.errors }
}

/**
 * The nested state of `stored`. Flat state goes into the slot `main`, with `valuesRev` 0 and the verdict of `check` on
 * each drawing. Values, readings, the open drawing, the rev, what the page saw, and each `before` snapshot stay.
 * @param check - checks the text of one drawing. Only flat state calls it.
 */
export function normalize(stored: SlotState | FlatState, check: (text: string) => Check, checkedAgainst?: string): SlotState {
  if (isNested(stored)) return stored
  return {
    values: stored.values,
    valuesRev: 0,
    ...(stored.readings === undefined ? {} : { readings: stored.readings }),
    slots: { main: { drawings: stored.drawings.map((drawing) => upgrade(drawing, check, checkedAgainst)), open: stored.open, rev: stored.slotRev, seen: stored.seen } },
  }
}
