import { renameToggle } from './rename.ts'
import type { Check, Drawing, FlatState, SlotState } from './types.ts'

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export const isNested = (state: unknown): state is SlotState =>
  isRecord(state) && isRecord(state.values) && typeof state.valuesRev === 'number' && isRecord(state.slots)

export const isFlat = (state: unknown): state is FlatState =>
  isRecord(state) && isRecord(state.values) && Array.isArray(state.drawings) && typeof state.slotRev === 'number' && !('slots' in state)

function upgrade(drawing: FlatState['drawings'][number], check: (text: string) => Check, checkedAgainst?: string): Drawing {
  const renamed = renameToggle(drawing.text).text
  const result = check(renamed)
  return { ...(checkedAgainst === undefined ? {} : { checkedAgainst }), name: drawing.name, text: result.ok ? renamed : drawing.text, before: drawing.before, validated: result.ok, validationErrors: result.errors }
}

export function normalize(stored: SlotState | FlatState, check: (text: string) => Check, checkedAgainst?: string): SlotState {
  if (isNested(stored)) return stored
  return {
    values: stored.values,
    valuesRev: 0,
    ...(stored.readings === undefined ? {} : { readings: stored.readings }),
    slots: { main: { drawings: stored.drawings.map((drawing) => upgrade(drawing, check, checkedAgainst)), open: stored.open, rev: stored.slotRev, seen: stored.seen } },
  }
}
