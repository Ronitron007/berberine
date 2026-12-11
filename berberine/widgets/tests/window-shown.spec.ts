/**
 * The window record of a Show or a Hide of main (spec `dock`, part `dock.eye.rules`, `src/window-shown.ts`). A Show of a
 * minimised window opens it, with `minimised` in `chosen`. A Hide keeps `minimised`. The Show of Show all keeps the
 * minimised form, so after Hide all and Show all the window is a chip again.
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import { describe, expect, it } from 'vitest'
import { shownRecord } from '../src/window-shown.ts'

const CHOICES = ['layer', 'locked', 'x', 'y', 'width', 'height', 'minimised', 'chipX', 'chipY'] as const
const chip = { shown: true, updatedAt: 1, layer: 'top', minimised: true, chipX: 40, chipY: 60, chosen: ['layer', 'minimised', 'chipX', 'chipY'] }

describe('dock.eye.rules: the window record of a Show or a Hide of main', () => {
  it('opens a minimised window at a Show, as an operator choice', () => {
    expect(shownRecord({ ...chip, chosen: ['chipX', 'layer'] }, true, CHOICES)).toMatchObject({
      shown: true, minimised: false, layer: 'top', chipX: 40, chipY: 60, chosen: ['layer', 'minimised', 'chipX'],
    })
  })

  it('keeps minimised at a Hide', () => {
    expect(shownRecord(chip, false, CHOICES)).toMatchObject({ shown: false, minimised: true, chosen: chip.chosen })
  })

  it('keeps a minimised window as its chip after Hide all and Show all', () => {
    const hidden = shownRecord(chip, false, CHOICES)
    const shownAll = shownRecord(hidden, true, CHOICES, true)
    expect(shownAll).toMatchObject({ shown: true, minimised: true, chipX: 40, chipY: 60, chosen: chip.chosen })
  })

  it('writes no minimised choice at a Show of a window that is not minimised', () => {
    const record = shownRecord({ shown: false, updatedAt: 1, layer: 'top', chosen: ['layer'] }, true, CHOICES)
    expect(record).toMatchObject({ shown: true, chosen: ['layer'] })
    expect(record).not.toHaveProperty('minimised')
    expect(shownRecord(undefined, true, CHOICES)).not.toHaveProperty('chosen')
  })
})
