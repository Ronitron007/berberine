import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, vi } from 'vitest'

let SetupWizard
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ SetupWizard } = await import('../src/setup/wizard.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
export function unmount() {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
}
afterEach(unmount)

export const FIXED = '/Users/me/.berberine/bin/berberine-mcp'
export const app = (id, name, found) => ({ id, name, found, entry: false, adapterPath: FIXED, configFile: `~/.${id}/mcp.json`, preview: `entry of ${id} with ${FIXED}`, savePlace: `Save them in the place of ${name}.`, open: true, afterAdd: `Quit ${name}, then open it again.`, noCall: `Look for berberine in ${name}.` })

export const look = (icon, color = '#2563EB') => ({ icon: { lucide: icon }, color, foreground: '#FFFFFF' })
export const widget = (slug, title, more = {}) => ({ slug, title, about: `${title} shows one thing. Use it when the user asks for it.`, status: { kind: 'live' }, agent: true, look: look('box'), ...more })
export const shipped = () => [widget('canvas', 'Canvas'), widget('handoff', 'Sync'), widget('morning', 'Morning'), widget('scene-slot', '3D scene')]

export function stubMain() {
  const state = {
    apps: [app('claude-desktop', 'Claude Desktop', false), app('cursor', 'Cursor', true), app('hermes', 'Hermes', true)],
    custom: { adapterPath: FIXED, savePlace: 'Save them in the place of each other agent.', agents: [] },
    widgets: [{ slug: 'sample', title: 'Sample', status: { kind: 'live' }, agent: false }],
    shortcuts: { ok: false, code: 'unavailable', message: 'no Electron main' },
    calls: [],
    fail: new Set(),
    hold: new Map(),
  }
  const answer = (name, args) => {
    if (name === 'connectApps') return { apps: structuredClone(state.apps), custom: structuredClone(state.custom) }
    if (name === 'widgets') return { widgets: structuredClone(state.widgets) }
    if (name === 'settings') return { shortcuts: structuredClone(state.shortcuts) }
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
    callTool: async ({ name, arguments: args }) => {
      state.calls.push({ name, args })
      await state.hold.get(name)
      if (state.fail.has(name)) return { isError: true, content: [{ type: 'text', text: 'the host did not answer' }] }
      return { content: [], structuredContent: answer(name, args) }
    },
  }
  return { state, tools, writes: () => state.calls.filter((call) => call.name === 'finishFirstRun').map((call) => call.args) }
}

export const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })

export async function render(main) {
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

export const stepOf = (node) => node.querySelector('[data-brne=setup]')?.dataset.step
export const click = async (element) => { await act(async () => { element.click() }); await settle() }
export const tried = async (element, during = () => {}) => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  await act(async () => { element.click(); await vi.advanceTimersByTimeAsync(500); during(); await vi.advanceTimersByTimeAsync(5_000) })
  vi.useRealTimers()
}
export const restart = (node) => node.querySelector('[data-brne=setup-restart]')
export const goOn = (node) => node.querySelector('[data-brne=setup-restarted]')
export const askText = (node) => node.querySelector('[data-brne=setup-request-text]').textContent
export async function added(main, id = 'cursor') {
  const view = await render(main)
  await click(view.node.querySelector('[data-brne=setup-start]'))
  await click(pick(view.node, id))
  await click(view.node.querySelector(`[data-brne=connect-app][data-app="${id}"] [data-brne=connect]`))
  await view.frame()
  return view
}
export const pick = (node, id) => node.querySelector(`[data-brne=setup-agent][data-app="${id}"]`)
export const at = (node, name) => node.querySelector(`[data-brne=${name}]`)
export const copyMessage = (node) => click(at(node, 'setup-request-copy'))
export function clipboard(write = () => Promise.resolve()) {
  const copies = []
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text) => { copies.push(text); return write() } }, configurable: true })
  return copies
}
