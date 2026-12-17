/**
 * The setup wizard (spec first_run, parts first_run.wizard.steps, first_run.wizard.examples, and the record writes of
 * first_run.wizard.first_start, unit first_run.wizard). The wizard renders in jsdom with a stub of main. It walks
 * Welcome, Pick your agent, Connect, Try it, and Done. The write of Connect does not move the wizard: only a stub first
 * call moves Connect to Try it, and a stub new widget moves Try it to Done. Done writes `done`, and Skip setup and the
 * hide of the page before the end write `skipped` with the step that shows. An agent that called before the add stays
 * on Connect until a call after the add. A custom agent gets the hint and the check after 60 s, in the wizard and in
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
  it('goes Welcome, Pick, Connect, Try it, Done, and the write of Connect alone does not leave Connect', async () => {
    const main = stubMain()
    const { node, close, frame } = await render(main)
    expect(stepOf(node)).toBe('welcome')
    expect(node.querySelectorAll('.brnes-dot')).toHaveLength(5)
    expect(node.textContent).toContain('An agent makes live widgets on your desktop.')
    expect(node.querySelector('[data-brne=setup-back]').disabled).toBe(true)
    await click(node.querySelector('[data-brne=setup-start]'))

    expect(stepOf(node)).toBe('pick')
    await click(pick(node, 'cursor'))
    expect(stepOf(node)).toBe('connect')
    const row = node.querySelector('[data-brne=connect-app][data-app=cursor]')
    expect(row.dataset.state).toBe('not-connected')
    expect(row.querySelector('[data-brne=connect-preview]').textContent).toContain(FIXED)

    await click(row.querySelector('[data-brne=connect]'))
    expect(main.state.calls.some((call) => call.name === 'connectApp' && call.args.app === 'cursor')).toBe(true)
    await frame()
    expect(stepOf(node)).toBe('connect')
    const waiting = node.querySelector('[data-brne=connect-app][data-app=cursor]')
    expect(waiting.dataset.state).toBe('waiting')
    expect(node.querySelector('[data-brne=setup-step-foot] [data-brne=connect-after-add]').textContent).toBe('Restart Cursor.')

    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await frame()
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
    expect(main.writes()).toEqual([{ status: 'done', step: 'done' }])
    expect(node.querySelector('[data-brne=setup-skip]')).toBeNull()
    await click(node.querySelector('[data-brne=setup-finish]'))
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('shows Installed on the agents that this computer has, first, and Other MCP agent last; the search filters', async () => {
    const { node } = await render(stubMain())
    await click(node.querySelector('[data-brne=setup-start]'))
    const ids = () => [...node.querySelectorAll('[data-brne=setup-agent]')].map((item) => item.dataset.app)
    expect(ids()).toEqual(['cursor', 'hermes', 'claude-desktop', 'other'])
    expect(pick(node, 'cursor').querySelector('[data-brne=setup-installed]')).not.toBeNull()
    expect(pick(node, 'claude-desktop').querySelector('[data-brne=setup-installed]')).toBeNull()
    const field = node.querySelector('[data-brne=connect-search]')
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    act(() => { setValue.call(field, 'HER'); field.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(ids()).toEqual(['hermes', 'other'])
  })

  it('a row that is Connected when the step shows waits for Continue, and Back from Try it stays on Connect', async () => {
    const main = stubMain()
    const now = Date.now()
    Object.assign(main.state.apps.find((item) => item.id === 'hermes'), { entry: true, command: FIXED, lastRequestAt: now })
    const { node, frame } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'hermes'))
    await frame()
    expect(stepOf(node)).toBe('connect')
    await click(node.querySelector('[data-brne=setup-continue]'))
    expect(stepOf(node)).toBe('try')
    await click(node.querySelector('[data-brne=setup-back]'))
    await frame()
    expect(stepOf(node)).toBe('connect')
    await click(node.querySelector('[data-brne=setup-repick]'))
    expect(stepOf(node)).toBe('pick')
  })
})

describe('first_run.wizard.steps: an agent that called before the add', () => {
  it('stays on Connect after the write until a call at or after the add', async () => {
    const main = stubMain()
    Object.assign(main.state.apps.find((item) => item.id === 'cursor'), { lastRequestAt: Date.now() - 600_000 })
    const { node, frame } = await render(main)
    await click(node.querySelector('[data-brne=setup-start]'))
    await click(pick(node, 'cursor'))
    await click(node.querySelector('[data-brne=connect-app][data-app=cursor] [data-brne=connect]'))
    await frame()
    expect(node.querySelector('[data-brne=connect-app][data-app=cursor]').dataset.state).toBe('waiting')
    expect(stepOf(node)).toBe('connect')
    main.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await frame()
    expect(stepOf(node)).toBe('try')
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
    await click(late.node.querySelector('[data-brne=setup-continue]'))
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
    const help = () => node.querySelector('[data-brne=setup-step-foot] [data-brne=setup-help]')
    expect(help()?.querySelector('[data-brne=connect-after-add]')).not.toBeNull()
    expect(help().querySelector('[data-brne=check-adapter]')).toBeNull()
    expect(row().querySelector('[data-brne=connect-after-add]')).toBeNull()

    main.state.custom.agents[0].addedAt = Date.now() - 61_000
    await frame()
    expect(help().querySelector('[data-brne=check-adapter]')).not.toBeNull()
    expect(stepOf(node)).toBe('connect')

    main.state.custom.agents[0].lastRequestAt = Date.now()
    await frame()
    expect(stepOf(node)).toBe('try')
    expect(node.textContent).toContain('Give one of these requests to Goose.')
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
