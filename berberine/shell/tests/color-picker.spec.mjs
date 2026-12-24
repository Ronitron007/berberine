import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { ColorPicker } from '../src/main-widget/look-pickers.tsx'

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

let mounted = null
afterEach(async () => {
  if (mounted !== null) {
    await act(async () => { mounted.root.unmount() })
    mounted.container.remove()
    mounted = null
  }
  vi.useRealTimers()
})

async function mount() {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted = { root, container }
  const picks = []
  await act(async () => { root.render(h(ColorPicker, { name: 'Sample', color: '#3a7bd5', onPick: (color) => { picks.push(color) } })) })
  const field = container.querySelector('[data-brne="hex-field"]')
  return { picks, field }
}

async function type(field, text) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  await act(async () => {
    setValue.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const wait = async (ms) => { await act(async () => { vi.advanceTimersByTime(ms) }) }

it('sends no short hex colour after a pause in the typing, and sends the complete colour', async () => {
  vi.useFakeTimers()
  const { picks, field } = await mount()
  await type(field, '#F5E')
  await wait(300)
  expect(picks).toEqual([])
  await type(field, '#F5E663')
  await wait(300)
  expect(picks.map((color) => color.toLowerCase())).toEqual(['#f5e663'])
})

it('sends the waiting colour when the picker closes inside the wait, and only one time', async () => {
  vi.useFakeTimers()
  const { picks, field } = await mount()
  await type(field, '#F5E663')
  await wait(100)
  expect(picks).toEqual([])
  await act(async () => { mounted.root.unmount() })
  mounted.container.remove()
  mounted = null
  expect(picks.map((color) => color.toLowerCase())).toEqual(['#f5e663'])
  await wait(300)
  expect(picks).toHaveLength(1)
})

it('sends nothing more when the picker closes after the wait sent the colour', async () => {
  vi.useFakeTimers()
  const { picks, field } = await mount()
  await type(field, '#F5E663')
  await wait(300)
  expect(picks.map((color) => color.toLowerCase())).toEqual(['#f5e663'])
  await act(async () => { mounted.root.unmount() })
  mounted.container.remove()
  mounted = null
  expect(picks).toHaveLength(1)
})
