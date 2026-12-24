import { EventEmitter } from 'node:events'
import type { InputEvent } from 'electron'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reportPageUse, type WindowUseMessage } from '../src/berberine-window-use.ts'

const MINUTE_MS = 60 * 1000
let messages: WindowUseMessage[]
let input: (event: { type: string, modifiers?: string[], keyCode?: string }) => void

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T12:00:10Z') })
  messages = []
  const page = new EventEmitter()
  reportPageUse(page, 'notes', (message) => { messages.push(message) })
  input = (event) => { page.emit('input-event', {}, event as InputEvent) }
})

afterEach(() => { vi.useRealTimers() })

it.each(['mouseDown', 'mouseWheel', 'touchStart', 'rawKeyDown', 'keyDown'])('reports the input %s with the slug only', (type) => {
  input({ type, keyCode: 'x', modifiers: ['shift'] })
  expect(messages).toEqual([{ type: 'berberine-window-use', slug: 'notes', did: 'used' }])
})

it('reports at most one time in a minute', () => {
  for (let i = 0; i < 20; i += 1) input({ type: 'mouseWheel' })
  expect(messages).toHaveLength(1)
  vi.advanceTimersByTime(MINUTE_MS)
  input({ type: 'mouseDown' })
  expect(messages).toHaveLength(2)
})

it.each([{ type: 'mouseMove' }, { type: 'mouseEnter' }, { type: 'mouseUp' }, { type: 'keyUp' }, { type: 'rawKeyDown', modifiers: ['meta'] }, { type: 'rawKeyDown', modifiers: ['control', 'alt'] }])('does not report a move or a key of the app: %o', (event) => {
  input(event)
  expect(messages).toEqual([])
})
