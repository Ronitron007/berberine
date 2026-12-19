/**
 * The data and the ports of a slot page (composable slot, unit `slot.page`, S3 and S5). `get` of a slot widget answers
 * `SlotData` (the wire contract of `composable-slot-contract.md`). `useSlotPorts` gives the one `Ports` of the page: the
 * same object for the life of the page, so an engine that the page builds in `useMemo([ports])` is never built again.
 * Each new answer goes into it with `sync`, in a layout effect, before the page paints.
 * @module @berberine/shell/slot/use-slot
 */
import { useLayoutEffect, useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import type { Port } from './parts.ts'
import { Ports, type Values } from './ports.ts'

/** One drawing of a slot. A drawing with `validated: false` failed the rules of the host, and the page never mounts it. */
export interface Drawing {
  name: string
  text: string
  /** The values from before the drawing, for Compare. */
  before: Values
  validated: boolean
  validationErrors: string[]
}

/** One slot: its drawings, the open one, its rev, and the rev that a page showed last with its errors. */
export interface SlotView {
  drawings: Drawing[]
  open: string
  rev: number
  seen: { rev: number, errors: string[] }
}

/** The state of a slot widget. `valuesRev` grows at each write of `values`. */
export interface SlotState {
  values: Values
  valuesRev: number
  readings?: Record<string, string>
  slots: Record<string, SlotView>
}

/** The answer of the query `get` of a slot widget. */
export type SlotData = SlotState & { ports: Port[] }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** True when `data` is the answer of `get` of a slot widget: it has `slots`, `ports`, `values`, and `valuesRev`. */
export function isSlotData(data: unknown): data is SlotData {
  return isRecord(data) && isRecord(data.slots) && Array.isArray(data.ports) && isRecord(data.values) && typeof data.valuesRev === 'number'
}

/**
 * The ports of this page, fed by the host: one `Ports` for the life of the page, which calls the actions through
 * `useCall()`. Give it to the controls with `<PortsContext.Provider value={ports}>`.
 */
export function useSlotPorts(data: SlotData): Ports {
  const call = useCall()
  const [ports] = useState(() => {
    const made = new Ports(call)
    made.readings = { ...data.readings }
    made.sync(data, data.ports)
    return made
  })
  const { values, valuesRev, ports: list } = data
  useLayoutEffect(() => { ports.connect(call) }, [ports, call])
  useLayoutEffect(() => { ports.sync({ values, valuesRev }, list) }, [ports, values, valuesRev, list])
  useLayoutEffect(() => () => { ports.cancelMeasurement() }, [ports])
  return ports
}
