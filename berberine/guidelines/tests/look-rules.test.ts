import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseGuidelines } from '../src/record.ts'
import { contrast, look, LOOK_RULES } from '../src/looks/rules.ts'
import { box, control, plate, seen, text } from './facts.ts'

const CASES: Array<[string, Parameters<typeof look>[0]]> = [
  ['target-size', seen({ controls: [control('button "x"', box(16, 16, 18, 18))] })],
  ['text-contrast', seen({ texts: [text({ color: '170,170,170,255' })], behind: ['255,255,255'] })],
  ['text-size', seen({ texts: [text({ size: 10 })] })],
  ['few-sizes', seen({ texts: [11, 13, 15, 17, 22, 26].map((size) => text({ size })) })],
  ['window-margin', seen({ texts: [text({ box: box(12, 16, 80, 18) })] })],
  ['corner-in-corner', seen({ plates: [plate('card', box(16, 16, 300, 100), 16), plate('field', box(20, 20, 292, 92), 4, { inside: 0, levels: 2 })] })],
  ['one-main-button', seen({ controls: ['Save', 'Send'].map((name, at) => control(name, box(16 + at * 100, 60, 64, 32), { fill: '255,196,35,255' })) })],
  ['outlines', seen({ plates: [plate('field', box(20, 20, 100, 40), 4, { levels: 3 })] })],
  ['cut-text', seen({ texts: [text({ cut: true })] })],
  ['control-gap', seen({ controls: [control('button "a"', box(16, 16, 40, 28)), control('button "b"', box(60, 16, 40, 28))] })],
  ['same-height', seen({ controls: [control('button "a"', box(16, 16, 40, 28)), control('button "b"', box(64, 16, 40, 32))] })],
  ['almost-aligned', seen({ texts: [text({ starts: true }), text({ starts: true, box: box(18, 60, 80, 18) })] })],
  ['line-height', seen({ texts: [text({ lines: 3, lineHeight: 15 })] })],
  ['line-length', seen({ window: { width: 900, height: 480, scrollWidth: 900 }, texts: [text({ lines: 2, box: box(16, 16, 700, 36) })] })],
  ['one-space-scale', seen({ spaces: [{ name: 'card', size: 10 }] })],
  ['no-sideways', seen({ window: { width: 340, height: 480, scrollWidth: 380 } })],
  ['fast-controls', seen({ controls: [control('button "a"', box(16, 16, 40, 28), { slowest: 400 })] })],
]

const faultsOf = (facts: Parameters<typeof look>[0]) => look(facts, true).map(({ rule }) => rule)

describe('the layout rules', () => {
  it('finds nothing wrong in a tidy window', () => {
    const tidy = seen({
      texts: [text()], behind: ['255,255,255'],
      controls: [control('button "Save"', box(16, 60, 64, 32), { fill: '255,196,35,255' }), control('button "Cancel"', box(88, 60, 72, 32))],
      plates: [plate('card', box(16, 100, 300, 100), 16), plate('field', box(20, 104, 292, 92), 12, { inside: 0, levels: 2 })],
      spaces: [{ name: 'card', size: 16 }],
    })
    expect(look(tidy, true)).toEqual([])
  })

  it.each(CASES)('%s finds its fault and no other rule does', (rule, facts) => {
    expect(faultsOf(facts)).toEqual([rule])
  })

  it('has one test case for each rule, and each rule names guidelines of the record', () => {
    expect(CASES.map(([rule]) => rule)).toEqual(LOOK_RULES.map(({ id }) => id))
    const known = new Set(parseGuidelines(readFileSync(new URL('../data/guidelines.jsonl', import.meta.url), 'utf8')).flatMap(({ id, aliases }) => [id, ...aliases]))
    expect(LOOK_RULES.filter(({ guidelines }) => guidelines.length === 0 || guidelines.some((id) => !known.has(id)))).toEqual([])
  })

  it('leaves out the window rules for a part that is not a whole page', () => {
    expect(look(seen({ texts: [text({ box: box(0, 0, 80, 18) })] }), false)).toEqual([])
  })

  it('sees two buttons of one group that differ in height, and lets the parts of one group touch', () => {
    const [low, high] = [control('button "a"', box(16, 16, 40, 28), { group: 0 }), control('button "b"', box(56, 16, 40, 32), { group: 0 })]
    expect(faultsOf(seen({ controls: [low, high] }))).toEqual(['same-height'])
  })

  it('does not compare a plate with the text inside it', () => {
    const [badge, word, title] = [plate('badge', box(16, 46, 100, 22), 4, { starts: true }), text({ starts: true, box: box(18, 48, 60, 18) }), text({ starts: true })]
    expect(faultsOf(seen({ plates: [badge], texts: [word, title] }))).toEqual([])
    expect(faultsOf(seen({ plates: [badge], texts: [word, title, text({ starts: true, box: box(18, 90, 60, 18) })] }))).toEqual(['almost-aligned'])
  })

  it('takes no button for a main button when the page has no accent colour', () => {
    const bare = ['a', 'b'].map((name, at) => control(name, box(16 + at * 100, 60, 64, 32), { fill: '0,0,0,0' }))
    expect(faultsOf(seen({ accent: '0,0,0,0', controls: bare }))).toEqual([])
  })

  it('allows rows of one list to touch, but not two different controls', () => {
    const rows = [control('list-row "a"', box(16, 16, 300, 42)), control('list-row "b"', box(16, 60, 300, 42))]
    expect(faultsOf(seen({ controls: rows }))).toEqual([])
    expect(faultsOf(seen({ controls: [rows[0] as (typeof rows)[number], control('input ""', box(16, 60, 300, 42))] }))).toEqual(['control-gap'])
  })
})

it('contrast gives the ratio of WCAG, also for a see-through colour', () => {
  expect(contrast('0,0,0,255', '255,255,255')).toBeCloseTo(21)
  expect(contrast('0,0,0,0', '255,255,255')).toBeCloseTo(1)
})
