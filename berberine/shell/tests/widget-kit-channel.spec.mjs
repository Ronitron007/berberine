import { openChannel } from '@berberine/widget-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('an action call that fails is not sent again, because an action must not run twice', () => {
  it.each([
    ['the host does not answer', () => Promise.reject(new TypeError('Failed to fetch')), 'the host did not answer: Failed to fetch'],
    ['the host answers with 500', () => Promise.resolve(Response.json({ error: { message: 'stopped' } }, { status: 500 })), 'stopped'],
    ['the host answers with 503 and no body', () => Promise.resolve(new Response('', { status: 503 })), 'HTTP 503'],
  ])('%s', async (_case, answer, text) => {
    vi.useFakeTimers()
    const fetch = vi.fn(answer)
    vi.stubGlobal('fetch', fetch)
    const call = openChannel('sample').tools.callTool({ name: 'add', arguments: {} })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await call).toEqual({ isError: true, content: [{ type: 'text', text }] })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
