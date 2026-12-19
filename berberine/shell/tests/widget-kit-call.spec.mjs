/**
 * The action calls of a page (`reuse.call`): `useCall()` of @berberine/widget-kit with a stub tool provider, and in a page
 * that the core mounts. Each answer has one shape, and no call throws. `useToolProvider()` gives the tools of the same
 * CallProvider (composable_slot S1, unit slot.kit).
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { CallProvider, mountWidget, useCall, useToolProvider } from '@berberine/widget-kit'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true })
let root
afterEach(() => {
  act(() => { root?.unmount() })
  root = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

/**
 * What `hook` gives a component inside `<CallProvider tools={tools}>`, or with `tools` undefined, in no CallProvider.
 * `thrown` is the error of a component that threw: `act` throws it again.
 */
function hookIn(hook, tools) {
  const seen = {}
  const Control = () => {
    seen.got = hook()
    return null
  }
  root = createRoot(document.body.appendChild(document.createElement('div')))
  try {
    act(() => { root.render(tools === undefined ? h(Control) : h(CallProvider, { tools }, h(Control))) })
  } catch (error) {
    seen.thrown = error
  }
  return seen
}
/** The call function that a component inside a CallProvider gets. */
const callOf = (tools) => hookIn(useCall, tools).got
/** A tool provider of one answer. `asked` holds the calls. */
const provider = (answer, asked = []) => ({ callTool: (input) => {
  asked.push(input)
  return typeof answer === 'function' ? answer() : Promise.resolve(answer)
} })

describe('reuse.call: useCall', () => {
  it('gives the result of the action, and sends the arguments', async () => {
    const asked = []
    expect(await callOf(provider({ content: [], structuredContent: { sent: 2 } }, asked))('reply', { id: 'a', text: 'Hello' })).toEqual({ ok: true, result: { sent: 2 } })
    expect(asked).toEqual([{ name: 'reply', arguments: { id: 'a', text: 'Hello' } }])
  })
  it('sends no arguments as an empty object, and gives an empty result as it is', async () => {
    const asked = []
    const call = callOf(provider({ content: [], structuredContent: null }, asked))
    expect(await call('clear')).toEqual({ ok: true, result: null })
    expect(asked).toEqual([{ name: 'clear', arguments: {} }])
  })
  it('gives a refusal of the action with its message, and with its code and next step when it has them', async () => {
    const refusal = { ok: false, code: 'closed', message: 'The ticket is closed.', nextStep: 'Open it first.' }
    expect(await callOf(provider({ content: [], structuredContent: { ...refusal, more: 1 } }))('reply')).toEqual(refusal)
    expect(await callOf(provider({ content: [], structuredContent: { ok: false, message: 'No.' } }))('reply')).toEqual({ ok: false, message: 'No.' })
  })
  it('gives a result that only looks like a refusal as the result', async () => {
    for (const result of [{ ok: false }, { ok: false, message: 3 }, { ok: true, message: 'Sent.' }, 'no', [false]]) {
      expect(await callOf(provider({ content: [], structuredContent: result }))('reply')).toEqual({ ok: true, result })
    }
  })
  it('gives the text of an action that threw', async () => {
    expect(await callOf(provider({ isError: true, content: [{ type: 'text', text: 'the text is empty' }] }))('reply')).toEqual({ ok: false, message: 'the text is empty' })
    expect(await callOf(provider({ isError: true, content: [] }))('reply')).toEqual({ ok: false, message: 'The host could not run reply.' })
  })
  it('does not throw with a provider that throws, or with no host', async () => {
    expect(await callOf(provider(() => { throw new Error('broken') }))('reply')).toEqual({ ok: false, message: 'broken' })
    expect(await callOf(provider(() => Promise.reject(new Error('gone'))))('reply')).toEqual({ ok: false, message: 'gone' })
    expect(await callOf(null)('reply')).toEqual({ ok: false, message: 'The page has no connection to the host.' })
  })
  it('works in each page with no provider of its own', async () => {
    document.body.append(Object.assign(document.createElement('div'), { id: 'root' }))
    history.replaceState(null, '', '?slug=desk')
    const asked = []
    vi.stubGlobal('EventSource', class { addEventListener() {} close() {} })
    vi.stubGlobal('fetch', async (url, init) => {
      asked.push([url, init?.body])
      return Response.json(String(url).endsWith('/call') ? { ok: true, result: { sent: 1 } } : { text: 'root = Card([])', catalog: 'desk@1', rev: 1 })
    })
    let answer
    const Child = () => {
      const call = useCall()
      return h('button', { id: 'send', onClick: () => { void call('reply', { text: 'Hello' }).then((got) => { answer = got }) } }, 'Send')
    }
    await act(async () => { mountWidget({ catalog: 'desk@1', child: Child }) })
    await vi.waitFor(() => { expect(document.querySelector('#send')).not.toBeNull() })
    await act(async () => { document.querySelector('#send').click() })
    await vi.waitFor(() => { expect(answer).toEqual({ ok: true, result: { sent: 1 } }) })
    expect(asked.at(-1)).toEqual(['/api/widgets/desk/call', JSON.stringify({ action: 'reply', args: { text: 'Hello' } })])
  })
})

describe('slot.kit: useToolProvider', () => {
  it('gives the same tools that the CallProvider around it got', () => {
    const client = provider({ content: [] })
    const inPage = hookIn(useToolProvider, client)
    expect(inPage.thrown).toBeUndefined()
    expect(inPage.got).toBe(client)
    const handlers = { reply: async () => ({ sent: 1 }) }
    expect(hookIn(useToolProvider, handlers).got).toBe(handlers)
    expect(hookIn(useToolProvider, null)).toEqual({ got: null, thrown: undefined })
  })
  it('throws outside the page of a widget, as useCall does', () => {
    expect(hookIn(useCall).thrown?.message).toBe('useCall: the component is outside the page of a widget')
    expect(hookIn(useToolProvider).thrown?.message).toBe('useToolProvider: the component is outside the page of a widget')
  })
})
