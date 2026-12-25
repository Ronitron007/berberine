import { unavailableText } from './catalog.ts'
import { kindsOf, runningPorts, slotActions, startState, type SlotAction, type SlotEnv, type SlotHost } from './actions.ts'
import type { Check, Port, SlotState } from './types.ts'
import { validate } from './validate.ts'

export interface Slot {
  start(ports: readonly Port[], options?: { first?: { name: string, text: string } }): SlotState
  actions(ports: readonly Port[], about: string, options?: { slots?: readonly string[] }): SlotAction[]
  check(text: string): Check
}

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
export { assertStorable, jsonLoss, storableResult } from './storable.ts'
