import { useLayoutEffect, useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import type { Port } from './parts.ts'
import { Ports, type Committed, type Values } from './ports.ts'

export interface Drawing {
  name: string
  text: string
  before: Values
  validated: boolean
  validationErrors: string[]
}

export interface SlotView {
  drawings: Drawing[]
  open: string
  rev: number
  seen: { rev: number, errors: string[] }
}

export interface SlotState extends Committed {
  readings?: Record<string, string>
  slots: Record<string, SlotView>
}

export type SlotData = SlotState & { ports: Port[] }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function isSlotData(data: unknown): data is SlotData {
  return isRecord(data) && isRecord(data.slots) && Array.isArray(data.ports) && isRecord(data.values) && typeof data.valuesRev === 'number'
}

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
