/**
 * `@berberine/shell/slot`: the live slot of a widget page (composable slot, unit `slot.page`). A page reads `get`, then:
 *
 *     const ports = useSlotPorts(s)
 *     <PortsContext.Provider value={ports}>…<SlotFrame data={s} id="main" hint="…" /></PortsContext.Provider>
 *
 * The fixed part of the page uses the same ports through `usePort`, `useValues`, and the Views, such as `KnobView`.
 * @module @berberine/shell/slot
 */
export { SlotFrame, type SlotFrameProps } from './frame.tsx'
export { isSlotData, useSlotPorts, type Drawing, type SlotData, type SlotState, type SlotView } from './use-slot.ts'
export { isCommitted, Ports, PortsContext, usePort, usePorts, useValues, type Committed, type Value, type Values } from './ports.ts'
export {
  BeforeContext, ChoiceView, CompareView, Dial, FaderView, GoalView, KnobView, LookView, LooksContext, MacroView, Missing, OnOffView, PadView, RollView,
  shown, slotControls, useDial,
} from './controls.tsx'
export { Guard } from './guard.tsx'
export type { Port } from './parts.ts'
