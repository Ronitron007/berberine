import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ choose: null }))

vi.mock('@openuidev/react-lang', async (importOriginal) => ({
  ...(await importOriginal()),
  useStateField: (_name, value) => ({ value, isReactive: false, setValue: () => {} }),
  useTriggerAction: () => () => Promise.resolve(),
}))

vi.mock('../src/ui/combobox.tsx', async () => {
  const { createElement } = await import('react')
  return {
    Combobox: ({ value, onValueChange }) => {
      stub.choose = onValueChange
      return createElement('span', { 'data-brne': 'shown' }, value ?? '')
    },
  }
})

vi.mock('../src/ui/slider.tsx', async () => {
  const { createElement } = await import('react')
  return {
    Slider: ({ value, onValueCommit }) => {
      stub.choose = onValueCommit
      return createElement('span', { 'data-brne': 'shown' }, value === null ? '' : String(value))
    },
  }
})

const { widgetLibrary } = await import('../src/library.tsx')

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

let mounted = null
afterEach(async () => {
  if (mounted === null) return
  await act(async () => { mounted.root.unmount() })
  mounted.container.remove()
  mounted = null
})

function mount(entry, props) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted = { root, container }
  const render = async (value) => {
    await act(async () => { root.render(h(entry, { props: { ...props, value } })) })
  }
  const shown = () => container.querySelector('[data-brne="shown"]')?.textContent
  return { render, shown }
}

async function choose(value) {
  await act(async () => { stub.choose(value) })
}

const cases = [
  { name: 'Combobox', props: { label: 'Tone', options: ['neutral', 'warm', 'formal'] }, values: ['neutral', 'warm', 'formal'] },
  { name: 'Slider', props: { label: 'Level', min: 0, max: 10 }, values: [3, 7, 9] },
]

for (const { name, props, values } of cases) {
  const [base, picked, other] = values
  describe(name, () => {
    const entry = widgetLibrary.components[name].component

    it('shows a host write back to the old value after the host took the choice, with an action', async () => {
      const { render, shown } = mount(entry, { ...props, action: { steps: [] } })
      await render(base)
      expect(shown()).toBe(String(base))
      await choose(picked)
      expect(shown()).toBe(String(picked))
      await render(picked)
      expect(shown()).toBe(String(picked))
      await render(base)
      expect(shown()).toBe(String(base))
    })

    it('shows the Query field again 1.5 s after the action ends, when the host keeps the old value', async () => {
      vi.useFakeTimers()
      try {
        const { render, shown } = mount(entry, { ...props, action: { steps: [] } })
        await render(base)
        await choose(picked)
        expect(shown()).toBe(String(picked))
        await act(async () => { await vi.advanceTimersByTimeAsync(1499) })
        expect(shown()).toBe(String(picked))
        await act(async () => { await vi.advanceTimersByTimeAsync(1) })
        expect(shown()).toBe(String(base))
      } finally {
        vi.useRealTimers()
      }
    })

    it('keeps no stale choice after the Query field changes, with no action', async () => {
      const { render, shown } = mount(entry, props)
      await render(base)
      await choose(picked)
      expect(shown()).toBe(String(picked))
      await render(other)
      expect(shown()).toBe(String(other))
      await render(base)
      expect(shown()).toBe(String(base))
    })
  })
}
