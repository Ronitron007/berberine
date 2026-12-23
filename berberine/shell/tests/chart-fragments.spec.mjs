import { act, createElement as h, Fragment, version } from 'react'
import { createRoot } from 'react-dom/client'
import { Bar, BarChart, Cell, XAxis } from 'recharts'
import { beforeAll, expect, it } from 'vitest'

const DATA = [{ name: 'a', value: 3, other: 1 }, { name: 'b', value: 5, other: 2 }]
const CELL_FILLS = ['#111111', '#222222']
const OTHER_FILL = '#999999'

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

it('runs with the React 19 of the shell', () => {
  expect(version).toMatch(/^19\./)
})

it('draws each series of a bar chart whose children are React 19 fragments, with the fill of each Cell', async () => {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const chart = h(BarChart, { width: 400, height: 300, data: DATA },
    h(XAxis, { dataKey: 'name' }),
    h(Fragment, null,
      h(Bar, { dataKey: 'value', isAnimationActive: false },
        h(Fragment, null, CELL_FILLS.map((fill) => h(Cell, { key: fill, fill })))),
      h(Bar, { dataKey: 'other', fill: OTHER_FILL, isAnimationActive: false })))
  await act(async () => { root.render(chart) })
  const fills = [...container.querySelectorAll('.recharts-bar-rectangle .recharts-rectangle')].map((node) => node.getAttribute('fill'))
  expect(fills).toEqual([...CELL_FILLS, OTHER_FILL, OTHER_FILL])
  await act(async () => { root.unmount() })
  container.remove()
})
