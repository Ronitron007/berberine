import { Renderer } from '@openuidev/react-lang'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { widgetLibrary } from '../src/library.tsx'
import { follow, namesOf, NO_ROWS } from '../src/program/row-keys.ts'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { Alert } from '../src/ui/alert.tsx'
import { useChartMotion } from '../src/ui/chart.tsx'
import { List, ListRow } from '../src/ui/list.tsx'
import { Dialog } from '../src/ui/dialog.tsx'
import { Popover } from '../src/ui/popover.tsx'
import { Table, TableBody, TableRow } from '../src/ui/table.tsx'
import { Tabs, TabsContent } from '../src/ui/tabs.tsx'
import { base, only } from './skin-files.mjs'

const calm = { time: 120, curve: [0.2, 0, 0, 1] }
const slide = { kind: 'slide', by: 8 }
const css = (own) => compileSkin(only({ motion: { control: calm, panel: { ...calm, entry: { kind: 'fade' } }, leave: calm, ...own } }))

let root
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true })
afterEach(async () => {
  await act(async () => { root?.unmount() })
  root = undefined
  document.body.replaceChildren()
  document.body.removeAttribute('style')
  vi.restoreAllMocks()
})
async function draw(element) {
  root ??= createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => { root.render(h(StrictMode, null, element)) })
}

describe('a row that arrives', () => {
  it('moves in only when the skin says how', () => {
    expect(css({})).not.toContain('brne-arrive')
    expect(css({ arrive: { ...calm, entry: slide } })).toContain('.brne-arrive { --brne-arrive-from: -8px; animation: brne-arrive 120ms cubic-bezier(0.2, 0, 0, 1) }')
    expect(css({ arrive: { ...calm, entry: { kind: 'fade' } } })).toContain('--brne-arrive-from: 0px')
  })

  describe('on the page', () => {
    let now
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
      vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => now)
      now = 'visible'
    })
    afterEach(() => { vi.useRealTimers() })
    const wait = (time) => act(async () => { await vi.advanceTimersByTimeAsync(time) })
    const arriving = () => [...document.querySelectorAll('.brne-arrive')].map((thing) => thing.textContent)
    const rows = (...names) => [
      h(List, { key: 'list' }, names.map((name) => h(ListRow, { key: name, title: name }))),
      h(Table, { key: 'table' }, h(TableBody, null, names.map((name) => h(TableRow, { key: name }, h('td', null, `${name} cell`))))),
    ]

    it('moves when it comes later, and it is an old row after its time', async () => {
      await draw(rows('a'))
      expect(arriving()).toEqual([])
      await wait(2000)
      await draw(rows('new', 'a'))
      expect(arriving()).toEqual(['new', 'new cell'])
      await wait(1100)
      expect(arriving()).toEqual([])
    })

    it('stays still while its List opens, also when its data comes a little later', async () => {
      await draw(rows())
      await wait(400)
      await draw(rows('a'))
      await wait(500)
      expect(arriving()).toEqual([])
    })

    it('stays still in a window that nobody sees', async () => {
      await draw(rows('a'))
      await wait(2000)
      now = 'hidden'
      await draw(rows('new', 'a'))
      expect(arriving()).toEqual([])
    })

    it('is an Alert too, but not one that opens with its tab or its popup', async () => {
      const alert = h(Alert, null, 'busy')
      await wait(600_000)
      await draw([h(Tabs, { key: 'tabs', value: 'one' }, h(TabsContent, { value: 'one' }, alert)), h(Popover, { key: 'popover', label: 'More', defaultOpen: true }, alert)])
      expect(document.querySelectorAll('[role=alert]')).toHaveLength(2)
      expect(arriving()).toEqual([])
      await draw([h(Dialog, { key: 'dialog', label: 'Open', title: 'A plan' }, alert)])
      await act(async () => { document.querySelector('[data-brne=dialog-trigger]').click() })
      expect(document.querySelectorAll('[role=alert]')).toHaveLength(1)
      expect(arriving()).toEqual([])
      await draw(alert)
      expect(arriving()).toEqual(['busy'])
    })
  })

  it('does not move with Reduce Motion', () => {
    expect(compileBase(readSkin(base))).toMatch(/prefers-reduced-motion: reduce\) \{[^\n]*\.brne-arrive \{ animation: none !important \}/)
  })

  it.each([
    ['a row that grows', { arrive: { ...calm, entry: { kind: 'grow', from: 0.9 } } }, 'motion.arrive.entry.kind: write { "kind": "fade" } or { "kind": "slide", "by": 8 }'],
    ['a row with no way in', { arrive: calm }, 'motion.arrive.entry'],
    ['a row at one speed', { arrive: { time: 200, curve: [0, 0, 1, 1], entry: slide } }, 'motion.arrive.curve: a thing that moves at one speed'],
    ['a chart that a person waits for', { chart: { ...calm, time: 1200 } }, 'motion.chart.time: write a number from 0 to 800'],
    ['a chart at one speed', { chart: { time: 200, curve: [0.3, 0.3, 0.7, 0.7] } }, 'motion.chart.curve: a thing that moves at one speed'],
    ['a bar that runs past its value', { chart: { time: 200, curve: [0.2, 1.4, 0.4, 1] } }, 'motion.chart.curve.1: write a number from 0 to 1'],
  ])('is refused with %s', (_name, own, message) => {
    expect(() => css(own)).toThrow(message)
  })
})

describe('the key of a row', () => {
  const through = (...lists) => lists.reduce((old, names) => follow(old, names.map((name) => namesOf(name, name.split(' ')[0]))), NO_ROWS).keys

  it.each([
    ['a new row at the top', [['a', 'b'], ['new', 'a', 'b']], [2, 0, 1]],
    ['a new row at the end', [['a', 'b'], ['a', 'b', 'new']], [0, 1, 2]],
    ['a row that goes away', [['a', 'b', 'c'], ['b', 'c']], [1, 2]],
    ['a row that changes its words', [['a', 'b'], ['a', 'b2']], [0, 1]],
    ['a log that keeps two rows', [['b', 'a'], ['c', 'b']], [2, 0]],
    ['two rows that change places', [['a', 'b'], ['b', 'a']], [1, 0]],
    ['rows with the same words', [['a', 'a'], ['a', 'a', 'a']], [0, 1, 2]],
    ['a new row while each value changes', [['API 12', 'DB 5'], ['Cache 2', 'API 13', 'DB 6']], [2, 0, 1]],
    ['a new row while each word behind the first one changes', [['API up', 'DB up'], ['Cache new', 'API down', 'DB down']], [2, 0, 1]],
    ['a value that changes behind a word that repeats', [['OK API 12', 'OK DB 5'], ['OK Cache 2', 'OK API 13', 'OK DB 6']], [2, 0, 1]],
    ['a feed of numbered rows that keeps two', [['Build 42', 'Build 41'], ['Build 43', 'Build 42']], [2, 0]],
    ['a key that is not used again', [['a', 'b'], ['a'], ['a', 'c']], [0, 2]],
  ])('stays with its content: %s', (_name, lists, keys) => {
    expect(through(...lists)).toEqual(keys)
  })

  it.each([
    ['List', '[data-brne=list-row]', (names) => `List([${names.map((name) => `ListRow("${name}")`).join(', ')}])`],
    ['Table', '[data-slot=table-body] tr', (names) => `Table([Col("Name")], [${names.map((name) => `["${name}"]`).join(', ')}])`],
  ])('keeps the element of each old row of a %s in a program', async (_name, rows, write) => {
    const show = async (...names) => {
      await draw(h(Renderer, { response: `root = Card([${write(names)}])`, library: widgetLibrary }))
      return Object.fromEntries([...document.querySelectorAll(rows)].map((row) => [row.textContent, row]))
    }
    const before = await show('a', 'b')
    const after = await show('new', 'a', 'b')
    expect(Object.keys(after)).toEqual(['new', 'a', 'b'])
    expect(after.a === before.a && after.b === before.b).toBe(true)
  })
})

describe('the motion of a chart', () => {
  const motion = async (seen) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(seen)
    let found
    const Reader = () => { found = useChartMotion(); return null }
    await draw(h(Reader))
    return found
  }
  const wear = (time) => { document.body.style.cssText = `--brne-chart-time: ${time}ms; --brne-chart-curve: cubic-bezier(0.2, 0, 0, 1)` }

  it('is off in the default look, and off with the time 0', async () => {
    expect(await motion('visible')).toEqual({ isAnimationActive: false })
    wear(0)
    expect(await motion('visible')).toEqual({ isAnimationActive: false })
  })

  it('takes the pace of the skin, and leaves Reduce Motion to the library', async () => {
    wear(300)
    expect(await motion('visible')).toEqual({ isAnimationActive: 'auto', animationDuration: 300, animationEasing: 'cubic-bezier(0.2, 0, 0, 1)' })
  })

  it('follows a skin that changes while the chart is open', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    let found
    const Reader = () => { found = useChartMotion(); return null }
    await draw(h(Reader))
    await act(async () => {
      wear(300)
      document.documentElement.setAttribute('data-skin-motion', 'other')
      await new Promise((done) => { setTimeout(done) })
    })
    document.documentElement.removeAttribute('data-skin-motion')
    expect(found.animationDuration).toBe(300)
  })

  it('is off in a window that nobody sees', async () => {
    wear(300)
    expect(await motion('hidden')).toEqual({ isAnimationActive: false })
  })

  it('stops when the window goes away', async () => {
    let seen = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => seen)
    wear(300)
    let found
    const Reader = () => { found = useChartMotion(); return null }
    await draw(h(Reader))
    expect(found.isAnimationActive).toBe('auto')
    seen = 'hidden'
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(found.isAnimationActive).toBe(false)
  })

  it('has the pace of the skin in the box that follows the pointer, but not with Reduce Motion', () => {
    expect(css({ chart: { ...calm, time: 0 } })).toMatch(/prefers-reduced-motion: no-preference\) \{ [^\n{]*\.recharts-tooltip-wrapper\[style\*=transition\] \{ transition-duration: 0ms !important/)
    expect(css({})).not.toContain('recharts')
  })
})
