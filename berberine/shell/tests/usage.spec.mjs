import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const page = vi.hoisted(() => ({ visible: true }))
vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), usePageVisible: () => page.visible }))

let PanelTabs
let UsageView
let USAGE_TEXT
let WelcomeStep
let CallProvider
let ChangeProvider
let changeCounter
let TabShownProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ PanelTabs } = await import('../src/main-widget/library.tsx'))
  ;({ UsageView, USAGE_TEXT } = await import('../src/main-widget/usage.tsx'))
  ;({ WelcomeStep } = await import('../src/setup/steps.tsx'))
  ;({ TabShownProvider } = await import('../src/main-widget/tab-shown.ts'))
  ;({ CallProvider, ChangeProvider, changeCounter } = await import('@berberine/widget-kit'))
})

let mounted
beforeEach(() => { page.visible = true })
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const FRESH = { isAvailable: true, on: true, needsNotice: true, isDeleting: false }
const BATCH = { install: '6b1f3c1e-0000-4000-8000-000000000000', lines: [{ kind: 'event', event: 'used', widget: 'canvas' }] }

async function mount(first, element, last = { at: Date.UTC(2026, 11, 26, 9), lines: 1, text: JSON.stringify(BATCH) }, isUp = true) {
  let usage = { ...first }
  const calls = []
  const counter = changeCounter()
  const host = { isUp: true, canSave: true }
  const answers = {
    usage: () => usage,
    usageSent: () => last === null ? {} : { last },
    setUsage: ({ on }) => { usage = { ...usage, on, needsNotice: false, isDeleting: !on }; if (!host.canSave) throw new Error('not saved'); return { ok: true, ...usage } },
    usageNotice: ({ did }) => { if (did === 'read') usage = { ...usage, needsNotice: false }; return { ok: true, ...usage } },
  }
  const tools = { callTool: ({ name, arguments: args }) => { calls.push([name, args]); if (!host.isUp) return Promise.reject(new Error('no host')); return Promise.resolve({ content: [], structuredContent: answers[name](args) }) } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  mounted = { root, node }
  const draw = () => act(async () => { root.render(h(ChangeProvider, { value: counter }, h(CallProvider, { tools }, element()))) })
  const find = (name) => node.querySelector(`[data-brne="${name}"]`)
  const click = (name) => act(async () => { find(name).click() })
  const comeUp = () => act(async () => { host.isUp = true; counter.bump() })
  host.isUp = isUp
  await draw()
  return { host, comeUp, node, calls, find, click, draw, told: () => calls.filter(([name]) => name === 'usageNotice').map(([, { did }]) => did) }
}
const panel = () => h(PanelTabs, { title: 'berberine', tabs: [], render: () => null })
const settings = () => h(TabShownProvider, { value: true }, h(UsageView))

describe('the notice in the panel', () => {
  it('tells the host one time that it was on the screen, and stays until Got it', async () => {
    const { find, click, draw, told } = await mount(FRESH, panel)
    expect(find('usage-notice').textContent).toContain(USAGE_TEXT)
    await draw()
    expect(told()).toEqual(['shown'])
    await click('usage-notice-close')
    expect(find('usage-notice')).toBeNull()
    expect(told()).toEqual(['shown', 'read'])
  })

  it('tells the host nothing while the panel is hidden', async () => {
    page.visible = false
    const { calls, draw, told } = await mount(FRESH, panel)
    expect(calls).toEqual([])
    page.visible = true
    await draw()
    expect(told()).toEqual(['shown'])
  })

  it('has the switch, and stays after a turn off', async () => {
    const { calls, find, click } = await mount(FRESH, panel)
    await click('usage-switch')
    expect(calls.at(-1)).toEqual(['setUsage', { on: false }])
    expect(find('usage-switch').getAttribute('aria-checked')).toBe('false')
    expect(find('usage-notice')).not.toBeNull()
  })

  it.each([['the user read it', { needsNotice: false }], ['berberine can not send', { isAvailable: false, on: false, needsNotice: false }]])('does not show when %s', async (_why, extra) => {
    const { find, told } = await mount({ ...FRESH, ...extra }, panel)
    expect(find('usage-notice')).toBeNull()
    expect(told()).toEqual([])
  })
})

describe('the step Welcome', () => {
  it('shows the text and the switch, and tells the host', async () => {
    const { find, told } = await mount(FRESH, () => h(WelcomeStep, { onNext: () => {} }))
    expect(find('setup-usage').textContent).toContain(USAGE_TEXT)
    expect(told()).toEqual(['shown'])
  })

  it('shows the text when the host comes up after the page', async () => {
    const { find, told, comeUp } = await mount(FRESH, () => h(WelcomeStep, { onNext: () => {} }), null, false)
    expect(find('setup-usage')).toBeNull()
    await comeUp()
    expect(find('setup-usage').textContent).toContain(USAGE_TEXT)
    expect(told()).toEqual(['shown'])
  })

  it('shows nothing about it when berberine can not send', async () => {
    const { find } = await mount({ ...FRESH, isAvailable: false, needsNotice: false }, () => h(WelcomeStep, { onNext: () => {} }))
    expect(find('setup-usage')).toBeNull()
  })
})

describe('the section Usage data', () => {
  it('shows the last batch exactly as it left', async () => {
    const { find, click } = await mount({ ...FRESH, needsNotice: false }, settings)
    await click('usage-show-sent')
    expect(JSON.parse(find('usage-sent').querySelector('pre').textContent)).toEqual(BATCH)
    await click('usage-show-sent')
    expect(find('usage-sent')).toBeNull()
  })

  it('says that nothing was sent yet', async () => {
    const { find, click } = await mount({ ...FRESH, needsNotice: false }, settings, null)
    await click('usage-show-sent')
    expect(find('usage-sent-none')).not.toBeNull()
  })

  it('says what a turn off does', async () => {
    const { find, click } = await mount({ ...FRESH, needsNotice: false }, settings)
    await click('usage-switch')
    expect(find('usage-off').textContent).toContain('deletes what it sent')
    expect(find('usage-show-sent')).toBeNull()
  })

  it('has the same switch as the notice, whichever one the user turns', async () => {
    const both = () => h('div', null, panel(), settings())
    const { node } = await mount(FRESH, both)
    const states = () => [...node.querySelectorAll('[data-brne="usage-switch"]')].map((one) => one.getAttribute('aria-checked'))
    await act(async () => { node.querySelectorAll('[data-brne="usage-switch"]')[0].click() })
    expect(states()).toEqual(['false', 'false'])
    await act(async () => { node.querySelectorAll('[data-brne="usage-switch"]')[1].click() })
    expect(states()).toEqual(['true', 'true'])
  })

  it('shows what the host does when the choice is not saved', async () => {
    const { host, find, click } = await mount({ ...FRESH, needsNotice: false }, settings)
    host.canSave = false
    await click('usage-switch')
    expect(find('usage-switch').getAttribute('aria-checked')).toBe('false')
    expect(find('control-error')).not.toBeNull()
  })

  it('has no switch when berberine can not send', async () => {
    const { find } = await mount({ ...FRESH, isAvailable: false, on: false, needsNotice: false }, settings)
    expect(find('usage-unavailable')).not.toBeNull()
    expect(find('usage-switch')).toBeNull()
  })
})
