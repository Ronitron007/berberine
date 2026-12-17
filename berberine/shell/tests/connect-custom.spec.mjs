/**
 * The custom agents of the Connect tab of main (spec first_run, part first_run.agents.custom, unit first_run.custom).
 * The ID of a custom agent is the name in lower case, with each run of other characters as one `-`, and 1 to 48
 * characters. It can not be the ID of a named agent or berberine-check. The row shows the entry in two forms, the JSON of
 * mcpServers and the command line, each with a Copy button. A copy in the row Other MCP agent calls addCustomAgent. The
 * search never hides that row. Forget calls forgetCustomAgent.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let ConnectAppsView
let CallProvider
let customAgentId
let customIdProblem
let customForms
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ ConnectAppsView } = await import('../src/main-widget/connect.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
  ;({ customAgentId, customIdProblem, customForms } = await import('../src/main-widget/custom-agents.tsx'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const FIXED = '/Users/me/.berberine/bin/berberine-mcp'
const NAMED = ['claude-desktop', 'cursor', 'hermes']
const apps = NAMED.map((id) => ({ id, name: id, found: true, entry: false, adapterPath: FIXED, preview: `entry of ${id}`, afterAdd: 'Restart it.' }))

function render(custom, calls = []) {
  const tools = {
    callTool: ({ name, arguments: args }) => {
      calls.push({ name, args })
      return Promise.resolve({ content: [], structuredContent: { ok: true } })
    },
  }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(ConnectAppsView, { apps, custom, refresh: () => {} }))) })
  mounted = { root, node }
  return node
}

function type(field, text) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  act(() => {
    setValue.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('first_run.agents.custom: the ID rule', () => {
  it('gives the name in lower case, with each run of other characters as one -', () => {
    expect(customAgentId('My Agent')).toBe('my-agent')
    expect(customAgentId('Goose  CLI (beta)')).toBe('goose-cli-beta')
    expect(customAgentId('  -Open_Code 2- ')).toBe('open-code-2')
    expect(customAgentId('Zürich')).toBe('z-rich')
    expect(customAgentId('!!!')).toBe('')
  })

  it('takes 1 to 48 characters, and refuses the ID of a named agent and berberine-check', () => {
    expect(customIdProblem('a', NAMED)).toBeUndefined()
    expect(customIdProblem('a'.repeat(48), NAMED)).toBeUndefined()
    expect(customIdProblem('a'.repeat(49), NAMED)).toMatch(/more than 48/)
    expect(customIdProblem('', NAMED)).toMatch(/at least one/)
    expect(customIdProblem('cursor', NAMED)).toMatch(/ID cursor/)
    expect(customIdProblem('berberine-check', NAMED)).toMatch(/berberine-check/)
  })
})

describe('first_run.agents.custom: the two forms', () => {
  it('gives the JSON of mcpServers and the command line', () => {
    const { json, command } = customForms(FIXED, 'my-agent')
    expect(JSON.parse(json)).toEqual({ mcpServers: { berberine: { command: FIXED, args: ['--app', 'my-agent'] } } })
    expect(command).toBe(`${FIXED} --app my-agent`)
    expect(customForms("/Users/A B/it's/berberine-mcp", 'x').command).toBe("'/Users/A B/it'\\''s/berberine-mcp' --app x")
  })
})

describe('first_run.agents.custom: the rows', () => {
  it('shows the row Other MCP agent last, with the two forms of the typed name, and a copy calls addCustomAgent', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const calls = []
    const node = render({ adapterPath: FIXED, agents: [] }, calls)
    const rows = [...node.querySelectorAll('li')]
    expect(rows.at(-1)?.dataset.brne).toBe('custom-new')
    const other = node.querySelector('[data-brne=custom-new]')
    expect(other.querySelector('[data-brne=custom-forms]')).toBeNull()
    type(other.querySelector('[data-brne=custom-name]'), 'Cursor')
    expect(other.querySelector('[data-brne=custom-name-problem]')?.textContent).toMatch(/ID cursor/)
    expect(other.querySelector('[data-brne=custom-forms]')).toBeNull()
    type(other.querySelector('[data-brne=custom-name]'), 'My Agent')
    expect(JSON.parse(other.querySelector('[data-brne=custom-json]').textContent).mcpServers.berberine.args).toEqual(['--app', 'my-agent'])
    expect(other.querySelector('[data-brne=custom-command]').textContent).toBe(`${FIXED} --app my-agent`)
    await act(async () => { other.querySelector('[data-brne=copy-custom-command]').click() })
    expect(writeText).toHaveBeenCalledWith(`${FIXED} --app my-agent`)
    expect(calls).toEqual([{ name: 'addCustomAgent', args: { name: 'My Agent' } }])
  })

  it('writes no record when the copy fails', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true })
    const calls = []
    const node = render({ adapterPath: FIXED, agents: [] }, calls)
    const other = node.querySelector('[data-brne=custom-new]')
    type(other.querySelector('[data-brne=custom-name]'), 'My Agent')
    await act(async () => { other.querySelector('[data-brne=copy-custom-json]').click() })
    expect(calls).toEqual([])
  })

  it('shows each custom agent with its state and its forms, Forget calls forgetCustomAgent, and the search never hides Other MCP agent', async () => {
    const now = Date.now()
    const calls = []
    const node = render({
      adapterPath: FIXED,
      agents: [
        { id: 'goose', name: 'Goose', addedAt: now - 5_000, lastRequestAt: now },
        { id: 'opencode', name: 'opencode', addedAt: now - 5_000 },
        { id: 'old-call', name: 'Old call', addedAt: now, lastRequestAt: now - 60_000 },
      ],
    }, calls)
    const state = (id) => node.querySelector(`[data-brne=custom-agent][data-app=${id}]`)?.dataset.state
    expect(state('goose')).toBe('connected')
    expect(state('opencode')).toBe('waiting')
    expect(state('old-call')).toBe('waiting')
    const goose = node.querySelector('[data-brne=custom-agent][data-app=goose]')
    expect(goose.querySelector('[data-brne=custom-command]').textContent).toBe(`${FIXED} --app goose`)
    expect(goose.querySelector('[data-brne=custom-forget-note]').textContent).toMatch(/does not change the config/)
    await act(async () => { goose.querySelector('[data-brne=custom-forget]').click() })
    expect(calls).toEqual([{ name: 'forgetCustomAgent', args: { id: 'goose' } }])
    type(node.querySelector('[data-brne=connect-search]'), 'GOOSE')
    expect([...node.querySelectorAll('[data-brne=custom-agent]')].map((row) => row.dataset.app)).toEqual(['goose'])
    type(node.querySelector('[data-brne=connect-search]'), 'nothing like it')
    expect(node.querySelectorAll('[data-brne=custom-agent]')).toHaveLength(0)
    expect(node.querySelector('[data-brne=custom-new]')).not.toBeNull()
    expect(node.querySelector('[data-brne=connect-search-empty]')).not.toBeNull()
  })

  it('shows the problem of a record that does not parse', () => {
    const node = render({ adapterPath: FIXED, agents: [], problem: 'custom-agents.json does not parse' })
    expect(node.querySelector('[data-brne=main-problem]')?.textContent).toMatch(/does not parse/)
  })
})
