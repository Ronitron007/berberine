import type { Level, Tier } from './record.ts'

export type Outcome = 'guaranteed' | 'expressed' | 'cannot'
export type SkinTest = {
  id: string
  tier: Tier
  level: Exclude<Level, 'not-for-us'> | 'other-look'
  group: 'style' | 'pieces' | 'behaviour'
  holds: 'every' | 'choice'
  parts: string[]
  must: string
  try: string
}
export type LeftOut = { id: string; out: 'refused' | 'page' | 'words' | 'same' | 'system' | 'drawing' | 'eye'; as?: string }
export type SkinAnswer = { id: string; outcome: Outcome; proof: string; heldByPart?: boolean }
export type SkinRound = { sheet: string; covers: string[]; answers: SkinAnswer[] }
export type Judged = { test: SkinTest; parts: string[]; outcome: Outcome; points: number; heldByPart: boolean; answered: boolean }
export type SkinSum = Record<Outcome | 'rules' | 'heldByPart' | 'noPart' | 'noAnswer' | 'percent', number> & { name: string }

export const CORE_PARTS = ['button', 'list', 'card', 'toolbar', 'popover', 'dialog', 'input', 'page', 'text', 'select']

const POINTS = { every: { guaranteed: 1, expressed: 0.5, cannot: 0 }, choice: { guaranteed: 0, expressed: 1, cannot: 0 } }

const SUMS: readonly [string, (test: SkinTest) => boolean][] = [
  ['All', () => true],
  ['In both guides', ({ tier }) => tier === 'both'],
  ['Level first', ({ level }) => level === 'first'],
  ['Looks: style and pieces', ({ group }) => group !== 'behaviour'],
  ['Behaviour', ({ group }) => group === 'behaviour'],
  ['Every skin must obey', ({ holds }) => holds === 'every'],
  ['A skin may choose', ({ holds }) => holds === 'choice'],
]

const linesOf = <Line>(text: string): Line[] =>
  text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line): Line => JSON.parse(line))

export const parseSkinSheet = (text: string) => linesOf<SkinTest | LeftOut>(text)

export function parseSkinRound(text: string): SkinRound {
  const [head, ...answers] = linesOf<{ sheet: string; covers: string[] } | SkinAnswer>(text)
  if (head === undefined || !('covers' in head)) throw new Error('The first line of a round needs "sheet" and "covers"')
  if (new Set(head.covers).size !== head.covers.length) throw new Error('The first line of a round names a part two times')
  refuse('A line of the round has no outcome', answers.filter((line) => !('outcome' in line)).map((line) => JSON.stringify(line)))
  return { ...head, answers: answers.filter((line) => 'outcome' in line) }
}

function refuse(problem: string, found: readonly string[]) {
  if (found.length > 0) throw new Error(`${problem}: ${found.join(', ')}`)
}

const partsOf = ({ parts }: SkinTest, covers: readonly string[]) => covers.filter((part) => parts.includes(part) || (parts.includes('*') && part !== 'page'))

function answersById(tests: readonly SkinTest[], { covers, answers }: SkinRound) {
  const covered = new Map(tests.map((test) => [test.id, partsOf(test, covers).length > 0]))
  const wrong = (is: (answer: SkinAnswer) => boolean) => answers.filter(is).map(({ id }) => id)
  refuse('The sheet has no test for', wrong(({ id }) => !covered.has(id)))
  refuse('The outcome is not one of the three for', wrong(({ outcome }) => !Object.hasOwn(POINTS.every, outcome)))
  refuse('The proof is missing for', wrong(({ proof }) => typeof proof !== 'string' || proof.trim() === ''))
  refuse('Only "cannot" can be held by the part, not', wrong(({ outcome, heldByPart }) => heldByPart === true && outcome !== 'cannot'))
  refuse('The framework covers no part of', wrong(({ id }) => covered.get(id) === false))
  const byId = new Map(answers.map((answer) => [answer.id, answer]))
  refuse('More than one answer for', wrong((answer) => byId.get(answer.id) !== answer))
  return byId
}

export function judgeSkins(sheet: readonly (SkinTest | LeftOut)[], round: SkinRound): Judged[] {
  const tests = sheet.filter((line) => 'must' in line)
  const answerOf = answersById(tests, round)
  return tests.map((test) => {
    const answer = answerOf.get(test.id)
    const outcome = answer?.outcome ?? 'cannot'
    return { test, parts: partsOf(test, round.covers), outcome, points: POINTS[test.holds][outcome], heldByPart: answer?.heldByPart === true, answered: answer !== undefined }
  })
}

export function sumSkins(judged: readonly Judged[]): SkinSum[] {
  return SUMS.map(([name, belongs]) => {
    const some = judged.filter(({ test }) => belongs(test))
    const count = (is: (one: Judged) => boolean) => some.filter(is).length
    const points = some.reduce((sum, one) => sum + one.points, 0)
    return {
      name,
      rules: some.length,
      guaranteed: count(({ outcome }) => outcome === 'guaranteed'),
      expressed: count(({ outcome }) => outcome === 'expressed'),
      cannot: count(({ outcome }) => outcome === 'cannot'),
      heldByPart: count(({ heldByPart }) => heldByPart),
      noPart: count(({ parts }) => parts.length === 0),
      noAnswer: count(({ parts, answered }) => parts.length > 0 && !answered),
      percent: Math.round((1000 * points) / Math.max(1, some.length)) / 10,
    }
  })
}
