/**
 * The sizes of the header, of its menu, and of the chip, the window size, the click rule of the window button
 * (window_manager.header), and the parse of the bar protocol. These are pure functions, so the spec needs no fake.
 */
import { describe, expect, it } from 'vitest'
import {
  barBounds, chipWidth, pageBounds, pageSize, windowButtonStep, windowSize, WIDGET_CHIP_MAX_WIDTH, WIDGET_CHIP_MIN_WIDTH,
  WIDGET_HEADER_HEIGHT, WINDOW_BUTTON_WAIT_MS,
} from '../src/berberine-window-header.ts'
import { parseBarCommand, parseBarMessage, parseChipCommand, parseChipMessage } from '../src/berberine-window-bar-protocol.ts'

describe('the window size', () => {
  it('makes the window 28 points higher than the page of the window data, and puts the page under the header', () => {
    expect(WIDGET_HEADER_HEIGHT).toBe(28)
    expect(windowSize({ width: 320, height: 300 })).toEqual({ width: 320, height: 328 })
    expect(pageSize({ width: 320, height: 328 })).toEqual({ width: 320, height: 300 })
    expect(pageSize(windowSize({ width: 80, height: 80 }))).toEqual({ width: 80, height: 80 })
    expect(pageBounds({ width: 320, height: 328 })).toEqual({ x: 0, y: 28, width: 320, height: 300 })
    // The header and the page do not overlap: the page starts where the header ends.
    const header = barBounds({ width: 320, height: 328 }, false)
    expect(header.y + header.height).toBe(pageBounds({ width: 320, height: 328 }).y)
  })

  it('stays inside a small window', () => {
    expect(barBounds({ width: 80, height: 108 }, true)).toEqual({ x: 0, y: 0, width: 80, height: 108 })
    expect(barBounds({ width: 80, height: 20 }, false)).toEqual({ x: 0, y: 0, width: 80, height: 20 })
  })
})

describe('the click rule of the window button', () => {
  it('waits 300 ms after a first click, closes on a second click in that time, and minimises when the wait ends', () => {
    expect(WINDOW_BUTTON_WAIT_MS).toBe(300)
    const first = windowButtonStep(undefined, { kind: 'click', at: 1000 })
    expect(first).toEqual({ waitEnds: 1300, action: undefined })
    expect(windowButtonStep(first.waitEnds, { kind: 'click', at: 1299 })).toEqual({ waitEnds: undefined, action: 'close' })
    expect(windowButtonStep(first.waitEnds, { kind: 'wait-end' })).toEqual({ waitEnds: undefined, action: 'minimise' })
    // A click after the end of a wait whose timer did not run yet: the first click minimises.
    expect(windowButtonStep(first.waitEnds, { kind: 'click', at: 1300 })).toEqual({ waitEnds: undefined, action: 'minimise' })
    expect(windowButtonStep(undefined, { kind: 'wait-end' })).toEqual({ waitEnds: undefined, action: undefined })
  })
})

describe('the chip', () => {
  it('clamps a measured chip width from the smallest to the largest width', () => {
    expect(chipWidth(24)).toBe(WIDGET_CHIP_MIN_WIDTH)
    expect(chipWidth(Number.NaN)).toBe(WIDGET_CHIP_MIN_WIDTH)
    expect(chipWidth(182.1)).toBe(183)
    expect(chipWidth(420)).toBe(WIDGET_CHIP_MAX_WIDTH)
  })
})

describe('the bar protocol', () => {
  it('parses only known commands and states', () => {
    const commands = [
      'drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'reset', 'minimise', 'close', 'window-button', 'header-double-click',
      'unlock',
    ]
    expect(commands.map(parseBarCommand)).toEqual(commands)
    const unknown = [undefined, 'hide', 'hover', 'chip-press', 'lock', 1, { kind: 'layer' }]
    expect(unknown.map(parseBarCommand)).toEqual(unknown.map(() => undefined))
    expect(['chip-press', 'chip-release'].map(parseChipCommand)).toEqual(['chip-press', 'chip-release'])
    expect(['minimise', 'drag-start', undefined].map(parseChipCommand)).toEqual([undefined, undefined, undefined])
    expect(parseChipMessage({ title: 'Sample', value: '' })).toEqual({ title: 'Sample', value: '' })
    expect(parseChipMessage({ title: 'Sample' })).toBeUndefined()
    expect(parseChipMessage({ title: 3, value: '1' })).toBeUndefined()
    const message = { layer: 'normal', title: 'Sample', locked: true, menu: true, hover: true, focused: false }
    expect(parseBarMessage(message)).toEqual(message)
    expect(parseBarMessage({ ...message, locked: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, title: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, hover: 'yes' })).toBeUndefined()
    expect(parseBarMessage({ ...message, focused: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, layer: 'desktop' })).toBeUndefined()
    expect(parseBarMessage(null)).toBeUndefined()
  })
})
