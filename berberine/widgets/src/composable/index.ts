/**
 * `ctx.slot` (composable slot, unit `slot.host`): the slot helpers that the widget runtime shares with each widget. A
 * widget sets `initialState: ctx.slot.start(PORTS)` and `actions: ctx.slot.actions(PORTS, ABOUT)`, and `ctx.slot.check`
 * checks a program with no write. Each helper is pure: none of them sets state. The runtime gives one helper object to
 * each widget through `ctx.mixin('widgets', ['slot'])`, so each widget uses the one parser and the one catalog of the
 * runtime. The test run gate of `@berberine/mcp` builds the same object from this module.
 * @module @berberine/widgets/composable
 */
import { unavailableText } from './catalog.ts'
import { kindsOf, runningPorts, slotActions, startState, type SlotAction, type SlotEnv, type SlotHost } from './actions.ts'
import type { Check, Port, SlotState } from './types.ts'
import { validate } from './validate.ts'

/** The slot helpers of `ctx.slot`. */
export interface Slot {
  /**
   * The start state of a slot widget: each port at its start value, `valuesRev` 0, and the slot `main` at rev 1. A
   * `first` drawing is checked as a `draw` is, and opens.
   * @throws {SlotRefusal} for a `first` drawing that does not pass the check, or while the slot catalog is unavailable.
   */
  start(ports: readonly Port[], options?: { first?: { name: string, text: string } }): SlotState
  /**
   * The slot actions: `get`, `guide`, `set`, `reset`, `measured`, and the actions of one slot, `draw`, `edit`, `open`,
   * `drop`, and `seen`. `about` tells an agent what the widget is. `slots` are the ids of the slots, `['main']`.
   */
  actions(ports: readonly Port[], about: string, options?: { slots?: readonly string[] }): SlotAction[]
  /**
   * Check a program as `draw` does, with no write: against the ports of the slot actions of the widget whose call runs
   * now, and its actions. Outside a call, no port is known. While the slot catalog is unavailable, it does not pass.
   */
  check(text: string): Check
}

/** Make the slot helpers of one runtime. The object is frozen: each widget of the runtime shares it. */
export function createSlot(env: SlotEnv): Slot {
  const host: SlotHost = { catalog: env.catalog, running: env.running, owned: new WeakMap() }
  const slot: Slot = {
    start: (ports, options = {}) => startState(host, ports, options.first),
    actions: (ports, about, options = {}) => slotActions(host, ports, about, options.slots),
    check(text) {
      if (!host.catalog.ok) return { ok: false, errors: [unavailableText(host.catalog.reason)] }
      return validate(host.catalog, text, { ports: runningPorts(host).map((port) => port.id), actions: kindsOf(host) })
    },
  }
  return Object.freeze(slot)
}

export { LANG_CORE, loadCatalog, readyCatalog, SLOT_CATALOG_ENV, slotCatalogFile, UNAVAILABLE, unavailableText } from './catalog.ts'
export type { PortRef, ReadyCatalog, SlotCatalog } from './catalog.ts'
export { MAX_DRAWINGS, type RunningActions, type SlotAction, type SlotEnv, type SlotScope } from './actions.ts'
export { isFlat, isNested, normalize } from './normalize.ts'
export { mergeChange } from './patch.ts'
export { renameToggle } from './rename.ts'
export { SlotRefusal } from './types.ts'
export type { ActionKind, ActionKinds, Check, Drawing, FlatState, Port, SlotData, SlotState, SlotView, Value, Values } from './types.ts'
export { validate, type Rules } from './validate.ts'
export { checkContract, contractGaps, contractLine } from './contract.ts'
export { checkSubscriptions, type Subscription } from './subscriptions.ts'
