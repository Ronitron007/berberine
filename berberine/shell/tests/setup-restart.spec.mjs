import { describe, expect, it, vi } from 'vitest'
import { requestText } from '../src/setup/request.ts'
import { added, click, goOn, restart, stepOf, stubMain, tried } from './setup-fixture.mjs'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

describe('setup_flow.connect: the restart part', () => {
  it('asks again at the first press with no call, and at the second press goes on with a note that leaves at the first call', async () => {
    const main = stubMain()
    const { node, frame } = await added(main)
    await tried(goOn(node))
    expect(stepOf(node)).toBe('connect')
    expect(restart(node).dataset.state).toBe('silent')
    expect(restart(node).textContent).toContain("We still can't hear from Cursor. Can you make sure it restarted? Look for berberine in Cursor.")
    expect(restart(node).querySelector('[data-brne=check-adapter]')).not.toBeNull()

    await tried(goOn(node))
    expect(stepOf(node)).toBe('widgets')
    await click(node.querySelector('[data-brne=setup-widgets-next]'))
    expect(node.querySelector('[data-brne=setup-unheard]').textContent).toContain('berberine still has not heard from Cursor, so this might not work.')
    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await frame()
    expect(node.querySelector('[data-brne=setup-unheard]')).toBeNull()
  })

  it('reads the state again at the press, so a call that the page has not seen yet counts', async () => {
    const main = stubMain()
    const { node } = await added(main)
    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    expect(restart(node).dataset.state).toBe('ask')
    await tried(goOn(node))
    expect(stepOf(node)).toBe('widgets')
  })

  it('a press that still checks does nothing after the user goes back', async () => {
    const main = stubMain()
    const { node } = await added(main)
    await tried(goOn(node))
    await tried(goOn(node), () => node.querySelector('[data-brne=setup-back]').click())
    expect(stepOf(node)).toBe('pick')
  })

  it('shows a call by itself while the page waits, with no press and no frame of the host', async () => {
    const main = stubMain()
    const { node } = await added(main)
    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await vi.waitFor(() => { expect(restart(node).dataset.state).toBe('connected') }, { timeout: 3_000 })
    expect(stepOf(node)).toBe('connect')
  })

  it('a call from before the add does not count', async () => {
    const main = stubMain()
    Object.assign(main.state.apps.find((item) => item.id === 'cursor'), { lastRequestAt: Date.now() - 600_000 })
    const { node } = await added(main)
    expect(restart(node).dataset.state).toBe('ask')
    await tried(goOn(node))
    expect(restart(node).dataset.state).toBe('silent')
  })

  it('asks for no restart when the app is not open, and Ask says to open it first', async () => {
    const main = stubMain()
    main.state.apps.find((item) => item.id === 'cursor').open = false
    const { node } = await added(main)
    expect(restart(node).dataset.state).toBe('closed')
    expect(restart(node).textContent).toContain('Cursor is not open, so it needs no restart.')
    await click(goOn(node))
    await click(node.querySelector('[data-brne=setup-widgets-next]'))
    expect(node.textContent).toContain('Open Cursor first.')
    expect(node.querySelector('[data-brne=setup-unheard]')).toBeNull()
  })

  it('asks for the restart when the host can not tell if the app is open', async () => {
    const main = stubMain()
    delete main.state.apps.find((item) => item.id === 'cursor').open
    const { node } = await added(main)
    expect(restart(node).dataset.state).toBe('ask')
  })

  it('an app that needs only a new chat goes on at the first press, and Ask gives its hint', async () => {
    const main = stubMain()
    main.state.apps.find((item) => item.id === 'hermes').noRestart = true
    const { node } = await added(main, 'hermes')
    expect(restart(node).dataset.state).toBe('no-restart')
    await click(goOn(node))
    await click(node.querySelector('[data-brne=setup-widgets-next]'))
    expect(node.querySelector('[data-brne=setup-tip]').textContent).toBe('Look for berberine in Hermes.')
  })
})

describe('setup_flow.request: the text to copy', () => {
  it('has the general part always, and one part for each pick in the order of the cards', () => {
    const all = ['handoff', 'canvas', 'scene-slot', 'morning']
    const named = (text) => all.filter((slug) => text.includes(`"${slug}"`))
    const texts = Array.from({ length: 16 }, (_, bits) => {
      const picks = all.filter((_slug, at) => (bits & (1 << at)) !== 0)
      const text = requestText(new Set([...picks].reverse()))
      expect(named(text)).toEqual(picks)
      expect(picks.map((slug) => text.indexOf(`"${slug}"`))).toEqual(picks.map((slug) => text.indexOf(`"${slug}"`)).sort((a, b) => a - b))
      expect(text).toContain('Call berberine_modes first')
      return text
    })
    expect(new Set(texts).size).toBe(16)
  })
})
