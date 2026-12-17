/**
 * The time of the last call in a row of the Connect tab of main (spec first_run, part first_run.connect.seen, unit
 * first_run.seen). A row with a last request shows "Last call <time> ago". A call from before the start of an add does
 * not make the row Connected (stale_request_shows_connected), but the row still shows its time.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let ConnectAppsView
let CallProvider
let lastCallText
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ ConnectAppsView, lastCallText } = await import('../src/main-widget/connect.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const MIN = 60_000
const HOUR = 60 * MIN

function render(apps) {
  const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: { ok: true } }) }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(ConnectAppsView, { apps, refresh: () => {} }))) })
  mounted = { root, node }
  return node
}

const row = (fields) => ({ name: 'Cursor', found: true, entry: true, command: '/home/bin/berberine-mcp', adapterPath: '/home/bin/berberine-mcp', preview: '{"berberine":{}}', afterAdd: 'Restart Cursor.', ...fields })

describe('first_run.connect.seen: the time of the last call', () => {
  it('gives the text of each bucket', () => {
    const now = 10 * 24 * HOUR
    expect(lastCallText(now - 5_000, now)).toBe('Last call just now')
    expect(lastCallText(now + 5_000, now)).toBe('Last call just now')
    expect(lastCallText(now - 3 * MIN, now)).toBe('Last call 3 min ago')
    expect(lastCallText(now - 2 * HOUR - 5 * MIN, now)).toBe('Last call 2 h ago')
    expect(lastCallText(now - 3 * 24 * HOUR, now)).toBe('Last call 3 d ago')
  })

  it('shows the time in a row with a last request, and no time in a row without one', () => {
    const node = render([row({ id: 'cursor', lastRequestAt: Date.now() - 2 * HOUR }), row({ id: 'claude-desktop', name: 'Claude Desktop' })])
    const cursor = node.querySelector('[data-brne=connect-app][data-app=cursor]')
    expect(cursor.dataset.state).toBe('connected')
    expect(cursor.querySelector('[data-brne=connect-last-call]')?.textContent).toBe('Last call 2 h ago')
    const claude = node.querySelector('[data-brne=connect-app][data-app=claude-desktop]')
    expect(claude.dataset.state).toBe('waiting')
    expect(claude.querySelector('[data-brne=connect-last-call]')).toBeNull()
  })

  it('keeps a row Waiting when its last call came before the start of its add, and shows that time', () => {
    const at = Date.now() - 2 * HOUR
    const change = { state: 'done', kind: 'add', startedAt: at + MIN, endedAt: at + MIN + 10, outcome: { ok: true } }
    const node = render([row({ id: 'cursor', lastRequestAt: at, change })])
    const cursor = node.querySelector('[data-brne=connect-app][data-app=cursor]')
    expect(cursor.dataset.state).toBe('waiting')
    expect(cursor.querySelector('[data-brne=connect-last-call]')?.textContent).toBe('Last call 2 h ago')
  })
})
