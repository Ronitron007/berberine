/**
 * The hold check of the catalog entry Select (spec ui_sdk, part ui_sdk.value). A value from a Query changes only when
 * the host answers. Thus the Select shows the choice of the person until the Query field changes, or for 1.5 s after
 * the action ends. After the Query field changes, the Select must show the Query field again, also when a host write
 * sets the value of before the choice.
 * The check replaces the state hooks of OpenUI and the part ui/select.tsx with stubs, so the props of the entry are the
 * Query field. Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

const stub = vi.hoisted(() => ({ choose: null }))

vi.mock('@openuidev/react-lang', async (importOriginal) => ({
  ...(await importOriginal()),
  // A value from a Query: the field is not reactive, and the entry gets the value as a prop.
  useStateField: (_name, value) => ({ value, isReactive: false, setValue: () => {} }),
  useTriggerAction: () => () => Promise.resolve(),
}))

vi.mock('../src/ui/select.tsx', async () => {
  const { createElement } = await import('react')
  return {
    Select: ({ value, onValueChange }) => {
      stub.choose = onValueChange
      return createElement('span', { 'data-brne': 'select-value' }, value ?? '')
    },
  }
})

const { widgetLibrary } = await import('../src/library.tsx')
const SelectEntry = widgetLibrary.components.Select.component
const TONES = ['neutral', 'warm', 'formal']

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
async function mount(props) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted = { root, container }
  const render = async (value) => {
    await act(async () => { root.render(h(SelectEntry, { props: { label: 'Tone', options: TONES, ...props, value } })) })
  }
  const shown = () => container.querySelector('[data-brne="select-value"]')?.textContent
  return { render, shown }
}

async function choose(value) {
  await act(async () => { stub.choose(value) })
}

it('shows a host write back to the old value after the host took the choice, with an action', async () => {
  const { render, shown } = await mount({ action: { steps: [] } })
  await render('neutral')
  expect(shown()).toBe('neutral')
  await choose('warm')
  expect(shown()).toBe('warm')
  await render('warm')
  expect(shown()).toBe('warm')
  // A widget_call write sets the old value within 1.5 s of the end of the action.
  await render('neutral')
  expect(shown()).toBe('neutral')
})

it('keeps no stale choice after the Query field changes, with no action', async () => {
  const { render, shown } = await mount({})
  await render('neutral')
  await choose('warm')
  // With no action, the choice shows until the Query field changes.
  expect(shown()).toBe('warm')
  await render('formal')
  expect(shown()).toBe('formal')
  await render('neutral')
  expect(shown()).toBe('neutral')
})
