/**
 * The types of a composable slot (composable slot, unit `slot.host`), as the wire contract between the host and the page
 * gives them. `Port` is a copy of the union in `@berberine/shell/src/slot/parts.ts`: this package can not import the
 * sources of the shell through its exports map, and `berberine/mcp/widget/widget.d.ts` has a third copy for widget code.
 * @module @berberine/widgets/composable/types
 */

/** The value of one port. */
export type Value = number | boolean | string | number[]

/** The value of each port, by port id. */
export type Values = Record<string, Value>

interface PortBase { id: string, label: string, hint?: string }

/** A port of a slot widget: a named thing that the user and the agent both set. A slot part names it by its `id`. */
export type Port =
  | (PortBase & { kind: 'number', min: number, max: number, step?: number, unit?: string, curve?: 'log', start: number })
  | (PortBase & { kind: 'switch', start: boolean })
  | (PortBase & { kind: 'choice', options: string[], start: string })
  | (PortBase & { kind: 'steps', length: number, min: number, max: number, start: number[] })

/**
 * One drawing of a slot. `validated` is the verdict of the host check. A saved verdict can become stale when the
 * registration changes. checkedAgainst belongs to storage only.
 */
export interface Drawing { name: string, text: string, before: Values, validated: boolean, validationErrors: string[], checkedAgainst?: string }

/** One slot: its drawings, the open drawing, its rev, and what the page reported for a rev. */
export interface SlotView { drawings: Drawing[], open: string, rev: number, seen: { rev: number, errors: string[] } }

/** The state of a slot widget. `valuesRev` grows by one with each write of `values`. */
export interface SlotState { values: Values, valuesRev: number, readings?: Record<string, string>, slots: Record<string, SlotView> }

/** The answer of the action `get`. */
export type SlotData = SlotState & { ports: Port[] }

/** The flat state of the prototype (`parts/slot/host/slot.ts`): one slot, and drawings with no verdict. */
export interface FlatState {
  values: Values
  drawings: { name: string, text: string, before: Values }[]
  open: string
  slotRev: number
  seen: { rev: number, errors: string[] }
  readings?: Record<string, string>
}

/** The verdict of a check. */
export interface Check { ok: boolean, errors: string[] }

/** The kind of an action. */
export type ActionKind = 'query' | 'mutation'

/** The actions of a widget by name, with the kind of each. */
export type ActionKinds = ReadonlyMap<string, { readonly kind: ActionKind }>

/**
 * A refusal of a slot action. The handler throws it, so the call commits nothing. The runtime gives the caller a
 * `handler-error` whose message is the message of the refusal, so a message that starts with `slot-catalog-unavailable`
 * reaches the page as it is.
 */
export class SlotRefusal extends Error {
  override name = 'SlotRefusal'
}
