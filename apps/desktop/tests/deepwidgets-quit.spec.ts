/** The quit request of the main panel (main_widget.panel), parsed at the IPC boundary. */
import { describe, expect, it } from 'vitest'
import { QUIT_MESSAGE, parseQuitRequest } from '../src/deepwidgets-quit.ts'

describe('the quit request of the panel (main_widget.panel)', () => {
  it('reads a quit request and refuses a message that is not one', () => {
    expect(parseQuitRequest({ type: QUIT_MESSAGE, callId: 2 })).toEqual({ callId: 2 })
    expect(parseQuitRequest({ type: QUIT_MESSAGE, callId: 1.5 })).toBeUndefined()
    expect(parseQuitRequest({ type: 'deepwidgets-login-item', callId: 2 })).toBeUndefined()
    expect(parseQuitRequest(null)).toBeUndefined()
  })
})
