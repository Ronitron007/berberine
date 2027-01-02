import { describe, expect, it, vi } from 'vitest'
import { answer, chosen, DATA, endWindow, host, hostGone, pickable, push, screenState, settled, SLUG, start, windowFrame } from './berberine-windows-harness.ts'

describe('Close in the header (window_manager.header.close)', () => {
  const TURN_OFF = { action: 'turnOff', args: { slug: SLUG } }

  it('takes the window off the screen at once, turns the widget off one time, and ends the window with no dock item', async () => {
    const window = await start()
    chosen.close()
    chosen.close()
    expect(window.visible, 'the window goes before the Host answers').toBe(false)
    await vi.waitFor(() => { expect(host.posts).toEqual([TURN_OFF]) })
    expect(host.paths).toEqual(['/api/widgets/main/call'])
    push({ type: 'removed', slug: SLUG })
    answer('turned-off')
    await vi.waitFor(() => { expect(window.destroyed).toBe(true) })
    await settled()
    expect(screenState.dock.slugs).toEqual([])
    expect(host.posts).toHaveLength(1)
    expect(screenState.windows).toHaveLength(1)
  })

  it('stays off the screen when a frame of the widget comes before the Host ends it', async () => {
    const window = await start()
    chosen.close()
    push(windowFrame(false))
    await settled()
    expect(window.visible).toBe(false)
    answer('turned-off')
    await vi.waitFor(() => { expect(window.destroyed).toBe(true) })
  })

  it('ends the window at the answer, so a lost removed frame does not keep the next window hidden', async () => {
    const window = await start()
    chosen.close()
    await vi.waitFor(() => { expect(host.answers).toHaveLength(1) })
    answer('turned-off')
    await vi.waitFor(() => { expect(window.destroyed).toBe(true) })
    push({ type: 'hello', slugs: [SLUG], windows: { [SLUG]: DATA } })
    await vi.waitFor(() => { expect(screenState.windows[1]?.visible).toBe(true) })
  })

  it('shows the next window after a refusal, when the closing window ended by itself', async () => {
    await start()
    chosen.close()
    await vi.waitFor(() => { expect(host.answers).toHaveLength(1) })
    endWindow()
    answer('change-failed')
    await settled()
    push(windowFrame(false))
    await vi.waitFor(() => { expect(screenState.windows[1]?.visible).toBe(true) })
  })

  it('leaves a closing window out of Minimise all and the switcher', async () => {
    await start()
    expect(pickable()).toEqual({ shortcuts: [SLUG], switcher: [SLUG] })
    chosen.close()
    expect(pickable()).toEqual({ shortcuts: [], switcher: [] })
    await vi.waitFor(() => { expect(host.answers).toHaveLength(1) })
    answer('change-failed')
    await vi.waitFor(() => { expect(pickable()).toEqual({ shortcuts: [SLUG], switcher: [SLUG] }) })
  })

  it('opens on the screen again after Turn on, also when Turn on comes before the answer of Close', async () => {
    await start()
    chosen.close()
    await vi.waitFor(() => { expect(host.answers).toHaveLength(1) })
    push({ type: 'removed', slug: SLUG })
    push({ type: 'added', slug: SLUG, window: DATA })
    await vi.waitFor(() => { expect(screenState.windows[1]?.visible).toBe(true) })
    answer('turned-off')
    await settled()
    expect(screenState.windows[1]?.visible).toBe(true)
  })

  it('shows the window again and logs the reason when the Host refuses, and a second Close works', async () => {
    const window = await start()
    chosen.close()
    await vi.waitFor(() => { expect(host.answers).toHaveLength(1) })
    answer('change-failed')
    await vi.waitFor(() => { expect(window.visible).toBe(true) })
    expect(vi.mocked(console.warn).mock.calls[0]?.map(String).join(' ')).toMatch(/Close in the header did not turn raced off.*change-failed/u)
    chosen.close()
    await vi.waitFor(() => { expect(host.posts).toEqual([TURN_OFF, TURN_OFF]) })
    expect(window.visible).toBe(false)
  })

  it('shows the window again when the Host is down', async () => {
    const window = await start()
    hostGone()
    chosen.close()
    await settled()
    expect(window.visible).toBe(true)
    expect(window.shows, 'the window went and came back').toBe(2)
    expect(host.posts).toEqual([])
  })
})
