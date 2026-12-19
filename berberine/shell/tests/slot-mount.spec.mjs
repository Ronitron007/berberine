/**
 * The kit hooks of a slot, with no outer `Renderer.Root` (composable_slot S1, unit slot.kit). A component of a page reads
 * the tools of the page with `useToolProvider()` and the change count with `useChangeCount()`. Both come from the
 * providers around the page, `CallProvider` and `ChangeProvider`, not from a `Renderer.Root`. Thus a slot can mount its
 * own root anywhere in the page. The last case mounts the real core with a stub host: a probe beside the root of the
 * child must get the tools of that root, and a count that grows at each change frame.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { CallProvider, ChangeProvider, changeCounter, mountWidget, useChangeCount, useToolProvider } from '@berberine/widget-kit'
import { createLibrary, defineComponent, Renderer } from '@openuidev/react-lang'
import { act, createElement as h, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true })

/** What the probe got at its last render. */
let probe
function Probe() {
  probe = { tools: useToolProvider(), changes: useChangeCount() }
  return h('output', { 'data-brne': 'probe' }, String(probe.changes))
}

describe('slot.kit: the providers alone', () => {
  let root
  afterEach(() => {
    act(() => { root?.unmount() })
    root = undefined
    probe = undefined
    document.body.replaceChildren()
  })
  const render = (tree) => {
    root = createRoot(document.body.appendChild(document.createElement('div')))
    act(() => { root.render(tree) })
  }

  it('a component under ChangeProvider sees each bump of its counter', () => {
    const counter = changeCounter()
    let count
    const Count = () => { count = useChangeCount(); return null }
    render(h(ChangeProvider, { value: counter }, h(Count)))
    expect(count).toBe(0)
    act(() => { counter.bump() })
    expect(count).toBe(1)
    act(() => { counter.bump(); counter.bump() })
    expect(count).toBe(3)
    expect(counter.get()).toBe(3)
  })

  it('a probe with no Renderer.Root gets the tools and the change count', () => {
    const tools = { callTool: async () => ({ content: [] }) }
    const counter = changeCounter()
    render(h(CallProvider, { tools }, h(ChangeProvider, { value: counter }, h(Probe))))
    expect(probe.tools).toBe(tools)
    expect(probe.changes).toBe(0)
    act(() => { counter.bump() })
    expect(probe).toEqual({ tools, changes: 1 })
    expect(document.querySelector('[data-brne=probe]').textContent).toBe('1')
  })
})

describe('slot.kit: a probe page that the core mounts', () => {
  /** The stub EventSource of the page. */
  let source
  /** The `toolProvider` that the core gave the child in `root`. */
  let rootTools

  const Words = defineComponent({
    name: 'Words', description: 'Some words.', props: z.object({ words: z.string() }),
    component: ({ props }) => h('span', { 'data-brne': 'words' }, props.words),
  })
  const library = createLibrary({ root: 'Words', components: [Words] })
  // The probe sits beside the Renderer.Root of the child, not inside it.
  const child = ({ root, children }) => {
    rootTools = root.toolProvider
    return h(Fragment, null, h(Probe), h(Renderer.Root, { ...root, library }, children))
  }
  const send = async (message) => {
    await act(async () => { source.onmessage({ data: JSON.stringify(message) }) })
  }

  afterEach(async () => {
    await send({ type: 'removed' })
    vi.unstubAllGlobals()
    probe = undefined
    rootTools = undefined
    document.body.replaceChildren()
  })

  it('gives the probe the tools of the root, and a count that grows at each change frame', async () => {
    vi.stubGlobal('EventSource', class { constructor() { source = this } close() {} })
    vi.stubGlobal('fetch', async () => Response.json({ rev: 1, text: 'root = Words("mounted")', catalog: 'slot-mount@1' }))
    history.replaceState(null, '', '?slug=slot-mount')
    document.body.append(Object.assign(document.createElement('div'), { id: 'root' }))
    await act(async () => { mountWidget({ catalog: 'slot-mount@1', child }) })
    await vi.waitFor(() => { expect(document.querySelector('[data-brne=words]')?.textContent).toBe('mounted') })

    expect(rootTools).not.toBeNull()
    expect(probe.tools).toBe(rootTools)
    expect(probe.changes).toBe(0)
    await send({ type: 'hello', rev: 1, programRev: 1 })
    await send({ type: 'data', rev: 2 })
    expect(probe.changes).toBe(1)
    await send({ type: 'data', rev: 3 })
    expect(probe.changes).toBe(2)
    expect(document.querySelector('[data-brne=probe]').textContent).toBe('2')
    expect(probe.tools).toBe(rootTools)
  })
})
