/**
 * The state rules of a row of the Connect tab of main (spec first_run, parts first_run.connect.drift and
 * first_run.connect.check, unit first_run.check). An entry whose command is not the fixed path shows Needs repair, also
 * after a call of its chat app, with the command that is there now and the button Repair. Repair calls connectApp. A
 * row that waits for 60 s or more shows the button Check the connection and the result of the last check.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let ConnectAppsView
let CallProvider
let connectState
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ ConnectAppsView, connectState } = await import('../src/main-widget/connect.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const FIXED = '/Users/me/.berberine/bin/berberine-mcp'
const OTHER = '/Users/me/.other-home/bin/berberine-mcp'

function render(apps, calls = []) {
  const tools = {
    callTool: ({ name, arguments: args }) => {
      calls.push({ name, args })
      const result = name === 'checkAdapter' ? { ok: true, check: { state: 'running', startedAt: Date.now() } } : { ok: true, app: args.app, change: { state: 'running', kind: 'add', startedAt: Date.now() } }
      return Promise.resolve({ content: [], structuredContent: result })
    },
  }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(ConnectAppsView, { apps, refresh: () => {} }))) })
  mounted = { root, node }
  return node
}

const row = (fields) => ({ id: 'cursor', name: 'Cursor', found: true, entry: true, command: FIXED, adapterPath: FIXED, preview: `~/.cursor/mcp.json: "mcpServers": { "berberine": {"command":"${FIXED}"} }`, afterAdd: 'Restart Cursor.', ...fields })
const addAt = (startedAt) => ({ state: 'done', kind: 'add', startedAt, endedAt: startedAt + 10, outcome: { ok: true } })
const cursorOf = (node) => node.querySelector('[data-brne=connect-app][data-app=cursor]')

describe('first_run.connect.drift: the entry that points elsewhere', () => {
  it('gives Needs repair before each other state, also after a call', () => {
    const now = Date.now()
    expect(connectState(row({ command: OTHER }))).toBe('needs-repair')
    expect(connectState(row({ command: OTHER, lastRequestAt: now }))).toBe('needs-repair')
    expect(connectState(row({ command: OTHER, lastRequestAt: now, change: addAt(now - 1_000) }))).toBe('needs-repair')
    expect(connectState(row({ command: OTHER, found: false }))).toBe('needs-repair')
    expect(connectState(row({ command: undefined }))).toBe('needs-repair')
    expect(connectState(row({ lastRequestAt: now }))).toBe('connected')
    expect(connectState(row({}))).toBe('waiting')
    expect(connectState(row({ entry: false, command: undefined, found: false }))).toBe('not-found')
    expect(connectState(row({ entry: false, command: undefined }))).toBe('not-connected')
  })

  it('shows the command that is there now and Repair, which calls connectApp', async () => {
    const calls = []
    const node = render([row({ command: OTHER, lastRequestAt: Date.now() })], calls)
    const cursor = cursorOf(node)
    expect(cursor.dataset.state).toBe('needs-repair')
    expect(cursor.querySelector('[data-brne=connect-state]')?.textContent).toBe('Needs repair')
    expect(cursor.querySelector('[data-brne=connect-current-command]')?.textContent).toBe(OTHER)
    expect(cursor.querySelector('[data-brne=connect-preview]')?.textContent).toContain(FIXED)
    expect(cursor.querySelector('[data-brne=disconnect]')).toBeNull()
    const repair = cursor.querySelector('[data-brne=repair]')
    expect(repair?.textContent).toBe('Repair')
    await act(async () => { repair.click() })
    expect(calls).toEqual([{ name: 'connectApp', args: { app: 'cursor' } }])
  })

  it('shows the failure of a Repair while the entry still points elsewhere', () => {
    const change = { state: 'done', kind: 'add', startedAt: 1, endedAt: 2, outcome: { ok: false, code: 'config-unreadable', message: 'bad file' } }
    const node = render([row({ command: OTHER, change })])
    expect(cursorOf(node).querySelector('[data-brne=connect-error]')?.dataset.code).toBe('config-unreadable')
  })

  it('shows a row with the fixed path as Connected after a call', () => {
    const node = render([row({ lastRequestAt: Date.now() })])
    expect(cursorOf(node).dataset.state).toBe('connected')
    expect(cursorOf(node).querySelector('[data-brne=connect-current-command]')).toBeNull()
  })
})

describe('first_run.connect.check: the check of a row that waits', () => {
  it('shows no check while the row waited less than 60 s', () => {
    const node = render([row({ change: addAt(Date.now() - 10_000) })])
    expect(cursorOf(node).dataset.state).toBe('waiting')
    expect(cursorOf(node).querySelector('[data-brne=connect-check]')).toBeNull()
  })

  it('shows the button after 60 s, and the button calls checkAdapter', async () => {
    const calls = []
    const node = render([row({ change: addAt(Date.now() - 61_000) })], calls)
    const button = cursorOf(node).querySelector('[data-brne=check-adapter]')
    expect(button?.textContent).toBe('Check the connection')
    await act(async () => { button.click() })
    expect(calls).toEqual([{ name: 'checkAdapter', args: {} }])
    expect(cursorOf(node).querySelector('[data-brne=connect-check]')?.dataset.check).toBe('running')
  })

  const done = (result) => ({ state: 'done', startedAt: 1, endedAt: 2, result })

  it('shows the code of a failed check', () => {
    const node = render([row({ check: done({ ok: false, code: 'adapter-missing', message: 'gone' }) })])
    expect(cursorOf(node).querySelector('[data-brne=check-error]')?.dataset.code).toBe('adapter-missing')
  })

  it('shows a check that passed', () => {
    const node = render([row({ check: done({ ok: true }) })])
    expect(cursorOf(node).querySelector('[data-brne=check-ok]')).not.toBeNull()
  })
})
