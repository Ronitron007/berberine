import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { CallProvider } from '@berberine/widget-kit'
import { describe, expect, it, vi } from 'vitest'
import { ConnectAppsView } from '../src/main-widget/connect.tsx'
import { requestText } from '../src/setup/request.ts'
import { FIXED, added, app, askText, click, goOn, pick, render, restart, stepOf, stubMain, tried, unmount } from './setup-fixture.mjs'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

describe('first_run.wizard.steps: the walk with a stub of main', () => {
  it('goes Welcome, Pick, Connect, Pick widgets, Ask, Done, and moves on only at a press', async () => {
    const main = stubMain()
    main.state.widgets.push({ slug: 'handoff', title: 'Sync', status: { kind: 'live' }, agent: true })
    const { node, close, frame } = await render(main)
    expect(stepOf(node)).toBe('welcome')
    expect(node.querySelectorAll('.brnes-dot')).toHaveLength(6)
    expect(node.querySelector('[data-brne=setup-back]').disabled).toBe(true)
    await click(node.querySelector('[data-brne=setup-start]'))
    expect(stepOf(node)).toBe('pick')
    await click(pick(node, 'cursor'))
    expect(stepOf(node)).toBe('connect')
    const row = node.querySelector('[data-brne=connect-app][data-app=cursor]')
    expect(row.dataset.state).toBe('not-connected')
    const fold = row.querySelector('[data-brne=connect-preview]').closest('details')
    expect([fold.open, fold.querySelector('summary').textContent]).toEqual([false, 'Details'])
    expect(restart(node)).toBeNull()

    await click(row.querySelector('[data-brne=connect]'))
    await frame()
    expect(node.querySelector('[data-brne=setup-added-button]').textContent).toBe('Added')
    const details = node.querySelector('[data-brne=setup-row-details]')
    expect(details.open).toBe(false)
    expect(details.querySelector('[data-brne=connect-app][data-app=cursor]').dataset.state).toBe('waiting')
    expect(restart(node).dataset.state).toBe('ask')
    expect(restart(node).querySelector('[data-brne=connect-after-add]').textContent).toBe('Quit Cursor, then open it again.')
    expect(goOn(node).textContent).toBe('I have restarted')

    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await frame()
    expect(stepOf(node)).toBe('connect')
    expect(restart(node).dataset.state).toBe('connected')
    expect(restart(node).textContent).toContain('Connected to Cursor.')
    await click(goOn(node))

    expect(stepOf(node)).toBe('widgets')
    expect(node.querySelector('.brnes-title').textContent).toBe('What widgets would you like to try?')
    const cards = [...node.querySelectorAll('[data-brne=setup-widget]')]
    expect(cards.map((card) => [card.dataset.widget, card.dataset.picked])).toEqual([['handoff', 'false'], ['canvas', 'false'], ['scene-slot', 'false'], ['morning', 'false']])
    await click(cards[3])
    await click(cards[0])
    await click(node.querySelector('[data-brne=setup-widgets-next]'))

    expect(stepOf(node)).toBe('ask')
    expect(askText(node)).toBe(requestText(new Set(['handoff', 'morning'])))
    expect(node.querySelector('[data-brne=setup-unheard]')).toBeNull()
    main.state.widgets.push({ slug: 'pomodoro', title: 'Pomodoro', status: { kind: 'live' }, agent: true })
    await frame()
    expect(stepOf(node)).toBe('ask')
    await click(node.querySelector('[data-brne=setup-asked]'))

    expect(stepOf(node)).toBe('done')
    const open = [...node.querySelectorAll('[data-brne=setup-open-widget]')]
    expect(open.map((item) => item.textContent)).toEqual(['Open Sync'])
    await click(open[0])
    expect(main.state.calls.some((call) => call.name === 'open' && call.args.slug === 'handoff' && call.args.front === true)).toBe(true)
    expect(main.writes()).toEqual([{ status: 'done', step: 'done' }])
    expect(node.querySelector('[data-brne=setup-skip]')).toBeNull()
    await click(node.querySelector('[data-brne=setup-finish]'))
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('shows Claude first, the other apps under Other apps with Installed first, and Other MCP agent last; the search filters', async () => {
    const { node } = await render(stubMain())
    await click(node.querySelector('[data-brne=setup-start]'))
    expect(node.querySelector('.brnes-title').textContent).toBe('Which chat app do you use on this Mac?')
    expect([...node.querySelectorAll('[data-brne=setup-featured] [data-brne=setup-agent]')].map((item) => item.textContent)).toEqual([expect.stringContaining('Claude')])
    const ids = () => [...node.querySelectorAll('[data-brne=setup-agents] [data-brne=setup-agent]')].map((item) => item.dataset.app)
    expect(ids()).toEqual(['cursor', 'hermes', 'other'])
    expect(pick(node, 'cursor').querySelector('[data-brne=setup-installed]')).not.toBeNull()
    expect(pick(node, 'claude-desktop').querySelector('[data-brne=setup-installed]')).toBeNull()
    const field = node.querySelector('[data-brne=connect-search]')
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    act(() => { setValue.call(field, 'HER'); field.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(ids()).toEqual(['hermes', 'other'])
    expect(node.querySelector('[data-brne=setup-other]').open).toBe(true)
  })

  it('with another app connected, goes from Connect to Ask with the general text, and Back returns to Connect', async () => {
    const main = stubMain()
    Object.assign(main.state.apps.find((item) => item.id === 'hermes'), { entry: true, command: FIXED, lastRequestAt: Date.now() })
    const { node } = await added(main)
    expect(node.querySelectorAll('.brnes-dot')).toHaveLength(5)
    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await tried(goOn(node))
    expect(stepOf(node)).toBe('ask')
    expect(askText(node)).toBe(requestText(new Set()))
    await click(node.querySelector('[data-brne=setup-back]'))
    expect(stepOf(node)).toBe('connect')
    await click(node.querySelector('[data-brne=setup-repick]'))
    expect(stepOf(node)).toBe('pick')
  })

  it('an app that is connected already counts as the first one when it is the picked one', async () => {
    const main = stubMain()
    Object.assign(main.state.apps.find((item) => item.id === 'hermes'), { entry: true, command: FIXED, lastRequestAt: Date.now() })
    const { node } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'hermes'))
    expect(restart(node).dataset.state).toBe('connected')
    await click(goOn(node))
    expect(stepOf(node)).toBe('widgets')
  })
})

describe('first_run.wizard.first_start: the record writes', () => {
  it('Skip setup writes skipped with the step that shows, and closes the window', async () => {
    const main = stubMain()
    const { node, close } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(node.querySelector('[data-brne=setup-skip]'))
    expect(main.writes()).toEqual([{ status: 'skipped', step: 'pick' }])
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('the hide of the page sends the step that shows', async () => {
    const { node, sent } = await render(stubMain())
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'cursor'))
    expect(stepOf(node)).toBe('connect')
    window.dispatchEvent(new Event('pagehide'))
    expect(sent).toEqual([{ name: 'finishFirstRun', args: { status: 'skipped', step: 'connect' } }])
  })

  it('the hide of the page before the end sends skipped one time, and after Done it sends nothing', async () => {
    const main = stubMain()
    const early = await render(main)
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pagehide'))
    expect(early.sent).toEqual([{ name: 'finishFirstRun', args: { status: 'skipped', step: 'welcome' } }])
    unmount()

    const main2 = stubMain()
    Object.assign(main2.state.apps.find((item) => item.id === 'hermes'), { entry: true, command: FIXED, lastRequestAt: Date.now() })
    const late = await render(main2)
    await click(late.node.querySelector('[data-brne=setup-start]'))
    await click(pick(late.node, 'hermes'))
    await click(goOn(late.node))
    await click(late.node.querySelector('[data-brne=setup-widgets-next]'))
    await click(late.node.querySelector('[data-brne=setup-asked]'))
    expect(stepOf(late.node)).toBe('done')
    expect(main2.writes()).toEqual([{ status: 'done', step: 'done' }])
    window.dispatchEvent(new Event('pagehide'))
    expect(late.sent).toEqual([])
  })
})

describe('first_run.wizard.steps: a custom agent in the step Connect', () => {
  it('keeps the agent at the copy, folds its row, asks for a restart, and shows its first call', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true })
    const main = stubMain()
    const { node, frame } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'other'))
    expect(stepOf(node)).toBe('connect')
    const field = node.querySelector('[data-brne=custom-name]')
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    act(() => { setValue.call(field, 'Goose'); field.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(node.querySelector('[data-brne=custom-json]').textContent).toContain('"goose"')
    await click(node.querySelector('[data-brne=copy-custom-json]'))
    await frame()
    expect(main.state.calls.some((call) => call.name === 'addCustomAgent' && call.args.name === 'Goose')).toBe(true)
    const details = node.querySelector('[data-brne=setup-row-details]')
    expect(details.open).toBe(false)
    expect(details.querySelector('[data-brne=custom-agent][data-app=goose]').dataset.state).toBe('waiting')
    expect(restart(node).dataset.state).toBe('ask')
    expect(goOn(node).textContent).toBe('I have restarted')
    expect(node.querySelector('.brnes-title').textContent).toBe('Connect Goose')
    expect(node.textContent).toContain('Paste the entry that you copied into the MCP config of Goose.')
    expect(node.querySelector('[data-brne=setup-added-button]').textContent).toBe('Copied')
    expect(restart(node).textContent).toContain('Restart Goose, or start a new chat in it.')

    main.state.custom.agents[0].lastRequestAt = Date.now()
    await frame()
    expect(stepOf(node)).toBe('connect')
    expect(restart(node).textContent).toContain('Connected to Goose.')
    expect(node.textContent).not.toContain('Paste the entry that you copied')
  })

  it('the Connect tab shows the same check on a custom agent that waits for 60 s', () => {
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    const custom = { adapterPath: FIXED, agents: [{ id: 'goose', name: 'Goose', addedAt: Date.now() - 61_000 }], check: { state: 'done', startedAt: 1, endedAt: 2, result: { ok: false, code: 'no-answer', message: 'no answer' } } }
    act(() => { root.render(h(CallProvider, { tools: stubMain().tools }, h(ConnectAppsView, { apps: [], custom, refresh: () => {} }))) })
    const row = node.querySelector('[data-brne=custom-agent][data-app=goose]')
    expect(row.querySelector('[data-brne=check-adapter]')).not.toBeNull()
    expect(row.querySelector('[data-brne=check-error]').dataset.code).toBe('no-answer')
    act(() => { root.unmount() })
    node.remove()
  })
})

describe('first_run.wizard.plain and first_run.connect.prereq: Claude and ChatGPT', () => {
  const featured = (main) => {
    main.state.apps = [app('claude-desktop', 'Claude Desktop', true), { ...app('codex', 'Codex and ChatGPT desktop', true), missing: 'codex' }, app('cursor', 'Cursor', false)]
    return main
  }

  it('marks an entry of another adapter Needs repair, with the same words as the row of the step Connect', async () => {
    const main = featured(stubMain())
    Object.assign(main.state.apps[0], { entry: true, command: '/Users/me/.old-home/bin/berberine-mcp' })
    const { node } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    const choice = pick(node, 'claude-desktop')
    expect([choice.dataset.mark, choice.querySelector('.brnes-mark').textContent]).toEqual(['needs-repair', 'Needs repair'])
    await click(choice)
    const row = node.querySelector('[data-brne=connect-app][data-app=claude-desktop]')
    expect([row.dataset.state, row.textContent.includes('Needs repair')]).toEqual(['needs-repair', true])
  })

  it('names the apps Claude and ChatGPT, marks a missing CLI Needs setup, and turns Connect off until Check again finds it', async () => {
    const main = featured(stubMain())
    const { node, frame } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    const choices = [...node.querySelectorAll('[data-brne=setup-featured] [data-brne=setup-agent]')]
    expect(choices.map((item) => [item.dataset.app, item.querySelector('.brnes-choice-name').textContent, item.dataset.mark])).toEqual([
      ['claude-desktop', 'Claude', 'installed'], ['codex', 'ChatGPT', 'needs-setup'],
    ])
    await click(pick(node, 'codex'))
    expect(node.querySelector('.brnes-title').textContent).toBe('Connect ChatGPT')
    expect(node.textContent).toContain('ChatGPT and Codex share it')
    expect(node.querySelector('[data-brne=setup-prereq]').textContent).toContain('ChatGPT needs one more setup step on this Mac.')
    expect(node.querySelector('[data-brne=connect-app][data-app=codex] [data-brne=connect]').disabled).toBe(true)

    delete main.state.apps[1].missing
    await click(node.querySelector('[data-brne=setup-check-again]'))
    expect(node.querySelector('[data-brne=setup-prereq]')).toBeNull()
    expect(node.querySelector('[data-brne=connect-app][data-app=codex] [data-brne=connect]').disabled).toBe(false)
    await click(node.querySelector('[data-brne=connect-app][data-app=codex] [data-brne=connect]'))
    await frame()
    expect(restart(node)).not.toBeNull()
  })

  it('a valid entry with no CLI is not blocked, and shows the restart part', async () => {
    const main = featured(stubMain())
    Object.assign(main.state.apps[1], { entry: true, command: FIXED })
    const { node } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'codex'))
    expect(node.querySelector('[data-brne=setup-prereq]')).toBeNull()
    expect(restart(node)).not.toBeNull()
  })

  it('with no chat app found, says what is needed and offers Set up later', async () => {
    const main = stubMain()
    main.state.apps = main.state.apps.map((item) => ({ ...item, found: false }))
    const { node } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    expect(node.querySelector('[data-brne=setup-none-found]').textContent).toContain('berberine needs a chat app on this Mac.')
    await click(node.querySelector('[data-brne=setup-later]'))
    expect(main.writes()).toEqual([{ status: 'skipped', step: 'pick' }])
  })

  it('a failed copy says how to copy by hand', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true })
    const main = stubMain()
    main.state.apps.find((item) => item.id === 'hermes').open = false
    const { node } = await added(main, 'hermes')
    await click(goOn(node))
    await click(node.querySelector('[data-brne=setup-widgets-next]'))
    await click(node.querySelector('[data-brne=setup-request-copy]'))
    expect(node.querySelector('[data-brne=setup-copy-note]').textContent).toBe('Copy did not work. Select the message and press ⌘C.')
  })
})
