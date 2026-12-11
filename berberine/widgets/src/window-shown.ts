/**
 * The next window record of a Show or a Hide of the main widget (`main_widget.window_state`). The other window data
 * stays. A Show of a minimised window also opens it (`dock.eye.rules`): `minimised` becomes false in the same write, as
 * an operator choice that `chosen` names, as a click on the chip does. Thus the eye of a tile puts the window back on
 * screen at its last size and place. Show all keeps the minimised form: it shows the chip, and `minimised` stays.
 * @module @berberine/widgets/window-shown
 */
import type { WindowChoice, WindowRecord } from './index.ts'

/**
 * The record after a Show (`shown` true) or a Hide (`shown` false) of the record `current`.
 * @param choices - the fields of an operator choice, in the order of `chosen` (`WINDOW_CHOICES`).
 * @param keepMinimised - true for Show all: a minimised window stays minimised.
 */
export function shownRecord(current: WindowRecord | undefined, shown: boolean, choices: readonly WindowChoice[], keepMinimised = false): WindowRecord {
  const next: WindowRecord = { ...current, shown, updatedAt: Date.now() }
  if (!shown || keepMinimised || current?.minimised !== true) return next
  const chosen = new Set<WindowChoice>([...(current.chosen ?? []), 'minimised'])
  return { ...next, minimised: false, chosen: choices.filter((field) => chosen.has(field)) }
}
