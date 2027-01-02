// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileSkin } from '../src/skin/compile.ts'
import { NAMED_PARTS, only, refusals } from './skin-files.mjs'

const CORNERS = { xs: 4, sm: 6, md: 8, lg: 10, xl: 12, panel: 14, knob: 999 }
const styled = (icons) => compileSkin(only({ shape: { corners: CORNERS, density: 1, icons } }))
const SIZES = { tiny: 12, small: 14, normal: 18, large: 22, huge: 28 }
const given = (icons) => refusals('ink', ({ shape }) => { shape.icons = icons })

describe('the icons of a skin', () => {
  it('have a line and ends, and an icon that a page draws with another line keeps it', () => {
    expect(styled({ line: 1.5, ends: 'square' })).toContain('.lucide[stroke-width="2"] { stroke-width: 1.5; stroke-linecap: square; stroke-linejoin: miter }')
    expect(styled({ line: 2.5 })).toContain('stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round')
    expect(compileSkin(only({ shape: { corners: CORNERS, density: 1 } }))).not.toContain('.lucide')
  })

  it('have five sizes, and each part reads one of them', () => {
    expect(styled({ sizes: SIZES })).toContain('--brne-icon-tiny: 12px; --brne-icon-small: 14px; --brne-icon-normal: 18px; --brne-icon-large: 22px; --brne-icon-huge: 28px')
    const sources = NAMED_PARTS.map(([, source]) => source).join('\n')
    for (const name of Object.keys(SIZES)) expect(sources).toContain(`size-(--brne-icon-${name},`)
  })

  it('have no fixed size in a part', () => {
    const fixed = NAMED_PARTS.filter(([, source]) => /svg[^\s"'`]*\]:size-[\d.]|<\w+Icon\b[^>]*\bsize-[\d.]/.test(source)).map(([name]) => name)
    expect(fixed).toEqual([])
  })

  it.each([
    ['a line that fades away in the smallest icon', { line: 1.75, sizes: { ...SIZES, tiny: 10 } }, 'shape.icons.line: the line of an icon of 10 fades away. Write 2 or more'],
    ['a big icon that is smaller than a small one', { sizes: { ...SIZES, normal: 14, small: 16 } }, 'shape.icons.sizes.normal: normal can not be smaller than small (16)'],
    ['ends that this app does not know', { ends: 'arrow' }, 'shape.icons.ends: write round or square'],
    ['a thin line beside heavy words', { line: 1.5 }, 'shape.icons.line: an icon is too thin beside the words of a Button. Write 1.75 or more for letters of 14 with the weight 800'],
  ])('are refused with %s', (_, icons, fault) => {
    expect(given(icons)).toEqual([expect.stringContaining(fault)])
  })

  it('are refused with a thick line beside light words', () => {
    expect(refusals('bevel', ({ shape }) => { shape.icons = { line: 3 } })).toEqual([expect.stringContaining('shape.icons.line: an icon is too thick beside the words of a Button. Write 2.5 or less')])
  })
})
