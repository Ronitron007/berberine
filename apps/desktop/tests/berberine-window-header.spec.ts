/**
 * The sizes of the header and of its menu, the window size (window_manager.header), and the parse of the bar protocol.
 * These are pure functions, so the spec needs no fake.
 */
import { describe, expect, it } from 'vitest'
import {
  barBounds, pageBounds, pageSize, windowSize, WIDGET_HEADER_HEIGHT,
} from '../src/berberine-window-header.ts'
import { watchersSchema } from '../src/berberine-watchers.ts'
import { parseBarCommand, parseBarMessage } from '../src/berberine-window-bar-protocol.ts'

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

describe('the bar protocol', () => {
  it('parses only known commands and states', () => {
    const commands = [
      'drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'reset', 'minimise', 'header-double-click', 'unlock',
    ]
    expect(commands.map(parseBarCommand)).toEqual(commands)
    // A window is on screen or minimised: no Close, and no Hide (window_manager.one_state).
    const unknown = [undefined, 'hide', 'close', 'hover', 'chip-press', 'lock', 1, { kind: 'layer' }]
    expect(unknown.map(parseBarCommand)).toEqual(unknown.map(() => undefined))
    const message = { layer: 'normal', title: 'Sample', watching: false, watcherLabel: '', watcherTip: '', locked: true, menu: true, hover: true, focused: false }
    expect(parseBarMessage(message)).toEqual(message)
    expect(parseBarMessage({ ...message, locked: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, title: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, hover: 'yes' })).toBeUndefined()
    expect(parseBarMessage({ ...message, focused: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, layer: 'desktop' })).toBeUndefined()
    expect(parseBarMessage(null)).toBeUndefined()
  })
})

it('rejects malformed agent counts, names and empty groups before forwarding', () => {
  for (const sample of [[], [{ harness: 'Codex', count: 0 }], [{ harness: 'x\ny', count: 1 }]]) {
    expect(watchersSchema.safeParse({ sample }).success).toBe(false)
  }
})
