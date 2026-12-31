// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileBase } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { sizes } from '../src/skin/sizes.ts'
import { about, base, PARTS, refusals } from './skin-files.mjs'

const sized = (name, given, edit = () => undefined) => refusals(name, (skin) => { skin.shape.sizes = { ...skin.shape.sizes, ...given }; edit(skin) })

describe('a size at its end', () => {
  it.each([
    ['group', { gap: 0 }, { gap: 32 }], ['option', { height: 24, side: 6 }, { height: 48, side: 6 }], ['tabs', { height: 32, side: 6 }, { height: 64, side: 6 }], ['badge', { height: 16, side: 4 }, { height: 32, side: 4 }],
    ['slider', { track: 4, thumb: { width: 4, height: 12 } }, { track: 4, thumb: { width: 4, height: 44 } }],
  ])('of %s loads, and one step more does not', (kind, least, most) => {
    const thinLine = ({ surface }) => { surface.note.rest.lineWidth = 1 }
    expect(sized('ink', { [kind]: least }, thinLine)).toEqual([])
    expect(sized('ink', { [kind]: most }, thinLine)).toEqual([])
    const beyond = JSON.parse(JSON.stringify(most).replace(/\d+(?=[^\d]*$)|(?<="height":)\d+(?=,)/, (value) => String(Number(value) + 1)))
    expect(sizes.safeParse({ [kind]: beyond }).success).toBe(false)
  })
})

describe('two controls that touch', () => {
  it('have an edge between them, or a point of space', () => {
    expect(sized('plain', { group: { gap: 0 } }).join('\n')).toMatch(/^shape\.sizes\.group\.gap: the edge between two Buttons that touch in the light mode is 0/)
    expect(sized('plain', { group: { gap: 1 } })).toEqual([])
  })

  it('can have an inner shadow or a line as their edge, and a shadow below them is no edge', () => {
    const plain = (rest) => sized('plain', { group: { gap: 0 } }, ({ surface }) => { Object.assign(surface.raised.rest, rest) }).filter((fault) => fault.includes('two Buttons'))
    expect(plain({ shadow: [{ x: 0, y: 0, blur: 0, spread: 1, colour: 'text', inset: true }] })).toEqual([])
    expect(plain({ line: 'text', lineWidth: 1 })).toEqual([])
    expect(plain({ shadow: [{ x: 0, y: 2, blur: 4, colour: 'text' }] })).toHaveLength(2)
    expect(plain({ shadow: [{ x: 0, y: -3, blur: 0, colour: 'text', inset: true }] })).toHaveLength(2)
    expect(plain({ shadow: [{ x: 3, y: 0, blur: 0, colour: 'text', inset: true }] })).toEqual([])
    expect(plain({ line: 'text', lineWidth: 1, lineSides: 'bottom' })).toHaveLength(2)
  })

  it('counts a chip too, also a chosen one', () => {
    expect(sized('terminal', { group: { gap: 0 } }).filter((fault) => fault.includes('two chips'))).not.toEqual([])
    const chosen = sized('ink', { group: { gap: 0 } }, ({ surface }) => { surface.note.chosen = { fill: 'text', ink: 'page', line: 'text', shadow: [] } })
    expect(chosen.join('\n')).toContain('the edge between two chips that touch')
  })

  it('do not hide the focus mark of each other', () => {
    expect(compileBase(readSkin(base))).toContain('.brne-group > :where(:focus-visible, :has(:focus-visible)) { z-index: 1 }')
    const groups = PARTS.join('\n').match(/[\w-]+ gap-\(--brne-group-gap,/g)
    expect(groups.length).toBeGreaterThan(6)
    expect(groups.filter((group) => !group.startsWith('brne-group '))).toEqual([])
  })
})

describe('a low Badge', () => {
  it('has room for its letters inside its line', () => {
    const low = (lineWidth, more = {}) => about(sized('ink', { badge: { height: 16, side: 6 } }, ({ surface }) => { Object.assign(surface.note.rest, { lineWidth, ...more }) }), 'the room inside the line')
    expect(low(2)).toEqual([])
    expect(low(3)).toEqual(['shape.sizes.badge.height: the room inside the line of a Badge for letters of 11 is -1. It must be 0 or more'])
    expect(low(3, { lineSides: 'bottom' })).toEqual(low(3))
  })

  it('has it with a size of its own too, when the skin packs the page', () => {
    const packed = (lineWidth) => about(sized('ink', { badge: undefined }, ({ surface, shape, type }) => { shape.density = 0.875; type.styles.tag.size = 12; surface.note.rest.lineWidth = lineWidth }), 'the room inside the line')
    expect(packed(2)).toEqual([])
    expect(packed(3)).toEqual(['surface.note.rest.lineWidth: the room inside the line of a Badge for letters of 12 is -0.5. It must be 0 or more'])
  })
})
