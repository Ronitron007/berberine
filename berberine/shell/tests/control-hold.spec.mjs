/**
 * The hold check of the catalog entries Combobox and Slider (spec ui_sdk, parts ui_sdk.value and ui_sdk.controls). They
 * use the hold of the Select: a value from a Query changes only when the host answers, so the control shows the choice
 * of the person until the Query field changes, or for 1.5 s after the action ends. After the Query field changes, the
 * control must show the Query field again, also when a host write sets the value of before the choice. When the Query
 * field stays at the value of before the choice, the control shows the Query field again 1.5 s after the action ends
 * (`hold_timer_unchecked` of the review of #250). That case runs on the fake timers of vitest.
 * The check replaces the state hooks of OpenUI and the parts ui/combobox.tsx and ui/slider.tsx with stubs, so the props
 * of each entry are the Query field. Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ choose: null }))

vi.mock('@openuidev/react-lang', async (importOriginal) => ({
  ...(await importOriginal()),
  // A value from a Query: the field is not reactive, and the entry gets the value as a prop.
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
  // React runs act() only where the environment says that it supports act().
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

let mounted = null
afterEach(async () => {
  if (mounted === null) return
  await act(async () => { mounted.root.unmount() })
  mounted.container.remove()
  mounted = null
})

/** Mounts the entry with the Query field `value`. Each call of the result renders it again with a new Query field. */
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
      // A widget_call write sets the old value within 1.5 s of the end of the action.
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
      // With no action, the choice shows until the Query field changes.
      expect(shown()).toBe(String(picked))
      await render(other)
      expect(shown()).toBe(String(other))
      await render(base)
      expect(shown()).toBe(String(base))
    })
  })
}
