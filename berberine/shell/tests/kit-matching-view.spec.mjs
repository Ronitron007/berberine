/**
 * The section Kit matching of the Settings tab (spec kit_matching, S10, unit 5; plan review focus 2). The two switches
 * Ask first and Scan at install write the settings file through the action setKitMatching of main. A file with no key
 * shows "Not set", with both switches off. While a call runs, both rows stay in place and both switches are disabled
 * (moving_target). An answer that comes after a newer one never replaces it (late_result). A settings file that does
 * not parse shows its error and disables both switches.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let KitMatchingView
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ KitMatchingView } = await import('../src/main-widget/kit-matching.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const FILE = '/home/.berberine/berberine/settings.json'
const NOT_SET = { ok: true, file: FILE, set: false }
const setting = (askFirst, scanAtInstall) => ({ ok: true, file: FILE, set: true, askFirst, scanAtInstall })

/** Each call of setKitMatching waits here, so the check decides when and in which order the answers come. */
function mount(kitMatching, refresh = () => {}) {
  const calls = []
  const tools = { setKitMatching: (args) => new Promise((answer) => { calls.push({ args, answer }) }) }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(KitMatchingView, { kitMatching, refresh }))) })
  mounted = { root, node }
  return { node, calls }
}

const row = (node, name) => node.querySelector(`[data-brne=kit-matching-row][data-switch=${name}]`)
const toggle = (node, name) => row(node, name).querySelector('[role=switch]')
const click = (element) => { act(() => { element.click() }) }
const answer = async (call, value) => { await act(async () => { call.answer(value) }) }

describe('a settings file with no kit matching key', () => {
  it('shows Not set, both rows in place, and both switches off', () => {
    const { node } = mount(NOT_SET)
    expect(node.querySelector('[data-brne=kit-matching-not-set]')?.textContent).toBe('Not set')
    expect(['askFirst', 'scanAtInstall'].map((name) => row(node, name) !== null)).toEqual([true, true])
    expect(toggle(node, 'askFirst').getAttribute('aria-checked')).toBe('false')
    expect(toggle(node, 'scanAtInstall').getAttribute('aria-checked')).toBe('false')
    expect(node.querySelector('[data-brne=kit-matching-error]')).toBeNull()
  })

  it('shows no badge once a key is set', () => {
    const { node } = mount(setting(false, true))
    expect(node.querySelector('[data-brne=kit-matching-not-set]')).toBeNull()
    expect(toggle(node, 'scanAtInstall').getAttribute('aria-checked')).toBe('true')
    expect(toggle(node, 'askFirst').getAttribute('aria-checked')).toBe('false')
  })
})

describe('a switch', () => {
  it('calls setKitMatching with its own key only, and keeps both rows disabled while the call runs', async () => {
    const refresh = vi.fn()
    const { node, calls } = mount(NOT_SET, refresh)
    click(toggle(node, 'scanAtInstall'))
    expect(calls.map((call) => call.args)).toEqual([{ scanAtInstall: true }])
    expect(toggle(node, 'scanAtInstall').disabled).toBe(true)
    expect(toggle(node, 'askFirst').disabled).toBe(true)
    expect(row(node, 'askFirst')).not.toBeNull()
    expect(refresh).not.toHaveBeenCalled()
    await answer(calls[0], { file: FILE, set: true, askFirst: false, scanAtInstall: true })
    expect(toggle(node, 'scanAtInstall').disabled).toBe(false)
    expect(toggle(node, 'scanAtInstall').getAttribute('aria-checked')).toBe('true')
    expect(toggle(node, 'askFirst').getAttribute('aria-checked')).toBe('false')
    expect(node.querySelector('[data-brne=kit-matching-not-set]')).toBeNull()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('shows the refusal of the host, and keeps the old value', async () => {
    const { node, calls } = mount(setting(false, false))
    click(toggle(node, 'askFirst'))
    await answer(calls[0], { ok: false, code: 'write-failed', message: 'the settings file was not written' })
    expect(node.querySelector('[data-brne=control-error]')?.textContent).toBe('the settings file was not written')
    expect(toggle(node, 'askFirst').getAttribute('aria-checked')).toBe('false')
    expect(toggle(node, 'askFirst').disabled).toBe(false)
  })

  it('never lets an answer that comes late replace a newer one (late_result)', async () => {
    const refresh = vi.fn()
    const { node, calls } = mount(NOT_SET, refresh)
    // Two presses before the first call ends: the page can not stop them with the disabled switch.
    act(() => { toggle(node, 'askFirst').click(); toggle(node, 'scanAtInstall').click() })
    expect(calls.map((call) => call.args)).toEqual([{ askFirst: true }, { scanAtInstall: true }])
    await answer(calls[1], { file: FILE, set: true, askFirst: true, scanAtInstall: true })
    await answer(calls[0], { file: FILE, set: true, askFirst: true, scanAtInstall: false })
    expect(toggle(node, 'askFirst').getAttribute('aria-checked')).toBe('true')
    expect(toggle(node, 'scanAtInstall').getAttribute('aria-checked')).toBe('true')
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

describe('a settings file that does not parse', () => {
  it('shows the error, and disables both switches', () => {
    const { node } = mount({ ...NOT_SET, error: 'the settings file does not match { "kitMatching": {} }' })
    expect(node.querySelector('[data-brne=kit-matching-error]')?.textContent).toContain('the settings file does not match')
    expect(toggle(node, 'askFirst').disabled).toBe(true)
    expect(toggle(node, 'scanAtInstall').disabled).toBe(true)
  })

  it('shows the refusal of a host with no MCP settings, and the loading state while the query loads', () => {
    const refused = mount({ ok: false, code: 'unavailable', message: 'this host has no MCP server' })
    expect(refused.node.querySelector('[data-brne=main-problem]')?.textContent).toBe('this host has no MCP server')
    act(() => { mounted.root.unmount() })
    mounted.node.remove()
    const loading = mount(null)
    expect(loading.node.querySelector('[aria-busy=true]')).not.toBeNull()
    expect(loading.node.querySelector('[role=switch]')).toBeNull()
  })
})
