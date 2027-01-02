import { describe, expect, it, vi } from 'vitest'
import { answer, chosen, DATA, host, hostGone, push, quit, screenState, settled, SLUG, start, type ShownWindow, windowFrame } from './berberine-windows-harness.ts'

describe('an operator choice that waits for the Host', () => {
  it('MirrorConverges: the window takes the record again after the answer, when the frames came first', async () => {
    const window = await start()
    chosen.minimise()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    expect(window.visible).toBe(false)
    push(windowFrame(true))
    push(windowFrame(false))
    await settled()
    expect(window.visible, 'the Minimise waits, so it wins over the frame of the Open').toBe(false)
    answer('stored')
    await vi.waitFor(() => { expect(window.visible, 'the record says open').toBe(true) })
  })

  it('does not show a minimised window for a moment when the answer comes before the frame of the Minimise', async () => {
    const window = await start()
    const shows = window.shows
    chosen.minimise()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    answer('stored')
    await settled()
    expect(window.visible, 'the frame of the Minimise is still on its way').toBe(false)
    push(windowFrame(true))
    await settled()
    expect(window.visible).toBe(false)
    expect(window.shows, 'the window never showed after the Minimise').toBe(shows)
  })

  it('shows no window again when a stored answer comes after the app quit', async () => {
    const window = await start()
    chosen.minimise()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    push(windowFrame(true))
    push(windowFrame(false))
    await settled()
    const shows = window.shows
    quit()
    answer('stored')
    await settled()
    expect(window.visible, 'a quit hides each window').toBe(false)
    expect(window.shows).toBe(shows)
  })

  it('RemoveForgets: a Minimise that waited during the Remove of main does not reach the next widget of the slug', async () => {
    await start()
    chosen.minimise()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    push({ type: 'removed', slug: SLUG })
    await vi.waitFor(() => { expect(screenState.windows[0]?.destroyed).toBe(true) })
    answer('no-window')
    await settled()
    push({ type: 'added', slug: SLUG, window: DATA })
    await vi.waitFor(() => { expect(screenState.windows).toHaveLength(2) })
    await vi.waitFor(() => { expect(screenState.windows[1]?.visible, 'the new widget shows').toBe(true) })
    await settled()
    expect(host.posts, 'no POST sends the old Minimise').toEqual([{ minimised: true }])
  })

  it('a stored answer of a send of the removed widget does not settle a Minimise of the next widget', async () => {
    await start()
    chosen.minimise()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    push({ type: 'removed', slug: SLUG })
    push({ type: 'added', slug: SLUG, window: DATA })
    await vi.waitFor(() => { expect(screenState.windows[1]?.visible, 'the new widget shows').toBe(true) })
    chosen.minimise()
    expect(screenState.windows[1]?.visible).toBe(false)
    answer('stored')
    await vi.waitFor(() => { expect(host.posts, 'the new Minimise goes to the Host').toEqual([{ minimised: true }, { minimised: true }]) })
  })
})

describe('a Minimise and an Open by an agent (window_manager.agent_minimise)', () => {
  it('hides the window, and the open shows it one time with no focus', async () => {
    const window = await start()
    const before = window.shows
    push(windowFrame(true))
    await settled()
    expect(window.visible).toBe(false)
    push(windowFrame(false))
    await settled()
    expect(window.visible).toBe(true)
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([])
  })

  it('brings a window on screen above the other windows with no focus at a `front` frame, and not at a `window` frame (agent_fixes.app)', async () => {
    const window = await start()
    const before = window.shows
    push(windowFrame(false))
    await settled()
    expect(window.shows, 'a window frame does not raise the window').toBe(before)
    push({ type: 'front', slug: SLUG })
    await settled()
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([])
  })

  it('raises only the window that the `front` frame names (agent_fixes.app)', async () => {
    const named = await start()
    push({ type: 'added', slug: 'other', window: DATA })
    await vi.waitFor(() => { expect(screenState.windows).toHaveLength(2) })
    const other = screenState.windows[1]!
    await vi.waitFor(() => { expect(other.visible).toBe(true) })
    const before = { named: named.shows, other: other.shows }
    push({ type: 'front', slug: SLUG })
    await settled()
    expect({ named: named.shows, other: other.shows }).toEqual({ named: before.named + 1, other: before.other })
  })

  it('leaves a window in the dock at a `front` frame, also while the Minimise of the operator waits (agent_fixes.app)', async () => {
    const window = await start()
    const before = window.shows
    chosen.minimise()
    push({ type: 'front', slug: SLUG })
    push({ type: 'front', slug: 'other' })
    await settled()
    expect(window.visible).toBe(false)
    expect(window.shows).toBe(before)
  })

  it('shows the window one time with no focus after an operator Minimise that waited, when the record ends at open', async () => {
    const window = await start()
    const before = window.shows
    chosen.minimise()
    await vi.waitFor(() => { expect(host.posts).toEqual([{ minimised: true }]) })
    push(windowFrame(true))
    push(windowFrame(false))
    await settled()
    expect(window.visible, 'the Minimise waits for its answer').toBe(false)
    answer('stored')
    await settled()
    expect(window.visible).toBe(true)
    expect(window.shows).toBe(before + 1)
    expect(window.focuses).toBe(0)
    expect(host.posts).toEqual([{ minimised: true }])
  })
})

describe('Close of a dock item (dock.window.menu)', () => {
  async function docked(): Promise<ShownWindow> {
    const window = await start()
    push(windowFrame(true))
    await vi.waitFor(() => { expect(screenState.dock.slugs).toEqual([SLUG]) })
    return window
  }

  it('calls turnOff of main one time, and the item goes when the Host says that the widget is off', async () => {
    const window = await docked()
    screenState.dock.owner?.turnOff(SLUG)
    await vi.waitFor(() => { expect(host.posts).toEqual([{ action: 'turnOff', args: { slug: SLUG } }]) })
    expect(host.paths).toEqual(['/api/widgets/main/call'])
    expect(screenState.dock.slugs, 'the Host did not turn the widget off yet').toEqual([SLUG])
    push({ type: 'removed', slug: SLUG })
    answer('turned-off')
    await vi.waitFor(() => { expect(screenState.dock.slugs).toEqual([]) })
    await settled()
    expect(window.destroyed).toBe(true)
    expect(host.posts).toHaveLength(1)
    expect(console.warn).not.toHaveBeenCalled()
    push({ type: 'added', slug: SLUG, window: { ...DATA, minimised: true } })
    await vi.waitFor(() => { expect(screenState.dock.slugs).toEqual([SLUG]) })
    expect(screenState.windows[1]?.visible).toBe(false)
  })

  it('logs a refusal of the Host and leaves the item in the dock', async () => {
    await docked()
    screenState.dock.owner?.turnOff(SLUG)
    await vi.waitFor(() => { expect(host.answers).toHaveLength(1) })
    answer('change-failed')
    await vi.waitFor(() => { expect(console.warn).toHaveBeenCalledTimes(1) })
    expect(vi.mocked(console.warn).mock.calls[0]?.map(String).join(' ')).toMatch(/did not turn raced off.*change-failed/u)
    expect(screenState.dock.slugs).toEqual([SLUG])
  })

  it('logs a Close while the Host is down, sends nothing, and leaves the item in the dock', async () => {
    await docked()
    hostGone()
    screenState.dock.owner?.turnOff(SLUG)
    await settled()
    expect(vi.mocked(console.warn).mock.calls.map(call => call.map(String).join(' '))).toEqual([expect.stringMatching(/did not turn raced off.*not ready/u)])
    expect(host.posts).toEqual([])
    expect(screenState.dock.slugs).toEqual([SLUG])
  })
})

describe('the report that a window came on screen', () => {
  it('comes at the first show and at each open, and not for a frame of a window that is on screen already', async () => {
    await start()
    expect(host.uses).toEqual(['shown'])
    push(windowFrame(false))
    push(windowFrame(true))
    await settled()
    expect(host.uses).toEqual(['shown'])
    push(windowFrame(false))
    await vi.waitFor(() => { expect(host.uses).toEqual(['shown', 'shown']) })
  })

  it('does not come for a window that loads while it is minimised', async () => {
    const window = await start()
    push({ type: 'added', slug: 'docked', title: 'docked', window: { ...DATA, minimised: true } })
    await vi.waitFor(() => { expect(screenState.windows.at(-1)).not.toBe(window) })
    await settled()
    expect(host.uses).toEqual(['shown'])
  })
})
