// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ARRANGED, ARRANGEMENTS, formRules } from '../src/skin/arrange.ts'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { base, PARTS, PARTS_AND_SCRIPTS } from './skin-files.mjs'

const skinOf = (arrangement) => readSkin({ version: 1, name: 'laid-out', title: 'Laid out', arrangement })
const FORMS = ARRANGED.flatMap((name) => Object.keys(ARRANGEMENTS[name].forms).map((form) => [name, form]))

describe('the arrangement of a skin', () => {
  it.each(ARRANGED)('%s has a part that takes it, and starts with the form of the default look', (name) => {
    expect(name === 'popups' ? PARTS_AND_SCRIPTS.includes('--brne-popups-edge') : PARTS.some((source) => new RegExp(`["\\s]brne-${name}["\\s]`).test(source))).toBe(true)
    expect(Object.keys(ARRANGEMENTS[name].forms)[0]).toBe(ARRANGEMENTS[name].own)
  })

  it.each(FORMS)('%s in the form %s keeps the order of the page', (name, form) => {
    expect(formRules(name, form).join('\n')).not.toMatch(/(?:^|[ ;{])(?:order|float|position|direction|grid-row|grid-area|transform)\s*:|-reverse|dense/)
  })

  it('writes the default forms for every page, and only the forms that a skin picks for a skin', () => {
    expect(compileBase(base)).toContain('.brne-labels { display: flex; flex-direction: column }')
    const css = compileSkin(skinOf({ actions: 'end' }))
    expect(css).toContain(':root[data-skin-arrangement="laid-out"] .brne-actions { justify-content: flex-end }')
    expect(css).not.toContain('brne-labels')
  })

  it('keeps a space beside a label also when the space below a label is small', () => {
    expect(compileSkin(skinOf({ labels: 'beside' }))).toMatch(/> :first-child \{ padding-inline-end: max\(0px, calc\(calc\(var\(--spacing\) \* 3\) - var\(--brne-field-gap,/)
  })

  it.each([
    [{ actions: 'middle' }, 'arrangement.actions: write start, end, or fill'],
    [{ header: 'start' }, 'arrangement.header: this app does not know this field'],
  ])('refuses %j', (arrangement, fault) => {
    expect(() => skinOf(arrangement)).toThrow(fault)
  })
})
