/**
 * The check that the own component of a page wins over an entry with the same name (`kit_in_programs.own`). `extend` of
 * OpenUI throws at such a name. Then each new entry of the set would break the next install of a page that already has a
 * component of that name. The programs render with the real renderer of OpenUI.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { defineComponent, Renderer } from '@openuidev/react-lang'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { widgetLibrary } from '../src/library.tsx'

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true })
let root
afterEach(async () => {
  await act(async () => { root?.unmount() })
  root = undefined
  document.body.replaceChildren()
})

/** A component of a page. Its one argument has another meaning than the first argument of the entry. */
const own = (name) => defineComponent({
  name, description: 'Of the page.', props: z.object({ port: z.number() }), component: ({ props }) => h('i', null, `own ${name} ${String(props.port)}`),
})
const SLOTS = ['Card.children', 'List.children']

/** Renders a program. Gives its container, and the program errors must be none. */
async function draw(library, response) {
  const container = document.body.appendChild(document.createElement('div'))
  const errors = []
  root = createRoot(container)
  await act(async () => { root.render(h(Renderer.Root, { response, library, onError: (found) => { errors.push(...found) } }, h(Renderer.Content))) })
  expect(errors).toEqual([])
  return container
}
/** The names that the children of an entry take. */
const children = (library, name) => library.toJSONSchema().$defs[name].properties.children.items.anyOf.map((one) => one.$ref.split('/').pop())

describe('a page adds a component with the name of an entry', () => {
  it('draws the component of the page in each parent, next to a component with a new name', async () => {
    const library = widgetLibrary.extend({ components: { add: [{ component: own('Button'), slots: SLOTS }, { component: own('Knob'), slots: SLOTS }] } })
    const page = await draw(library, 'root = Card([Button(1), Row([Button(2)]), Knob(3)])')
    expect([...page.querySelectorAll('i')].map((one) => one.textContent)).toEqual(['own Button 1', 'own Button 2', 'own Knob 3'])
    expect(page.querySelector('button')).toBeNull()
  })

  it('works with no slots, as the root, and in a second extend', async () => {
    const card = defineComponent({ name: 'Card', description: 'Of the page.', props: z.object({ children: z.array(z.any()) }), component: ({ props, renderNode }) => h('main', null, renderNode(props.children)) })
    const library = widgetLibrary.extend({ components: { add: [own('Button')] } }).extend({ components: { add: [own('Badge'), card] } })
    const page = await draw(library, 'root = Card([Button(1), Badge(2)])')
    expect(page.querySelector('main')?.textContent).toBe('own Button 1own Badge 2')
  })

  it('does not change the set of the shared page', async () => {
    const before = JSON.stringify(widgetLibrary.toJSONSchema())
    widgetLibrary.extend({ components: { add: [{ component: own('Button'), slots: SLOTS }] } })
    expect(JSON.stringify(widgetLibrary.toJSONSchema())).toBe(before)
    const page = await draw(widgetLibrary, 'root = Card([Button("Save")])')
    expect(page.querySelector('button')?.textContent).toBe('Save')
  })
})

describe('the list of Nodes', () => {
  const parents = ['Card', 'Row', 'List', 'Dialog', 'Popover']
  it('is the same for each children argument: each entry except Col and Series', () => {
    const all = Object.keys(widgetLibrary.components).filter((name) => name !== 'Col' && name !== 'Series').sort()
    for (const name of parents) expect(children(widgetLibrary, name).sort(), name).toEqual(all)
  })

  it('gets a new component of a page only in its slots, and still prints as Node', () => {
    const library = widgetLibrary.extend({ components: { add: [{ component: own('Knob'), slots: SLOTS }] } })
    expect(parents.filter((name) => children(library, name).includes('Knob'))).toEqual(['Card', 'List'])
    for (const name of parents) expect(library.toSpec().components[name].signature, name).toMatch(/children: \(Node\)\[\]/u)
  })
})
