import { followKeyboard } from '@berberine/widget-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('the mark of a window that does not have the keyboard', () => {
  let stop
  afterEach(() => { stop?.(); vi.restoreAllMocks() })
  const marked = () => document.documentElement.hasAttribute('data-inactive')

  it('comes and goes with the keyboard', () => {
    const keyboard = vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    stop = followKeyboard()
    expect(marked()).toBe(true)
    keyboard.mockReturnValue(true)
    window.dispatchEvent(new Event('focus'))
    expect(marked()).toBe(false)
    keyboard.mockReturnValue(false)
    window.dispatchEvent(new Event('blur'))
    expect(marked()).toBe(true)
  })
})
