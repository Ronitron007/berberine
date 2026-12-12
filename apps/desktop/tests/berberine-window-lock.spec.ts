/**
 * The unlock of a click on the lock mark of the header (window_manager.header): the window moves again, and the Host
 * gets `locked` false as an operator choice, as from the lock control of the panel. The header page and the bar have
 * their own specs.
 */
import { describe, expect, it, vi } from 'vitest'
import { unlockChosen } from '../src/berberine-window-lock.ts'
import { choiceBody, newWindowData, type PendingChoice } from '../src/berberine-window-place.ts'

/** A widget window that records its movable calls. */
function fakeWindow(destroyed = false) {
  return { isDestroyed: () => destroyed, setMovable: vi.fn<(movable: boolean) => void>() }
}

describe('the unlock of the lock mark', () => {
  it('unlocks a locked window at once and sends locked false to the Host', () => {
    const window = fakeWindow()
    const data = { ...newWindowData(), locked: true, layer: 'normal' as const }
    const choices: PendingChoice[] = []
    unlockChosen(window, data, (choice) => { choices.push(choice) })
    expect(data).toMatchObject({ locked: false, layer: 'normal' })
    expect(window.setMovable.mock.calls).toEqual([[true]])
    expect(choices).toEqual([{ locked: false }])
    // The body of POST /api/widget-windows/<slug> is the command `lock` with the value false.
    expect(choices.map(choiceBody)).toEqual([{ locked: false }])
  })

  it('changes nothing for a window that is not locked, is gone, or has no data, and never locks a window', () => {
    const choose = vi.fn<(choice: PendingChoice) => void>()
    const open = fakeWindow()
    const unlocked = newWindowData()
    unlockChosen(open, unlocked, choose)
    expect(unlocked.locked).toBe(false)
    const gone = fakeWindow(true)
    const locked = { ...newWindowData(), locked: true }
    unlockChosen(gone, locked, choose)
    expect(locked.locked).toBe(true)
    unlockChosen(undefined, locked, choose)
    unlockChosen(open, undefined, choose)
    expect(choose).not.toHaveBeenCalled()
    expect(open.setMovable).not.toHaveBeenCalled()
    expect(gone.setMovable).not.toHaveBeenCalled()
  })
})
