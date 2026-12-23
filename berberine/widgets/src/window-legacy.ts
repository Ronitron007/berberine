import { z } from 'zod'
import type { StoredWindowRecord, WindowChoice, WindowRecord } from './index.ts'

export const LEGACY_WINDOW_FIELDS = {
  shown: z.boolean(),
  chipX: z.number().int().optional(),
  chipY: z.number().int().optional(),
}

function isLegacy(stored: StoredWindowRecord): boolean {
  return !stored.shown || stored.chipX !== undefined || stored.chipY !== undefined
    || stored.chosen?.some((field) => field === 'chipX' || field === 'chipY') === true
}

export function currentRecord(stored: StoredWindowRecord, choices: readonly WindowChoice[]): WindowRecord
export function currentRecord(stored: StoredWindowRecord | undefined, choices: readonly WindowChoice[]): WindowRecord | undefined
export function currentRecord(stored: StoredWindowRecord | undefined, choices: readonly WindowChoice[]): WindowRecord | undefined {
  if (stored === undefined) return undefined
  const { shown, chipX: _x, chipY: _y, chosen, ...rest } = stored
  const kept = (extra?: WindowChoice): WindowChoice[] => choices.filter((field) => field === extra || chosen?.includes(field) === true)
  if (shown) return chosen === undefined ? rest : { ...rest, chosen: kept() }
  const minimisedAt = rest.minimised === true ? rest.minimisedAt ?? rest.updatedAt : rest.updatedAt
  return { ...rest, minimised: true, minimisedAt, chosen: kept('minimised') }
}

export function storedRecord(record: WindowRecord): StoredWindowRecord {
  return { ...record, shown: true }
}

export function legacyWrites(entries: Iterable<[string, StoredWindowRecord]>, choices: readonly WindowChoice[]): [string, StoredWindowRecord][] {
  return [...entries].filter(([, stored]) => isLegacy(stored)).map(([slug, stored]) => [slug, storedRecord(currentRecord(stored, choices))])
}
