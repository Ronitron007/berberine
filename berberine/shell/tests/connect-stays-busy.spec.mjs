import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

it('stays busy from the press until the host gives the end of that change, also when a refresh makes new data', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { ConnectAppsView } = await import('../src/main-widget/connect.tsx')
  const { CallProvider } = await import('@berberine/widget-kit')
  const startedAt = Date.now()
  const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: { ok: true, app: 'cursor', change: { state: 'running', kind: 'add', startedAt } } }) }
  const app = (fields) => ({ id: 'cursor', name: 'Cursor', found: true, entry: false, adapterPath: '/bin/a', configFile: 'f', preview: 'p', savePlace: 's', afterAdd: 'r', ...fields })
  const older = { state: 'done', kind: 'remove', startedAt: startedAt - 9, endedAt: startedAt - 5, outcome: { ok: true } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const show = (fields) => act(() => { root.render(h(CallProvider, { tools }, h(ConnectAppsView, { apps: [app(fields)], refresh: () => {} }))) })
  const busy = () => node.querySelector('[data-app=cursor]').dataset.busy
  show({ change: older })
  expect(busy()).toBe('false')
  await act(async () => { node.querySelector('[data-brne=connect]').click() })
  expect(busy()).toBe('true')
  show({ change: older })
  expect(busy()).toBe('true')
  show({ change: { state: 'running', kind: 'add', startedAt } })
  expect(busy()).toBe('true')
  show({ change: { state: 'done', kind: 'add', startedAt, endedAt: startedAt + 1, outcome: { ok: true } } })
  expect(busy()).toBe('false')
  act(() => { root.unmount() })
  node.remove()
})
