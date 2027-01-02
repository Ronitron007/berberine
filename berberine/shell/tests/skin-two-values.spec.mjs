import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileSkin, wear } from '../src/skin/compile.ts'
import { FRAMED } from '../src/skin/controls.ts'
import { MATERIAL_NAMES, MATERIALS } from '../src/skin/contract.ts'
import { readSkin } from '../src/skin/load.ts'
import { NAMED_PARTS } from './skin-files.mjs'

const { opened, watched } = vi.hoisted(() => {
  const opened = new Map()
  return { opened, watched: (name) => async (original) => ({ ...await original(), [name]: (props) => { opened.set(name, props); return null } }) }
})
vi.mock('@ui-sdk/react/tooltip', watched('TooltipContent'))
vi.mock('@ui-sdk/react/popover', watched('PopoverContent'))
vi.mock('@ui-sdk/react/select', watched('SelectContent'))
const { Tooltip } = await import('../src/ui/tooltip.tsx')
const { Popover } = await import('../src/ui/popover.tsx')
const { Select } = await import('../src/ui/select.tsx')
const { Button } = await import('../src/ui/button.tsx')

const source = Object.fromEntries(NAMED_PARTS)
let root
let sheet
const show = (element) => act(async () => { root.render(element) })
const give = (values) => { sheet.textContent = `body { ${Object.entries(values).map(([name, value]) => `--brne-${name}: ${value}`).join('; ')} }` }
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  sheet = document.head.appendChild(document.createElement('style'))
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(async () => { await act(async () => { root.unmount() }); sheet.remove(); document.body.replaceChildren(); wear(document.documentElement, {}) })

describe('the distance of a Tooltip', () => {
  const tip = (child) => show(h(Tooltip, { text: 'Help' }, child))
  const link = h('a', { href: '#there' }, 'a word')

  it.each([
    ['a Button', h(Button, null, 'Save'), 6],
    ['a ghost Button', h(Button, { variant: 'ghost' }, 'Save'), 6],
    ['a link in a text', link, 14],
    ['a link Button', h(Button, { variant: 'link' }, 'More'), 14],
  ])('from %s can be its own', async (_, child, distance) => {
    give({ 'tip-gap': '6px', 'tip-bare': '14px' })
    await tip(child)
    expect(opened.get('TooltipContent').sideOffset).toBe(distance)
  })

  it('is the same from each control when the skin gives one value, or none', async () => {
    give({ 'tip-gap': '9px' })
    await tip(link)
    expect(opened.get('TooltipContent').sideOffset).toBe(9)
    give({})
    await tip(h('a', { href: '#here' }, 'another word'))
    expect(opened.get('TooltipContent').sideOffset).toBe(6)
  })

  it('knows each material that has a body', () => {
    const withABody = MATERIAL_NAMES.filter((name) => !MATERIALS[name].words && MATERIALS[name].may.concat(MATERIALS[name].states).some((state) => ['focus', 'hover', 'chosen'].includes(state)) && MATERIALS[name].of === undefined)
    expect(withABody.filter((name) => !['plate', 'thumb'].includes(name)).map((name) => `.brne-${name}`).sort()).toEqual(FRAMED.split(', ').sort())
  })
})

describe('the edge of a popup that lines up with its button', () => {
  const both = h('div', null, h(Popover, { label: 'More' }, 'Text'), h(Select, { label: 'Unit', options: [{ value: 'k', label: 'Kilogram' }], value: 'k', onValueChange: () => undefined }))
  const edges = () => ['PopoverContent', 'SelectContent'].map((name) => opened.get(name).align)

  it('follows the skin, also when the skin changes while the page is open', async () => {
    await show(both)
    expect(edges()).toEqual([undefined, undefined])
    const skin = readSkin({ version: 1, name: 'edged', title: 'Edged', arrangement: { popups: 'end' } })
    expect(compileSkin(skin)).toContain(':root[data-skin-arrangement="edged"] body { --brne-popups-edge: end }')
    give({ 'popups-edge': 'end' })
    await act(async () => { wear(document.documentElement, { arrangement: 'edged' }); await new Promise((settled) => { setTimeout(settled, 0) }) })
    expect(edges()).toEqual(['end', 'end'])
  })
})

describe('a second value', () => {
  it.each([
    ['list', 'row-trail', 'row-gap'],
    ['popover', 'popup-bottom', 'popup-ends'],
    ['date-picker', 'popup-bottom', 'popup-ends'],
    ['tooltip', 'tip-bottom', 'tip-ends'],
  ])('of %s falls back to the first one: %s, then %s', (part, second, first) => {
    expect(source[part]).toContain(`var(--brne-${second},var(--brne-${first},`.replace(/^var\(/, part === 'list' || part === 'tooltip' ? '(' : 'var('))
  })

  it('sets the space between the Buttons of a Dialog', () => {
    expect(source.dialog).toMatch(/brne-actions [^"]*gap-\(--brne-dialog-actions,--spacing\(2\)\)/)
  })
})
