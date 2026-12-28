import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let AppearanceView
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ AppearanceView } = await import('../src/main-widget/appearance.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const SKIN = { ok: true, mode: 'system' }

function mount(dock, refresh = () => {}) {
  const calls = []
  const tools = { setDockHide: (args) => new Promise((answer) => { calls.push({ args, answer }) }) }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(AppearanceView, { skin: SKIN, dock, refresh }))) })
  mounted = { root, node }
  const toggle = () => node.querySelector('[data-brne=dock-hide-switch]')
  return { node, calls, toggle, click: () => { act(() => { toggle().click() }) } }
}

describe('the switch that hides the dock', () => {
  it('shows the stored value, and is not there for a program with no dock', () => {
    expect(mount({ ok: true, hide: false }).toggle().getAttribute('aria-checked')).toBe('false')
    act(() => { mounted.root.unmount() })
    expect(mount({ ok: true, hide: true }).toggle().getAttribute('aria-checked')).toBe('true')
    act(() => { mounted.root.unmount() })
    expect(mount(undefined).toggle()).toBeNull()
  })

  it('calls setDockHide, waits with the switch off limits, and keeps the answer until the next read', async () => {
    const refresh = vi.fn()
    const { node, calls, toggle, click } = mount({ ok: true, hide: false }, refresh)
    click()
    expect(calls.map((call) => call.args)).toEqual([{ hide: true }])
    expect([toggle().disabled, toggle().getAttribute('aria-checked')]).toEqual([true, 'true'])
    await act(async () => { calls[0].answer({ ok: true, hide: true, applied: true }) })
    expect([toggle().disabled, toggle().getAttribute('aria-checked')]).toEqual([false, 'true'])
    expect(node.querySelector('[data-brne=dock-hide-note]')).toBeNull()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('goes back and gives the reason when the write is refused', async () => {
    const { node, calls, toggle, click } = mount({ ok: true, hide: false })
    click()
    await act(async () => { calls[0].answer({ ok: false, code: 'write-failed', message: 'the file was not written' }) })
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    expect(node.querySelector('[data-brne=control-error]').textContent).toContain('the file was not written')
  })

  it('says that the dock changes at the next start when Electron main did not take the change', async () => {
    const { node, calls, click } = mount({ ok: true, hide: false })
    click()
    await act(async () => { calls[0].answer({ ok: true, hide: true, applied: false }) })
    expect(node.querySelector('[data-brne=dock-hide-note]').textContent).toContain('next start')
  })
})
