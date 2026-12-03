/**
 * The commit check of the catalog entry Slider (spec ui_sdk, parts ui_sdk.value and ui_sdk.controls). The action runs
 * one time for each commit, at the release of a key or at the end of a drag, never at each move: each run is one
 * Mutation on the host. While the thumb moves, the Slider shows the moving value.
 * The check renders the entry with the real part ui/slider.tsx and UI SDK in jsdom. It replaces the state hooks of
 * OpenUI with stubs: the value is a Query field, and the stub of the action counts each run. Five key presses with the
 * key held down, then one release, are one commit. Run: corepack pnpm exec vitest run --root deepwidgets/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

const runs = vi.hoisted(() => [])

vi.mock('@openuidev/react-lang', async (importOriginal) => ({
  ...(await importOriginal()),
  useStateField: (_name, value) => ({ value, isReactive: false, setValue: () => {} }),
  useTriggerAction: () => (label) => { runs.push(label); return Promise.resolve() },
}))

const { widgetLibrary } = await import('../src/library.tsx')
const SliderEntry = widgetLibrary.components.Slider.component

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

let mounted = null
afterEach(async () => {
  runs.length = 0
  if (mounted === null) return
  await act(async () => { mounted.root.unmount() })
  mounted.container.remove()
  mounted = null
})

/** Mount the entry with the Query field 2 in a range of 0 to 10, and wait for the lazy chunk of the part. */
async function mount() {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted = { root, container }
  await act(async () => { root.render(h(SliderEntry, { props: { label: 'Level', min: 0, max: 10, value: 2, action: { steps: [] } } })) })
  await vi.waitFor(() => { if (container.querySelector('[role="slider"]') === null) throw new Error('no thumb yet') })
  const input = container.querySelector('[role="slider"]')
  const valueText = () => input.getAttribute('aria-valuetext')
  return { input, valueText }
}

const press = async (input, key, repeat) => {
  await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, repeat })) })
}
const release = async (input, key) => {
  await act(async () => { input.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true })) })
}

it('runs the action one time for five steps of one held key, and shows each step while it moves', async () => {
  const { input, valueText } = await mount()
  expect(valueText()).toBe('2')
  input.focus()
  const seen = []
  for (let step = 0; step < 5; step += 1) {
    await press(input, 'ArrowRight', step > 0)
    seen.push(valueText())
  }
  expect(seen).toEqual(['3', '4', '5', '6', '7'])
  expect(runs).toEqual([])
  await release(input, 'ArrowRight')
  expect(runs).toEqual(['Level'])
  // The hold shows the choice until the host answers.
  expect(valueText()).toBe('7')
})

it('runs the action one time for each key press', async () => {
  const { input, valueText } = await mount()
  input.focus()
  for (let step = 0; step < 3; step += 1) {
    await press(input, 'ArrowRight', false)
    await release(input, 'ArrowRight')
  }
  expect(valueText()).toBe('5')
  expect(runs).toEqual(['Level', 'Level', 'Level'])
})
