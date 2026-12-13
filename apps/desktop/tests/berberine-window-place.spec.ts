/** The window place and the window data of the Host (window_manager.move, window_manager.data, window_manager.route). */
import { describe, expect, it } from 'vitest'
import {
  choiceBody, defaultPosition, newWindowData, parseWindowData, placeWindow, settleChoice, touchesDisplay, withPending,
  WIDGET_GAP,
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

  it('gives a new widget the layer top, no lock, no position, 320 by 300, no resize, and no Minimise', () => {
    expect(newWindowData()).toEqual({
      layer: 'top', locked: false, position: undefined, width: 320, height: 300, resizable: false, minimised: false,
      minimisedAt: undefined, attentionAt: undefined,
    })
  })
})

describe('the window data of the Host', () => {
  const host = {
    layer: 'top' as const, locked: false, position: { x: 40, y: 50 }, width: 400, height: 200, resizable: true,
    minimised: false, minimisedAt: undefined, attentionAt: undefined as number | undefined,
  }
  const noChip = { title: undefined, value: undefined }
  const look = { icon: { lucide: 'bell' }, color: '#F5E663', foreground: '#0A0A0B' }

  it('parses the window data of a frame, and gives the default for each missing or bad field', () => {
    expect(parseWindowData({
      shown: false, layer: 'normal', locked: true, x: -20, y: 60, width: 400, height: 200,
      resizable: true, minimised: true, minimisedAt: 1700, chosen: ['x', 'y', 'minimised'], look,
    }, true, { title: 'Sample', value: '7' }))
      .toEqual({
        shown: false, layer: 'normal', locked: true, position: { x: -20, y: 60 }, minimisedAt: 1700,
        width: 400, height: 200, resizable: true, minimised: true, chip: { title: 'Sample', value: '7' }, look,
      })
    expect(parseWindowData(undefined, false)).toEqual({ ...newWindowData(), shown: false, chip: noChip, look: undefined })
    // The chip place of a Host before the dock is not window data, and a bad look or Minimise time gives none.
    expect(parseWindowData({ layer: 'desktop', x: 5, chipX: 9, chipY: 9, width: 50, height: 200, locked: 'yes', minimised: 'yes', minimisedAt: 'now', look: { ...look, color: 'red' } }, undefined, { title: 4, value: '' }))
      .toEqual({ ...newWindowData(), shown: true, chip: noChip, look: undefined })
    expect(parseWindowData({}, true, { title: 'T'.repeat(100) }).chip.title).toBe('T'.repeat(64))
  })

  it('follows attentionAt only while the frame has the dot, and hides the dot under an open or a Close that waits (dock.attention)', () => {
    expect(parseWindowData({ minimised: true, attention: true, attentionAt: 1800 }, true).attentionAt).toBe(1800)
    for (const frame of [{ attentionAt: 1800 }, { attention: false, attentionAt: 1800 }, { attention: true, attentionAt: 'now' }, { attention: true }]) {
      expect(parseWindowData({ minimised: true, ...frame }, true).attentionAt).toBeUndefined()
    }
    const dotted = { ...host, minimised: true, attentionAt: 1800 }
    expect(withPending(dotted, undefined).attentionAt).toBe(1800)
    expect(withPending(dotted, { layer: 'normal' }).attentionAt).toBe(1800)
    expect(withPending(dotted, { minimised: false }).attentionAt).toBeUndefined()
    expect(withPending(dotted, { shown: false }).attentionAt).toBeUndefined()
  })

  it('shows each choice that waits over the data of the Host', () => {
    expect(withPending(host, undefined)).toEqual(host)
    expect(withPending(host, { layer: 'normal', position: { x: 1, y: 2 }, size: { width: 500, height: 300 } }))
      .toEqual({ ...host, layer: 'normal', position: { x: 1, y: 2 }, width: 500, height: 300 })
    expect(withPending(host, { minimised: true })).toEqual({ ...host, minimised: true })
    expect(withPending({ ...host, minimised: true }, { minimised: false })).toEqual(host)
    // A click on the lock mark that waits for the Host: the window shows unlocked over a frame that is still locked.
    expect(withPending({ ...host, locked: true }, { locked: false })).toEqual({ ...host, locked: false })
    expect(withPending({ ...host, locked: true }, { layer: 'normal' })).toEqual({ ...host, locked: true, layer: 'normal' })
  })

  it('sends a choice as the body of the route, and keeps only a choice that changed during the send', () => {
    expect(choiceBody({ layer: 'normal', position: { x: 1, y: 2 }, size: { width: 500, height: 300 } }))
      .toEqual({ layer: 'normal', x: 1, y: 2, width: 500, height: 300 })
    expect(choiceBody({ shown: false })).toEqual({ shown: false })
    expect(choiceBody({ minimised: true })).toEqual({ minimised: true })
    expect(choiceBody({ minimised: false })).toEqual({ minimised: false })
    // The click on the lock mark sends the field of the lock control of the panel (window_manager.header).
    expect(choiceBody({ locked: false })).toEqual({ locked: false })
    expect(settleChoice({ locked: false }, { locked: false })).toBeUndefined()
    expect(settleChoice({ locked: false, layer: 'normal' }, { locked: false })).toEqual({ layer: 'normal' })
    expect(settleChoice({ minimised: false, layer: 'normal' }, { minimised: true })).toEqual({ minimised: false, layer: 'normal' })
    expect(settleChoice({ minimised: true }, { minimised: true })).toBeUndefined()
    expect(settleChoice({ shown: false, layer: 'normal' }, { shown: false })).toEqual({ layer: 'normal' })
    expect(settleChoice({ shown: false }, { layer: 'top' })).toEqual({ shown: false })
    expect(settleChoice({ layer: 'normal', position: { x: 1, y: 2 } }, { layer: 'normal', position: { x: 1, y: 2 } })).toBeUndefined()
    expect(settleChoice({ layer: 'top' }, { layer: 'normal' })).toEqual({ layer: 'top' })
    expect(settleChoice({ position: { x: 3, y: 2 } }, { position: { x: 1, y: 2 } })).toEqual({ position: { x: 3, y: 2 } })
    expect(settleChoice(undefined, { layer: 'top' })).toBeUndefined()
  })
})
