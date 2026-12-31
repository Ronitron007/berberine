// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compileBase, compileSkin } from '../src/skin/compile.ts'
import { MATERIAL_NAMES } from '../src/skin/contract.ts'
import { readSkin } from '../src/skin/load.ts'
import { EXCEPTIONS, ratioOf, SMALL_INITIALS, TEXT_NAMES, TEXTS, textClass } from '../src/skin/text.ts'
import { base, loadSkin, NAMED_PARTS, only, PARTS, PARTS_AND_SCRIPTS } from './skin-files.mjs'

const type = { text: ['Menlo'], code: ['Courier New'], strong: 600, controlCase: 'none', controlSpacing: 0 }
const calm = { time: 120, curve: [0.2, 0, 0, 1] }
const motion = { control: calm, panel: { ...calm, entry: { kind: 'fade' } }, leave: calm }
const partOf = (css, part) => css.split(`@layer brne-skin.${part} {`)[1].split('\n}\n')[0]

describe('the fonts of a skin', () => {
  const titleFont = (own) => /--bb-font-brand: ([^;]+)/.exec(compileSkin(readSkin({ version: 1, name: 'fonts', title: 'Fonts', type: { ...type, ...own } })))[1]

  it('give a title the font of the text, or a font of its own', () => {
    expect(titleFont({})).toBe('"Menlo", system-ui, sans-serif')
    expect(titleFont({ title: ['Didot'] })).toBe('"Didot", system-ui, sans-serif')
  })
})

describe('the text styles', () => {
  const read = (prefix) => new Set([...PARTS_AND_SCRIPTS.matchAll(new RegExp(`brne-${prefix}-[a-z]+(?:-[a-z]+)*`, 'g'))].map(([name]) => name))
  const styled = (styles) => compileSkin(only({ type: { ...type, styles } }))

  it('each reach a part, and no part names a style that does not exist', () => {
    expect([...read('text')].sort()).toEqual(TEXT_NAMES.map(textClass).sort())
    expect([...read('own')].sort()).toEqual(Object.keys(EXCEPTIONS).map((name) => `brne-own-${name}`).sort())
  })

  it('are in place of each fixed size, except where the room for the text is fixed', () => {
    const fixed = NAMED_PARTS.flatMap(([part, source]) => [...source.matchAll(/(?<=[\s"'`])text-(?:\[\d+px\]|xs|sm|base|lg|\d?xl)(?=[\s"'`])/g)].map(([size]) => `${part} ${size}`))
    expect([...new Set(fixed)].sort()).toEqual(['composer text-[10px]', 'date-picker text-[10px]', 'date-picker text-xs', 'stat text-lg', 'text text-2xl', 'text text-base', 'text text-lg'])
  })

  it('have a rule of the app for each style, below each skin', () => {
    const own = partOf(compileBase(readSkin(base)), 'base')
    for (const name of [...TEXT_NAMES.map(textClass), ...Object.keys(EXCEPTIONS).map((part) => `brne-own-${part}`)]) expect(own, name).toContain(`.${name} { `)
    expect(partOf(styled({ caption: { size: 13, line: 18 } }), 'look')).toContain('.brne-text-caption { font-size: 0.8125rem; line-height: 1.3847 }')
  })

  it('give each line the whole height that it names, in the steps of 1/64 px that a browser counts in', () => {
    for (const { bounds } of Object.values(TEXTS)) for (let size = bounds.size[0]; size <= bounds.size[1]; size += 1) for (let line = size; line <= (bounds.line?.[1] ?? 0); line += 1) {
      const ratio = ratioOf(line, size)
      expect(ratio, `${line} on ${size}`).toMatch(/^\d(?:\.\d{1,4})?$/)
      expect(Math.floor(Number((Number(ratio) * size * 64).toFixed(6))) / 64, `${line} on ${size}`).toBe(line)
    }
  })

  it('take a size, a line, a weight, and a spacing from a skin', () => {
    expect(styled({ numberLarge: { size: 44, line: 48, weight: 300, spacing: -0.02 } })).toContain('.brne-text-number-large { font-size: 2.75rem; line-height: 1.091; font-weight: 300; letter-spacing: -0.02em }')
  })

  it('give the letters of an Avatar one size, and the small and the large Avatar a share of it', () => {
    expect(styled({ initials: { size: 13, weight: 500 } })).toContain('.brne-text-initials { font-size: 0.8125rem; font-weight: 500 }')
    const [, source] = NAMED_PARTS.find(([part]) => part === 'avatar')
    expect([...source.matchAll(/calc\((\d)em\/(\d)\)/g)].map(([, up, down]) => up / down)).toEqual([SMALL_INITIALS, 4 / 3])
  })

  it('refuse letters that do not fit in the smallest Avatar of the skin', () => {
    const { shape } = loadSkin('bevel.json')
    const withAvatar = (sm, size, density = 1) => () => compileSkin(only({ type: { ...type, styles: { initials: { size } } }, shape: { corners: shape.corners, density, sizes: { avatar: { corner: 4, sm } } } }))
    expect(withAvatar(24, 15)).not.toThrow()
    expect(withAvatar(20, 12)).not.toThrow()
    expect(withAvatar(undefined, 15)).not.toThrow()
    expect(withAvatar(undefined, 15, 0.875)).toThrow('two wide letters do not fit in a small Avatar of 21. Write 13 or less')
    expect(withAvatar(20, 14)).toThrow('type.styles.initials.size: two wide letters do not fit in a small Avatar of 20. Write 12 or less')
  })

  it('give the text of the page itself the size of the body', () => {
    expect(styled({ body: { size: 13, line: 20 } })).toMatch(/data-skin-type="only"\] body, [^{]*\.brne-text-body \{ font-size: 0.8125rem/)
  })

  it('give each title and each number the title font, and nothing else', () => {
    const rule = styled({}).split('\n').find((line) => line.includes('font-family: var(--bb-font-brand)'))
    expect([...rule.matchAll(/\.(brne-text-[\w-]+)/g)].map((match) => match[1])).toEqual(['title', 'number', 'numberLarge', 'numberHero'].map(textClass))
  })

  it('can each be at each end of its range', () => {
    for (const end of [0, 1]) {
      const styles = Object.fromEntries(TEXT_NAMES.map((name) => [name, { size: TEXTS[name].bounds.size[end], ...(TEXTS[name].bounds.line && { line: TEXTS[name].bounds.line[1] }) }]))
      expect(() => styled(styles), String(end)).not.toThrow()
    }
  })

  it.each([
    ['text that nobody can read', { body: { size: 9, line: 18 } }, 'type.styles.body.size: write a number from 12 to 18'],
    ['text that does not fit in a Button', { control: { size: 24, line: 22 } }, 'type.styles.control.size: write a number from 12 to 17'],
    ['lines that touch', { body: { size: 16, line: 17 } }, 'type.styles.body.line: the lines are too near to each other. Write 20 or more for a size of 16'],
    ['a title that is smaller than the text below it', { body: { size: 17, line: 24 } }, 'type.styles.body.size: title (14) can not be smaller than body (17). Give both'],
    ['a note that is bigger than its text', { caption: { size: 15, line: 20 } }, 'type.styles.caption.size: body (14) can not be smaller than caption (15)'],
    ['a big number that is smaller than a small one', { number: { size: 36, line: 40 }, numberLarge: { size: 30, line: 36 } }, 'type.styles.numberLarge.size: numberLarge (30) can not be smaller than number (36)'],
    ['a weight that is too thin for small text', { caption: { size: 12, line: 16, weight: 200 } }, 'type.styles.caption.weight: write a number from 400 to 800'],
    ['letters that overlap', { title: { size: 16, line: 20, spacing: -0.4 } }, 'type.styles.title.spacing: write a number from -0.05 to 0.12'],
    ['a style that does not exist', { banner: { size: 16, line: 20 } }, 'type.styles.banner: this app does not know this field'],
    ['the words of a chart that are bigger than the text', { body: { size: 12, line: 18 }, axis: { size: 13, line: 16 } }, 'type.styles.body.size: body (12) can not be smaller than axis (13)'],
    ['a line for letters that stand alone', { initials: { size: 13, line: 16 } }, 'type.styles.initials.line: these letters stand alone, so they have no line'],
    ['letters that fill up in a small Avatar', { initials: { size: 13, weight: 800 } }, 'type.styles.initials.weight: the holes of small letters fill up'],
    ['a font for one style', { title: { size: 16, line: 20, font: 'Didot' } }, 'type.styles.title.font: this app does not know this field'],
    ['a size with a unit', { title: { size: '1rem', line: 20 } }, 'type.styles.title.size: write a number from 12 to 24'],
  ])('are refused with %s', (_name, styles, message) => {
    expect(() => styled(styles)).toThrow(message)
  })
})

describe('the motion of a skin', () => {
  const moving = (edit) => { const copy = structuredClone(motion); edit(copy); return () => compileSkin(only({ motion: copy })) }
  const entering = (entry) => moving((copy) => { copy.panel.entry = entry })().split('\n').filter((line) => line.includes('.brne-enter'))

  it('sets the time of each control through the variables that the classes of the parts read', () => {
    const css = moving((copy) => { copy.control = { time: 90, curve: [0.3, 0, 0, 1] } })()
    expect(css).toContain('--default-transition-duration: 90ms; --default-transition-timing-function: cubic-bezier(0.3, 0, 0, 1)')
  })

  it('has a rule for each way in, and only the fade needs none', () => {
    expect(entering({ kind: 'fade' })).toEqual([])
    expect(entering({ kind: 'grow', from: 0.9 }).join('\n')).toContain('transform: scale(0.9)')
    const slide = entering({ kind: 'slide', by: 8 }).join('\n')
    for (const [side, from] of [['bottom', '0, -8px'], ['top', '0, 8px'], ['right', '-8px, 0'], ['left', '8px, 0']]) expect(slide).toContain(`:where([data-side=${side}]) { transform: translate(${from}) }`)
  })

  it('reaches each popup, and no popup keeps a time of its own', () => {
    for (const source of PARTS) for (const [classes] of source.matchAll(/"[^"]*(?:brne-overlay|bg-backdrop)[^"]*"/g)) {
      if (/data-(?:starting|ending)-style/.test(classes)) throw new Error(`a popup with a movement of its own: ${classes}`)
    }
    expect(PARTS.join('\n').match(/brne-enter/g).length).toBe(9)
    expect(PARTS_AND_SCRIPTS).not.toMatch(/duration-(?:\d|\[)/)
  })

  it.each([
    ['a control that a person waits for', (copy) => { copy.control.time = 900 }, 'motion.control.time: write a number from 0 to 300'],
    ['a curve that goes back in time', (copy) => { copy.panel.curve = [1.4, 0, 0, 1] }, 'motion.panel.curve.0: write a number from 0 to 1'],
    ['a curve with a name', (copy) => { copy.leave.curve = 'ease-in' }, 'motion.leave.curve: write a curve as four numbers'],
    ['no way out', (copy) => { delete copy.leave }, 'motion.leave'],
    ['a popup that flies over the window', (copy) => { copy.panel.entry = { kind: 'slide', by: 400 } }, 'motion.panel.entry.by: write a number from 2 to 12'],
    ['a popup that spins', (copy) => { copy.panel.entry = { kind: 'spin' } }, 'motion.panel.entry.kind: write { "kind": "fade" }'],
    ['a way in for a small control', (copy) => { copy.control.entry = { kind: 'fade' } }, 'motion.control.entry: this app does not know this field'],
  ])('is refused with %s', (_name, edit, message) => {
    expect(moving(edit)).toThrow(message)
  })

  it('stops each movement when a person asks for less motion, whatever the skin says', () => {
    const rule = partOf(compileBase(readSkin(base)), 'fixed').split('\n').find((line) => line.includes('prefers-reduced-motion'))
    for (const name of MATERIAL_NAMES) expect(rule).toMatch(new RegExp(`\\.brne-${name}[,\\s]`))
    const [, kept] = /transition-property: ([^!]+) !important/.exec(rule)
    expect(kept.split(', ').filter((property) => !/color|shadow|fill|stroke/.test(property))).toEqual([])
    expect(rule).toContain('.brne-enter { transition-property: none !important; transform: none !important }')
  })
})
