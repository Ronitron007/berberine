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
      'drag-start', 'drag-end', 'more', 'dismiss', 'layer', 'reset', 'minimise', 'close', 'header-double-click', 'unlock',
    ]
    expect(commands.map(parseBarCommand)).toEqual(commands)
    const unknown = [undefined, 'hide', 'hover', 'chip-press', 'lock', 1, { kind: 'layer' }]
    expect(unknown.map(parseBarCommand)).toEqual(unknown.map(() => undefined))
    const message = { layer: 'normal', title: 'Sample', watching: false, watcherLabel: '', watcherTip: '', locked: true, menu: true, hover: true, focused: false, back: false }
    expect(parseBarMessage(message)).toEqual(message)
    expect(parseBarMessage({ ...message, locked: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, title: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, hover: 'yes' })).toBeUndefined()
    expect(parseBarMessage({ ...message, focused: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, back: undefined })).toBeUndefined()
    expect(parseBarMessage({ ...message, layer: 'desktop' })).toBeUndefined()
    expect(parseBarMessage(null)).toBeUndefined()
  })
})

it('rejects malformed agent counts, names and empty groups before forwarding', () => {
  for (const sample of [[], [{ harness: 'Codex', count: 0 }], [{ harness: 7, count: 1 }]]) {
    expect(watchersSchema.safeParse({ sample }).success).toBe(false)
  }
})

describe('the room for the back (window_manager.back)', () => {
  it('needs a window that can show a setting under the header', async () => {
    const { backFits } = await import('../src/berberine-window-header.ts')
    expect([backFits({ width: 240, height: 148 }), backFits({ width: 239, height: 148 }), backFits({ width: 240, height: 147 })]).toEqual([true, false, false])
  })
})
