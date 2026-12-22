/**
 * The setup wizard (spec first_run, parts first_run.wizard.steps, first_run.wizard.examples, and the record writes of
 * first_run.wizard.first_start, unit first_run.wizard). The wizard renders in jsdom with a stub of main. It walks
 * Welcome, Choose your chat app, Connect, and Done. The write of Connect shows the first request at once
 * (first_run.wizard.first_request). A first call shows Connected and keeps the request, and only a stub new widget moves
 * the wizard to Done. Done writes `done`, and Skip setup and the
 * hide of the page before the end write `skipped` with the step that shows. An agent that called before the add stays
 * Waiting until a call after the add. Claude and ChatGPT show first, and a missing CLI turns Connect off
 * (first_run.wizard.plain, first_run.connect.prereq). A custom agent gets the hint and the check after 60 s, in the wizard and in
 * the Connect tab.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let SetupWizard
let CallProvider
let ConnectAppsView
let EXAMPLES
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ SetupWizard } = await import('../src/setup/wizard.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
  ;({ ConnectAppsView } = await import('../src/main-widget/connect.tsx'))
  ;({ EXAMPLES } = await import('../src/setup/examples.ts'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const FIXED = '/Users/me/.berberine/bin/berberine-mcp'
const app = (id, name, found) => ({ id, name, found, entry: false, adapterPath: FIXED, preview: `entry of ${id} with ${FIXED}`, afterAdd: `Restart ${name}.` })

/** A stub of main: the queries and the actions that the wizard calls, with the state that a test changes. */
function stubMain() {
  const state = {
    apps: [app('claude-desktop', 'Claude Desktop', false), app('cursor', 'Cursor', true), app('hermes', 'Hermes', true)],
    custom: { adapterPath: FIXED, agents: [] },
    widgets: [{ slug: 'sample', title: 'Sample', status: { kind: 'live' }, agent: false }],
    calls: [],
  }
  const answer = (name, args) => {
    if (name === 'connectApps') return { apps: structuredClone(state.apps), custom: structuredClone(state.custom) }
    if (name === 'widgets') return { widgets: structuredClone(state.widgets) }
    if (name === 'connectApp') {
      const row = state.apps.find((item) => item.id === args.app)
      const startedAt = Date.now()
      row.entry = true
      row.command = FIXED
      row.change = { state: 'done', kind: 'add', startedAt, endedAt: startedAt + 5, outcome: { ok: true } }
      return { ok: true, app: args.app, change: { state: 'running', kind: 'add', startedAt } }
    }
    if (name === 'addCustomAgent') {
      const agent = { id: args.name.toLowerCase().replace(/[^a-z0-9]+/gu, '-'), name: args.name, addedAt: Date.now() }
      state.custom.agents.push(agent)
      return { ok: true, agent, existed: false }
    }
    if (name === 'checkAdapter') return { ok: true, check: { state: 'running', startedAt: Date.now() } }
    return { ok: true, written: true }
  }
  const tools = {
    callTool: ({ name, arguments: args }) => {
      state.calls.push({ name, args })
      return Promise.resolve({ content: [], structuredContent: answer(name, args) })
    },
  }
  return { state, tools, writes: () => state.calls.filter((call) => call.name === 'finishFirstRun').map((call) => call.args) }
}

const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })

/** Render the wizard. `frame()` gives it a `data` frame of the stream, so it reads its queries again. */
async function render(main) {
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const sent = []
  const close = vi.fn()
  let changes = 0
  const draw = () => h(CallProvider, { tools: main.tools }, h(SetupWizard, { changes, sendAtHide: (name, args) => { sent.push({ name, args }) }, close }))
  act(() => { root.render(draw()) })
  mounted = { root, node }
  await settle()
  const frame = async () => {
    changes += 1
    act(() => { root.render(draw()) })
    await settle()
  }
  return { node, sent, close, frame }
}

const stepOf = (node) => node.querySelector('[data-brne=setup]')?.dataset.step
const click = async (element) => { await act(async () => { element.click() }); await settle() }
const pick = (node, id) => node.querySelector(`[data-brne=setup-agent][data-app="${id}"]`)

describe('first_run.wizard.steps: the walk with a stub of main', () => {
  it('goes Welcome, Pick, Connect, Done, shows the first request at the write, and keeps it after the first call', async () => {
    const main = stubMain()
    const { node, close, frame } = await render(main)
    expect(stepOf(node)).toBe('welcome')
    expect(node.querySelectorAll('.brnes-dot')).toHaveLength(5)
    expect(node.textContent).toContain('Ask your chat app for a widget in plain words.')
    expect(node.querySelector('[data-brne=setup-back]').disabled).toBe(true)
    await click(node.querySelector('[data-brne=setup-start]'))

    expect(stepOf(node)).toBe('pick')
    await click(pick(node, 'cursor'))
    expect(stepOf(node)).toBe('connect')
    const row = node.querySelector('[data-brne=connect-app][data-app=cursor]')
    expect(row.dataset.state).toBe('not-connected')
    expect(row.querySelector('[data-brne=connect-details] [data-brne=connect-preview]').textContent).toContain(FIXED)
    expect(node.querySelector('[data-brne=setup-first-request]')).toBeNull()

    await click(row.querySelector('[data-brne=connect]'))
    expect(main.state.calls.some((call) => call.name === 'connectApp' && call.args.app === 'cursor')).toBe(true)
    await frame()
    expect(stepOf(node)).toBe('connect')
    const waiting = node.querySelector('[data-brne=connect-app][data-app=cursor]')
    expect(waiting.dataset.state).toBe('waiting')
    expect(node.querySelector('[data-brne=setup-state]').dataset.state).toBe('saved')
    expect(node.querySelector('[data-brne=setup-first-request] [data-brne=connect-after-add]').textContent).toBe('Restart Cursor.')
    expect(node.querySelector('[data-brne=setup-request-text]').textContent).toBe(EXAMPLES[0].request)
    expect(node.querySelector('[data-brne=setup-request-copy]')).not.toBeNull()
    expect(node.querySelector('.brnes-title').textContent).toBe('Send your first request in Cursor')
    const details = node.querySelector('[data-brne=setup-row-details]')
    expect(node.querySelector('[data-brne=setup-first-request]').compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(details.open).toBe(false)
    expect(details.contains(waiting)).toBe(true)

    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await frame()
    expect(stepOf(node)).toBe('connect')
    expect(node.querySelector('[data-brne=setup-state]').dataset.state).toBe('connected')
    expect(node.querySelector('[data-brne=setup-state]').textContent).toContain('Connected to Cursor.')
    expect(node.querySelector('[data-brne=setup-request-text]').textContent).toBe(EXAMPLES[0].request)

    await click(node.querySelector('[data-brne=setup-more]'))
    expect(stepOf(node)).toBe('try')
    const examples = [...node.querySelectorAll('[data-brne=setup-example]')]
    expect(examples.map((item) => item.textContent)).toEqual(EXAMPLES.map((example) => expect.stringContaining(example.request)))
    expect(examples.every((item) => item.querySelector('[data-brne=setup-copy-example]') !== null)).toBe(true)
    expect(node.textContent).toContain('Give one of these requests to Cursor.')

    await frame()
    expect(stepOf(node)).toBe('try')
    main.state.widgets.push({ slug: 'pomodoro', title: 'Pomodoro', status: { kind: 'live' }, agent: true })
    await frame()
    expect(stepOf(node)).toBe('done')
    expect(node.querySelector('[data-brne=setup-made-widget]').textContent).toContain('Pomodoro')
    expect(node.textContent).toContain('Your widget is ready')
    await click(node.querySelector('[data-brne=setup-open-widget]'))
    expect(main.state.calls.some((call) => call.name === 'open' && call.args.slug === 'pomodoro' && call.args.front === true)).toBe(true)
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

  it('a row that is Connected when the step shows gives the first request at once, and Back from More ideas stays on Connect', async () => {
    const main = stubMain()
    const now = Date.now()
    Object.assign(main.state.apps.find((item) => item.id === 'hermes'), { entry: true, command: FIXED, lastRequestAt: now })
    const { node, frame } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'hermes'))
    await frame()
    expect(stepOf(node)).toBe('connect')
    expect(node.querySelector('[data-brne=setup-state]').dataset.state).toBe('connected')
    expect(node.querySelector('[data-brne=setup-request-text]')).not.toBeNull()
    await click(node.querySelector('[data-brne=setup-more]'))
    expect(stepOf(node)).toBe('try')
    await click(node.querySelector('[data-brne=setup-back]'))
    await frame()
    expect(stepOf(node)).toBe('connect')
    await click(node.querySelector('[data-brne=setup-repick]'))
    expect(stepOf(node)).toBe('pick')
  })
})

describe('first_run.wizard.steps: an agent that called before the add', () => {
  it('stays Waiting after the write until a call at or after the add', async () => {
    const main = stubMain()
    Object.assign(main.state.apps.find((item) => item.id === 'cursor'), { lastRequestAt: Date.now() - 600_000 })
    const { node, frame } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'cursor'))
    await click(node.querySelector('[data-brne=connect-app][data-app=cursor] [data-brne=connect]'))
    await frame()
    expect(node.querySelector('[data-brne=connect-app][data-app=cursor]').dataset.state).toBe('waiting')
    expect(stepOf(node)).toBe('connect')
    expect(node.querySelector('[data-brne=setup-state]').dataset.state).toBe('saved')
    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await frame()
    expect(node.querySelector('[data-brne=setup-state]').dataset.state).toBe('connected')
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
    act(() => { mounted.root.unmount() })
    mounted.node.remove()

    const main2 = stubMain()
    Object.assign(main2.state.apps.find((item) => item.id === 'hermes'), { entry: true, command: FIXED, lastRequestAt: Date.now() })
    const late = await render(main2)
    await click(late.node.querySelector('[data-brne=setup-start]'))
    await click(pick(late.node, 'hermes'))
    await click(late.node.querySelector('[data-brne=setup-made]'))
    expect(stepOf(late.node)).toBe('done')
    expect(main2.writes()).toEqual([{ status: 'done', step: 'done' }])
    window.dispatchEvent(new Event('pagehide'))
    expect(late.sent).toEqual([])
  })
})

describe('first_run.wizard.steps: a custom agent in the step Connect', () => {
  it('keeps the agent at the copy, follows its row, shows the check after 60 s, and goes on at its first call', async () => {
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
    const row = () => node.querySelector('[data-brne=custom-agent][data-app=goose]')
    expect(row()?.dataset.state).toBe('waiting')
    const help = () => node.querySelector('[data-brne=setup-first-request] [data-brne=setup-help]')
    expect(node.querySelector('[data-brne=setup-first-request] [data-brne=connect-after-add]')).not.toBeNull()
    expect(node.querySelector('[data-brne=setup-request-text]')).not.toBeNull()
    expect(help()).toBeNull()
    expect(row().querySelector('[data-brne=connect-after-add]')).toBeNull()
    // first_run.wizard.first_request: the request comes first, and the row folds under Connection details.
    const request = node.querySelector('[data-brne=setup-first-request]')
    const details = node.querySelector('[data-brne=setup-row-details]')
    expect(request.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(details.open).toBe(false)
    expect(details.contains(row())).toBe(true)

    main.state.custom.agents[0].addedAt = Date.now() - 61_000
    await frame()
    expect(node.querySelector('[data-brne=setup-state]').dataset.state).toBe('no-call')
    expect(help().querySelector('[data-brne=check-adapter]')).not.toBeNull()
    expect(help().querySelector('[data-brne=setup-test-request-text]').textContent).toBe('Can you list my berberine widgets?')
    expect(stepOf(node)).toBe('connect')

    main.state.custom.agents[0].lastRequestAt = Date.now()
    await frame()
    expect(stepOf(node)).toBe('connect')
    expect(node.querySelector('[data-brne=setup-state]').textContent).toContain('Connected to Goose.')
  })

  it('the Connect tab shows the same check on a custom agent that waits for 60 s', () => {
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    const custom = { adapterPath: FIXED, agents: [{ id: 'goose', name: 'Goose', addedAt: Date.now() - 61_000 }], check: { state: 'done', startedAt: 1, endedAt: 2, result: { ok: false, code: 'no-answer', message: 'no answer' } } }
    act(() => { root.render(h(CallProvider, { tools: stubMain().tools }, h(ConnectAppsView, { apps: [], custom, refresh: () => {} }))) })
    mounted = { root, node }
    const row = node.querySelector('[data-brne=custom-agent][data-app=goose]')
    expect(row.querySelector('[data-brne=check-adapter]')).not.toBeNull()
    expect(row.querySelector('[data-brne=check-error]').dataset.code).toBe('no-answer')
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
    expect(node.querySelector('.brnes-title').textContent).toBe('Send your first request in ChatGPT')
  })

  it('a valid entry with no CLI is not blocked, and shows the first request', async () => {
    const main = featured(stubMain())
    Object.assign(main.state.apps[1], { entry: true, command: FIXED })
    const { node } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'codex'))
    expect(node.querySelector('[data-brne=setup-prereq]')).toBeNull()
    expect(node.querySelector('[data-brne=setup-request-text]')).not.toBeNull()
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

  it('counts a widget that the first call makes before the step Connect mounts, and not a widget from before', async () => {
    const main = stubMain()
    const { node, frame } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'cursor'))
    main.state.widgets.push({ slug: 'clock', title: 'World clock', status: { kind: 'live' }, agent: true })
    await frame()
    expect(stepOf(node)).toBe('done')
    expect(node.querySelector('[data-brne=setup-made-widget]').textContent).toContain('World clock')
  })

  it('a failed copy says how to copy by hand', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true })
    const main = stubMain()
    Object.assign(main.state.apps.find((item) => item.id === 'hermes'), { entry: true, command: FIXED })
    const { node } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'hermes'))
    await click(node.querySelector('[data-brne=setup-request-copy]'))
    expect(node.querySelector('[data-brne=setup-request] [role=status]').textContent).toBe('Copy did not work. Select the request and press ⌘C.')
  })
})
