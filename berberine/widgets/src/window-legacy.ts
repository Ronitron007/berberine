/**
 * The chip place of a window record from before the dock (`dock.window.chip` in `docs/specs/dock.md`). The dock
 * replaced the chip, so `chipX`, `chipY`, and their entries in `chosen` go. The stored schema still reads them, so a
 * record from before the dock does not fail the open of the domain. At its start, the runtime writes each record that
 * has them without them, one time. Each read of the window data also drops them. Pure functions.
 * @module @berberine/widgets/window-legacy
 */
import { z } from 'zod'
import type { StoredWindowRecord, WindowChoice, WindowRecord } from './index.ts'

/** The fields of the chip place that only a record from before the dock has. */
export const LEGACY_WINDOW_FIELDS = {
  chipX: z.number().int().optional(),
  chipY: z.number().int().optional(),
}

/**
 * True when the stored record has a chip place or a choice of one.
 * @param stored - one stored window record.
 */
function hasChipPlace(stored: StoredWindowRecord): boolean {
  return stored.chipX !== undefined || stored.chipY !== undefined
    || stored.chosen?.some((field) => field === 'chipX' || field === 'chipY') === true
}

/**
 * The record without its chip place and without the entries of the chip place in `chosen`.
 * @param stored - one stored window record, or undefined for none.
 * @param choices - the fields of an operator choice, in the order of `chosen` (`WINDOW_CHOICES`).
 */
export function withoutChipPlace(stored: StoredWindowRecord, choices: readonly WindowChoice[]): WindowRecord
export function withoutChipPlace(stored: StoredWindowRecord | undefined, choices: readonly WindowChoice[]): WindowRecord | undefined
export function withoutChipPlace(stored: StoredWindowRecord | undefined, choices: readonly WindowChoice[]): WindowRecord | undefined {
  if (stored === undefined) return undefined
  const { chipX: _x, chipY: _y, chosen, ...rest } = stored
  return chosen === undefined ? rest : { ...rest, chosen: choices.filter((field) => chosen.includes(field)) }
}

/**
 * The writes of the start pass: each stored record with a chip place, without it. A second start finds none.
 * @param entries - the stored window records by slug.
 * @param choices - the fields of an operator choice, in the order of `chosen`.
 */
export function chipPlaceWrites(entries: Iterable<[string, StoredWindowRecord]>, choices: readonly WindowChoice[]): [string, WindowRecord][] {
  return [...entries].filter(([, stored]) => hasChipPlace(stored)).map(([slug, stored]) => [slug, withoutChipPlace(stored, choices)])
}
