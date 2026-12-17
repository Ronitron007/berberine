/**
 * The window records of older app versions, and the stored form of a window record. Pure functions.
 *
 * - `chipX` and `chipY`: the chip place of a record from before the dock (`dock.window.chip` in `docs/specs/dock.md`).
 * - `shown`: false meant a window off the screen with no dock item. A window off the screen has one state now, so such a
 *   record is minimised (`window_manager.one_state`).
 *
 * The stored schema still reads these fields, so an old record does not fail the open of the domain. Each read of a
 * record goes through {@link currentRecord}, and the start of the runtime writes each old record one time in its new form.
 * @module @berberine/widgets/window-legacy
 */
import { z } from 'zod'
import type { StoredWindowRecord, WindowChoice, WindowRecord } from './index.ts'

/**
 * The stored fields that {@link WindowRecord} does not have. Each write keeps `shown` true ({@link storedRecord}): the
 * schema of the app before `window_manager.one_state` needs the field, so that app still opens the table after a step back.
 */
export const LEGACY_WINDOW_FIELDS = {
  shown: z.boolean(),
  chipX: z.number().int().optional(),
  chipY: z.number().int().optional(),
}

/** True when the stored record has a chip place, a choice of one, or `shown` false. */
function isLegacy(stored: StoredWindowRecord): boolean {
  return !stored.shown || stored.chipX !== undefined || stored.chipY !== undefined
    || stored.chosen?.some((field) => field === 'chipX' || field === 'chipY') === true
}

/**
 * The record of a stored record. A record with `shown` false becomes minimised, as an operator choice. Its dock place
 * is the time of its Minimise when it was also minimised, else the time of its last write.
 * @param stored - one stored window record, or undefined for none.
 * @param choices - the fields of an operator choice, in the order of `chosen` (`WINDOW_CHOICES`).
 */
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

/** The stored form of `record`. */
export function storedRecord(record: WindowRecord): StoredWindowRecord {
  return { ...record, shown: true }
}

/**
 * The writes of the start pass: each stored record of an older app version, in its new form. A second start finds none.
 * @param entries - the stored window records by slug.
 * @param choices - the fields of an operator choice, in the order of `chosen`.
 */
export function legacyWrites(entries: Iterable<[string, StoredWindowRecord]>, choices: readonly WindowChoice[]): [string, StoredWindowRecord][] {
  return [...entries].filter(([, stored]) => isLegacy(stored)).map(([slug, stored]) => [slug, storedRecord(currentRecord(stored, choices))])
}
