/**
 * The search field and the order of the rows of the Connect tab of main (spec first_run, part first_run.agents.search,
 * unit first_run.agents). The agents that this computer has come first, in the order of the host, then the others. The
 * field filters the rows by the name and the ID, with case ignored.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let ConnectAppsView
let CallProvider
let agentRows
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ ConnectAppsView, agentRows } = await import('../src/main-widget/connect.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const FIXED = '/Users/me/.berberine/bin/berberine-mcp'

/** The named agents in the order of the spec tables, as the host gives them. */
const AGENTS = [
  ['claude-desktop', 'Claude Desktop'], ['claude-code', 'Claude Code'], ['cursor', 'Cursor'], ['vscode', 'VS Code with Copilot'],
  ['codex', 'Codex and ChatGPT desktop'], ['hermes', 'Hermes'], ['gemini-cli', 'Gemini CLI'], ['zed', 'Zed'], ['windsurf', 'Windsurf'],
  ['lm-studio', 'LM Studio'],
]
const FOUND = new Set(['cursor', 'hermes', 'zed', 'claude-code'])
const apps = AGENTS.map(([id, name]) => ({
  id, name, found: FOUND.has(id), entry: false, adapterPath: FIXED, preview: `entry of ${id}`, afterAdd: 'Restart it.',
}))

function render() {
  const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: { ok: true } }) }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(ConnectAppsView, { apps, refresh: () => {} }))) })
  mounted = { root, node }
  return node
}

const shownIds = (node) => [...node.querySelectorAll('[data-brne=connect-app]')].map((row) => row.dataset.app)

function type(node, text) {
  const field = node.querySelector('[data-brne=connect-search]')
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  act(() => {
    setValue.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('first_run.agents.search: the order and the search of the agents', () => {
  it('shows the agents that this computer has first, then the others, each in the order of the tables', () => {
    const node = render()
    expect(shownIds(node)).toEqual(['claude-code', 'cursor', 'hermes', 'zed', 'claude-desktop', 'vscode', 'codex', 'gemini-cli', 'windsurf', 'lm-studio'])
  })

  it('filters by the name, with case ignored', () => {
    const node = render()
    type(node, 'CLAUDE')
    expect(shownIds(node)).toEqual(['claude-code', 'claude-desktop'])
    type(node, '  zed ')
    expect(shownIds(node)).toEqual(['zed'])
  })

  it('filters by the ID', () => {
    const node = render()
    type(node, 'lm-st')
    expect(shownIds(node)).toEqual(['lm-studio'])
    type(node, 'gemini-cli')
    expect(shownIds(node)).toEqual(['gemini-cli'])
  })

  it('shows a note when no agent matches, and each row again when the field is empty', () => {
    const node = render()
    type(node, 'no such agent')
    expect(shownIds(node)).toEqual([])
    expect(node.querySelector('[data-brne=connect-search-empty]')).not.toBeNull()
    type(node, '')
    expect(shownIds(node)).toHaveLength(10)
    expect(node.querySelector('[data-brne=connect-search-empty]')).toBeNull()
  })

  it('keeps the order of the host inside each part', () => {
    expect(agentRows([apps[9], apps[2], apps[0]], '').map((app) => app.id)).toEqual(['cursor', 'lm-studio', 'claude-desktop'])
  })
})
