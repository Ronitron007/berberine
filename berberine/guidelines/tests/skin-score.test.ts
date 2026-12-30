import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { parseGuidelines } from '../src/record.ts'
import { CORE_PARTS, judgeSkins, parseSkinRound, parseSkinSheet, sumSkins, type Outcome, type SkinAnswer } from '../src/skin-score.ts'

const data = async (name: string) => readFile(new URL(`../data/${name}`, import.meta.url), 'utf8')
const guidelines = parseGuidelines(await data('guidelines.jsonl'))
const sheet = parseSkinSheet(await data('skin-sheet.jsonl'))
const tests = sheet.filter((line) => 'must' in line)
const everyPart = [...new Set(tests.flatMap(({ parts }) => parts))].filter((part) => part !== '*')

const MUST_HOLD = 'both.text-contrast-minimum'
const MAY_CHOOSE = 'm3.card-padding'
const OUTCOMES = ['guaranteed', 'expressed', 'cannot'] as const
const answer = (id: string, outcome: Outcome, proof = 'ran it'): SkinAnswer => ({ id, outcome, proof })
const judge = (answers: SkinAnswer[], covers = everyPart) => judgeSkins(sheet, { sheet: '', covers, answers })
const pointsOf = (one: SkinAnswer) => judge([one]).find(({ test }) => test.id === one.id)?.points
const total = (answers: SkinAnswer[], covers = everyPart) => sumSkins(judge(answers, covers))[0]
const roundOf = (...lines: object[]) => parseSkinRound(lines.map((line) => JSON.stringify(line)).join('\n'))

describe('the skin sheet', () => {
  it('names each guideline of the record one time', () => {
    expect(sheet.map(({ id }) => id).sort()).toEqual(guidelines.map(({ id }) => id).sort())
  })

  it('has the guide of each test as the record has it', () => {
    const tierOf = new Map(guidelines.map(({ id, tier }) => [id, tier]))
    expect(tests.filter(({ id, tier }) => tierOf.get(id) !== tier)).toEqual([])
  })

  it('sends a repeated guideline to one that has a test', () => {
    const tested = new Set(tests.map(({ id }) => id))
    expect(sheet.filter((line) => 'out' in line && line.out === 'same' && !tested.has(line.as ?? ''))).toEqual([])
  })

  it('has a part, something to see, and something to do in each test', () => {
    expect(tests.filter((line) => line.parts.length === 0 || !line.must.endsWith('.') || !line.try.endsWith('.'))).toEqual([])
  })

  it('needs the parts that most tests name before a score is more than a trial', () => {
    const uses = (part: string) => tests.filter(({ parts }) => parts.includes(part)).length
    const others = everyPart.filter((part) => !CORE_PARTS.includes(part))
    expect(Math.min(...CORE_PARTS.map(uses))).toBeGreaterThanOrEqual(Math.max(...others.map(uses)))
  })
})

describe('the skin score', () => {
  it('counts a rule for every skin in full only when no skin can break it', () => {
    expect(OUTCOMES.map((outcome) => pointsOf(answer(MUST_HOLD, outcome)))).toEqual([1, 0.5, 0])
  })

  it('counts a choice only when a skin can make it', () => {
    expect(OUTCOMES.map((outcome) => pointsOf(answer(MAY_CHOOSE, outcome)))).toEqual([0, 1, 0])
  })

  it('counts a guideline with no answer as cannot, and says so', () => {
    expect(total([])).toMatchObject({ rules: tests.length, cannot: tests.length, noAnswer: tests.length, noPart: 0, percent: 0 })
  })

  it('counts a guideline that names no covered part as cannot, and says so', () => {
    expect(total([], [])).toMatchObject({ cannot: tests.length, noAnswer: 0, noPart: tests.length })
  })

  it('does not take the ground of a widget for all parts', () => {
    const forAll = tests.filter(({ parts }) => parts.includes('*') && !parts.includes('page')).map(({ id }) => id)
    const covered = judge([], ['page']).filter(({ parts }) => parts.length > 0)
    expect(covered.filter(({ test }) => forAll.includes(test.id))).toEqual([])
  })

  it('gives the full score only to rules that hold and choices that stay open', () => {
    expect(total(tests.map(({ id, holds }) => answer(id, holds === 'every' ? 'guaranteed' : 'expressed')))).toMatchObject({ cannot: 0, percent: 100 })
  })

  it('gives at most half to a framework with one fixed look', () => {
    expect(total(tests.map(({ id }) => answer(id, 'guaranteed')))?.percent).toBeLessThan(50)
  })
})

describe('a round of answers', () => {
  const head = { sheet: 'abc', covers: ['card'] }

  it('refuses an answer that the sheet cannot judge', () => {
    expect(() => judge([answer('both.few-dialog-actions', 'cannot')])).toThrow('no test')
    expect(() => judge([answer(MUST_HOLD, 'cannot'), answer(MUST_HOLD, 'guaranteed')])).toThrow('More than one')
    expect(() => judge(roundOf(head, { id: MUST_HOLD, outcome: 'toString', proof: 'x' }).answers)).toThrow('three')
    expect(() => judge([answer(MAY_CHOOSE, 'expressed')], ['button'])).toThrow('covers no part')
  })

  it('refuses an answer with no proof', () => {
    expect(() => judge([answer(MUST_HOLD, 'guaranteed', ' ')])).toThrow('proof')
    expect(() => judge(roundOf(head, { id: MUST_HOLD, outcome: 'guaranteed' }).answers)).toThrow('proof')
  })

  it('takes "held by the part" only beside cannot', () => {
    expect(total([{ ...answer(MUST_HOLD, 'cannot'), heldByPart: true }])?.heldByPart).toBe(1)
    expect(() => judge([{ ...answer(MUST_HOLD, 'guaranteed'), heldByPart: true }])).toThrow('held by the part')
  })

  it('refuses a round with no covered parts, a part named two times, or a line with no outcome', () => {
    expect(() => roundOf({ id: MUST_HOLD, outcome: 'cannot', proof: 'x' })).toThrow('covers')
    expect(() => roundOf({ sheet: 'abc', covers: ['card', 'card'] })).toThrow('two times')
    expect(() => roundOf(head, { id: MUST_HOLD, proof: 'x' })).toThrow('no outcome')
  })
})
