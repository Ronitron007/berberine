/** The window place and the window data of the Host (window_manager.move, window_manager.data, window_manager.route). */
import { describe, expect, it } from 'vitest'
import { WIDGET_CHIP_HEIGHT, WIDGET_CHIP_MIN_WIDTH } from '../src/berberine-window-header.ts'
import {
  choiceBody, defaultPosition, newWindowData, parseWindowData, placeChip, placeWindow, settleChoice, touchesDisplay,
  withPending, WIDGET_GAP,
} from '../src/berberine-window-place.ts'

describe('the window place', () => {
  const area = { x: 0, y: 30, width: 1440, height: 870 }
  const displays = [{ x: 0, y: 0, width: 1440, height: 900 }]

  it('gives one default column at the left edge of the primary display', () => {
    expect(defaultPosition(0, area, { width: 320, height: 300 })).toEqual({ x: WIDGET_GAP, y: 30 + WIDGET_GAP })
    expect(defaultPosition(1, area, { width: 320, height: 300 })).toEqual({ x: WIDGET_GAP, y: 30 + WIDGET_GAP + 316 })
    expect(defaultPosition(9, area, { width: 320, height: 300 }).y).toBe(30 + 870 - 300)
  })

  it('keeps a stored position on a display, and uses the default position off the displays, for both layers', () => {
    const data = { ...newWindowData(), position: { x: 500, y: 400 } }
    expect(placeWindow(data, 0, area, displays)).toEqual({ x: 500, y: 400 })
    expect(placeWindow({ ...data, position: { x: 3000, y: 400 } }, 0, area, displays)).toEqual({ x: WIDGET_GAP, y: 30 + WIDGET_GAP })
    expect(placeWindow({ ...data, layer: 'normal', position: undefined }, 0, area, displays)).toEqual({ x: WIDGET_GAP, y: 30 + WIDGET_GAP })
  })

  it('counts a window that overlaps a display edge as on the display', () => {
    expect(touchesDisplay({ x: 1430, y: 10, width: 320, height: 300 }, displays)).toBe(true)
    expect(touchesDisplay({ x: 1440, y: 10, width: 320, height: 300 }, displays)).toBe(false)
    expect(touchesDisplay({ x: -320, y: 10, width: 320, height: 300 }, displays)).toBe(false)
  })

  it('gives a new widget the layer top, no lock, no position, 320 by 300, no resize, and no chip', () => {
    expect(newWindowData()).toEqual({
      layer: 'top', locked: false, position: undefined, width: 320, height: 300, resizable: false, minimised: false,
      chipPosition: undefined,
    })
  })

  it('keeps a stored chip position on a display, and falls back to the window position off the displays', () => {
    const size = { width: WIDGET_CHIP_MIN_WIDTH, height: WIDGET_CHIP_HEIGHT }
    expect(placeChip({ x: 600, y: 420 }, { x: 100, y: 100 }, displays, size)).toEqual({ x: 600, y: 420 })
    expect(placeChip({ x: 3000, y: 420 }, { x: 100, y: 100 }, displays, size)).toEqual({ x: 100, y: 100 })
    expect(placeChip(undefined, { x: 100, y: 100 }, displays, size)).toEqual({ x: 100, y: 100 })
  })
})

describe('the window data of the Host', () => {
  const host = {
    layer: 'top' as const, locked: false, position: { x: 40, y: 50 }, width: 400, height: 200, resizable: true,
    minimised: false, chipPosition: undefined,
  }
  const noChip = { title: undefined, value: undefined }

  it('parses the window data of a frame, and gives the default for each missing or bad field', () => {
    expect(parseWindowData({
      shown: false, layer: 'normal', locked: true, x: -20, y: 60, chipX: 310, chipY: 220, width: 400, height: 200,
      resizable: true, minimised: true, chosen: ['x', 'y', 'chipX', 'chipY'],
    }, true, { title: 'Sample', value: '7' }))
      .toEqual({
        shown: false, layer: 'normal', locked: true, position: { x: -20, y: 60 }, chipPosition: { x: 310, y: 220 },
        width: 400, height: 200, resizable: true, minimised: true, chip: { title: 'Sample', value: '7' },
      })
    expect(parseWindowData(undefined, false)).toEqual({ ...newWindowData(), shown: false, chip: noChip })
    expect(parseWindowData({ layer: 'desktop', x: 5, chipX: 9, width: 50, height: 200, locked: 'yes', minimised: 'yes' }, undefined, { title: 4, value: '' }))
      .toEqual({ ...newWindowData(), shown: true, chip: noChip })
    expect(parseWindowData({}, true, { title: 'T'.repeat(100) }).chip.title).toBe('T'.repeat(64))
  })

  it('shows each choice that waits over the data of the Host', () => {
    expect(withPending(host, undefined)).toEqual(host)
    expect(withPending(host, { layer: 'normal', position: { x: 1, y: 2 }, chipPosition: { x: 9, y: 8 }, size: { width: 500, height: 300 } }))
      .toEqual({ ...host, layer: 'normal', position: { x: 1, y: 2 }, chipPosition: { x: 9, y: 8 }, width: 500, height: 300 })
    expect(withPending(host, { minimised: true })).toEqual({ ...host, minimised: true })
    expect(withPending({ ...host, minimised: true }, { minimised: false })).toEqual(host)
    // A click on the lock mark that waits for the Host: the window shows unlocked over a frame that is still locked.
    expect(withPending({ ...host, locked: true }, { locked: false })).toEqual({ ...host, locked: false })
    expect(withPending({ ...host, locked: true }, { layer: 'normal' })).toEqual({ ...host, locked: true, layer: 'normal' })
  })

  it('sends a choice as the body of the route, and keeps only a choice that changed during the send', () => {
    expect(choiceBody({ layer: 'normal', position: { x: 1, y: 2 }, chipPosition: { x: 7, y: 8 }, size: { width: 500, height: 300 } }))
      .toEqual({ layer: 'normal', x: 1, y: 2, chipX: 7, chipY: 8, width: 500, height: 300 })
    expect(choiceBody({ shown: false })).toEqual({ shown: false })
    expect(choiceBody({ minimised: true })).toEqual({ minimised: true })
    expect(choiceBody({ minimised: false })).toEqual({ minimised: false })
    // The click on the lock mark sends the field of the lock control of the panel (window_manager.header).
    expect(choiceBody({ locked: false })).toEqual({ locked: false })
    expect(settleChoice({ locked: false }, { locked: false })).toBeUndefined()
    expect(settleChoice({ locked: false, layer: 'normal' }, { locked: false })).toEqual({ layer: 'normal' })
    expect(settleChoice({ minimised: false, layer: 'normal' }, { minimised: true })).toEqual({ minimised: false, layer: 'normal' })
    expect(settleChoice({ minimised: true }, { minimised: true })).toBeUndefined()
    expect(settleChoice({ chipPosition: { x: 7, y: 8 } }, { chipPosition: { x: 7, y: 8 } })).toBeUndefined()
    expect(settleChoice({ chipPosition: { x: 9, y: 8 } }, { chipPosition: { x: 7, y: 8 } })).toEqual({ chipPosition: { x: 9, y: 8 } })
    expect(settleChoice({ shown: false, layer: 'normal' }, { shown: false })).toEqual({ layer: 'normal' })
    expect(settleChoice({ shown: false }, { layer: 'top' })).toEqual({ shown: false })
    expect(settleChoice({ layer: 'normal', position: { x: 1, y: 2 } }, { layer: 'normal', position: { x: 1, y: 2 } })).toBeUndefined()
    expect(settleChoice({ layer: 'top' }, { layer: 'normal' })).toEqual({ layer: 'top' })
    expect(settleChoice({ position: { x: 3, y: 2 } }, { position: { x: 1, y: 2 } })).toEqual({ position: { x: 3, y: 2 } })
    expect(settleChoice(undefined, { layer: 'top' })).toBeUndefined()
  })
})
