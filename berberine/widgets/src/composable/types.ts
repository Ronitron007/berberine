export type Value = number | boolean | string | number[]

export type Values = Record<string, Value>

interface PortBase { id: string, label: string, hint?: string }

export type Port =
  | (PortBase & { kind: 'number', min: number, max: number, step?: number, unit?: string, curve?: 'log', start: number })
  | (PortBase & { kind: 'switch', start: boolean })
  | (PortBase & { kind: 'choice', options: string[], start: string })
  | (PortBase & { kind: 'steps', length: number, min: number, max: number, start: number[] })

export interface Drawing { name: string, text: string, before: Values, validated: boolean, validationErrors: string[], checkedAgainst?: string, rev?: number }

export interface SlotView { drawings: Drawing[], open: string, rev: number, seen: { rev: number, errors: string[] } }

export interface SlotState { values: Values, valuesRev: number, readings?: Record<string, string>, slots: Record<string, SlotView> }

export type SlotData = SlotState & { ports: Port[] }

export interface FlatState {
  values: Values
  drawings: { name: string, text: string, before: Values }[]
  open: string
  slotRev: number
  seen: { rev: number, errors: string[] }
  readings?: Record<string, string>
}

export interface Check { ok: boolean, errors: string[] }

export type ActionKind = 'query' | 'mutation'

export type ActionKinds = ReadonlyMap<string, { readonly kind: ActionKind }>

export class SlotRefusal extends Error {
  override name = 'SlotRefusal'
}
