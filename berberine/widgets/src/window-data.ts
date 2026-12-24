import { attentionOf, dockChange } from './attention.ts'
import { resolveLook, type LookFields } from './look.ts'
import type { WindowAgentDefaults, WindowCaller, WindowChange, WindowChip, WindowChoice, WindowData, WindowDid, WindowRecord } from './index.ts'

const CHIP_VALUE_MAX = 64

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

export function windowDids({ reset }: WindowChange, before: WindowData, after: WindowData): WindowDid[] {
  const did: WindowDid[] = []
  if (before.minimised !== after.minimised) did.push(after.minimised ? 'minimise' : 'open')
  if (before.width !== after.width || before.height !== after.height) did.push('resize')
  else if (before.x !== after.x || before.y !== after.y) did.push(reset === true ? 'reset' : 'move')
  if (before.layer !== after.layer) did.push('layer')
  if (before.locked !== after.locked) did.push('lock')
  return did
}

function lookChoices(record: WindowRecord | undefined): LookFields {
  return { ...(record?.icon === undefined ? {} : { icon: record.icon }), ...(record?.color === undefined ? {} : { color: record.color }) }
}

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
