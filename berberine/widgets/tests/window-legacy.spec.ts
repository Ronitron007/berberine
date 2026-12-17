/**
 * The window records of older app versions (spec `window_manager`, part `window_manager.one_state.shown`, and spec `dock`,
 * part `dock.window.chip`). A record with `shown` false becomes minimised, and a second start writes nothing.
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import { describe, expect, it } from 'vitest'
import { currentRecord, legacyWrites, storedRecord } from '../src/window-legacy.ts'

const CHOICES = ['layer', 'locked', 'x', 'y', 'width', 'height', 'minimised', 'icon', 'color'] as const
const chosen = ['layer' as const]

describe('window_manager.one_state.shown: a record from before the one state', () => {
  it('makes a hidden window minimised, as an operator choice, at the time of its last write', () => {
    const record = currentRecord({ shown: false, updatedAt: 7, layer: 'top', x: 4, y: 5, minimised: false, chosen }, CHOICES)
    expect(record).toEqual({ updatedAt: 7, layer: 'top', x: 4, y: 5, minimised: true, minimisedAt: 7, chosen: ['layer', 'minimised'] })
  })

  it('keeps the dock place of a hidden window that was also minimised', () => {
    expect(currentRecord({ shown: false, updatedAt: 9, minimised: true, minimisedAt: 3 }, CHOICES))
      .toEqual({ updatedAt: 9, minimised: true, minimisedAt: 3, chosen: ['minimised'] })
  })

  it('does not take the time of an old Minimise for a hidden window that was open before', () => {
    expect(currentRecord({ shown: false, updatedAt: 9, minimised: false, minimisedAt: 3 }, CHOICES)).toMatchObject({ minimised: true, minimisedAt: 9 })
  })

  it('keeps a window on screen on screen, and a minimised window minimised', () => {
    expect(currentRecord({ shown: true, updatedAt: 1, chosen }, CHOICES)).toEqual({ updatedAt: 1, chosen })
    expect(currentRecord({ shown: true, updatedAt: 1, minimised: true, minimisedAt: 1 }, CHOICES)).toEqual({ updatedAt: 1, minimised: true, minimisedAt: 1 })
    expect(currentRecord(undefined, CHOICES)).toBeUndefined()
  })

  it('drops the chip place of a record from before the dock', () => {
    expect(currentRecord({ shown: true, updatedAt: 1, chipX: 4, chipY: 5, chosen: ['layer', 'chipX', 'chipY'] }, CHOICES)).toEqual({ updatedAt: 1, chosen })
  })
})

describe('the start pass over the stored window records', () => {
  it('writes only the records of older versions, each with `shown` true, and a second pass writes nothing', () => {
    const entries: [string, Parameters<typeof storedRecord>[0] & { shown: boolean, chipX?: number }][] = [
      ['open', { shown: true, updatedAt: 1 }],
      ['docked', { shown: true, updatedAt: 1, minimised: true, minimisedAt: 1 }],
      ['hidden', { shown: false, updatedAt: 2 }],
      ['chip', { shown: true, updatedAt: 3, chipX: 4 }],
    ]
    const writes = legacyWrites(entries, CHOICES)
    expect(writes).toEqual([
      ['hidden', { shown: true, updatedAt: 2, minimised: true, minimisedAt: 2, chosen: ['minimised'] }],
      ['chip', { shown: true, updatedAt: 3 }],
    ])
    expect(legacyWrites(writes, CHOICES)).toEqual([])
  })
})
