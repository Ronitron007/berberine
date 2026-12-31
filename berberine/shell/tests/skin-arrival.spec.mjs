import { Renderer } from '@openuidev/react-lang'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { widgetLibrary } from '../src/library.tsx'
import { follow, NO_ROWS } from '../src/program/row-keys.ts'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { useChartMotion } from '../src/ui/chart.tsx'
import { base, NAMED_PARTS, only } from './skin-files.mjs'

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
    expect(css({})).not.toMatch(/brne-(?:arrive|ready)/)
    expect(css({ arrive: { ...calm, entry: slide } })).toContain('.brne-arrive { --brne-arrive-from: -8px; animation: brne-arrive 120ms cubic-bezier(0.2, 0, 0, 1) }')
    expect(css({ arrive: { ...calm, entry: { kind: 'fade' } } })).toContain('--brne-arrive-from: 0px')
  })

  it('stays still when it opens with its List, because the List is ready only after each time that a skin can give', () => {
    const [, ready] = /--brne-ready 0s (\d+)ms/.exec(css({ arrive: { ...calm, entry: slide } }))
    expect(() => css({ arrive: { ...calm, time: Number(ready), entry: slide } })).toThrow('motion.arrive.time: write a number from 0 to 400')
  })

  it('stands in a part that holds the switch', () => {
    const withClass = (name) => NAMED_PARTS.filter(([, source]) => source.includes(name)).map(([part]) => part).sort()
    expect(withClass('brne-arrive')).toEqual(['alert', 'list', 'table'])
    expect(withClass('brne-holder')).toEqual(['list', 'table'])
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
  const through = (...lists) => lists.reduce((old, names) => follow(old, names), NO_ROWS).keys

  it.each([
    ['a new row at the top', [['a', 'b'], ['new', 'a', 'b']], [2, 0, 1]],
    ['a new row at the end', [['a', 'b'], ['a', 'b', 'new']], [0, 1, 2]],
    ['a row that goes away', [['a', 'b', 'c'], ['b', 'c']], [1, 2]],
    ['a row that changes its words', [['a', 'b'], ['a', 'b2']], [0, 1]],
    ['a log that keeps two rows', [['b', 'a'], ['c', 'b']], [2, 0]],
    ['two rows that change places', [['a', 'b'], ['b', 'a']], [1, 0]],
    ['rows with the same words', [['a', 'a'], ['a', 'a', 'a']], [0, 1, 2]],
    ['a key that is not used again', [['a', 'b'], ['a'], ['a', 'c']], [0, 2]],
  ])('stays with its content: %s', (_name, lists, keys) => {
    expect(through(...lists)).toEqual(keys)
  })

  it.each([
    ['List', '[data-brne=list-row]', (names) => `List([${names.map((name) => `ListRow("${name}")`).join(', ')}])`],
    ['Table', '[data-slot=table-body] tr', (names) => `Table([Col("Name")], [${names.map((name) => `["${name}"]`).join(', ')}])`],
  ])('keeps the element of each old row of a %s in a program', async (_name, rows, write) => {
    const show = async (names) => {
      await draw(h(Renderer, { response: `root = Card([${write(names)}])`, library: widgetLibrary }))
      return Object.fromEntries([...document.querySelectorAll(rows)].map((row) => [row.textContent, row]))
    }
    const before = await show(['a', 'b'])
    const after = await show(['new', 'a', 'b'])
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

  it('has the pace of the skin in the box that follows the pointer', () => {
    expect(css({ chart: { ...calm, time: 0 } })).toContain('.recharts-tooltip-wrapper[style*=transition] { transition-duration: 0ms !important')
    expect(css({})).not.toContain('recharts')
  })
})
