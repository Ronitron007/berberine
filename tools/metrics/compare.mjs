import { DAY_MS, numbersOf } from './numbers.mjs'

const LONGEST_MS = 28 * DAY_MS
const FEWEST_VALUES = 5
const BETTER = {
  'fast.existing': 'less',
  'fast.new': 'less',
  'right.asks': 'less',
  'right.hour': 'less',
  'right.own_changes': 'less',
  'right.closed_soon': 'less',
  'sticks.made': 'more',
  'sticks.weeks': 'more',
  'sticks.again': 'more',
}

export function splitTime(split, facts) {
  if (/^\d+\.\d+\.\d+/u.test(split)) {
    const first = facts.find(({ version }) => version === split)
    if (first === undefined) throw new Error(`no event of version ${split} is recorded on this computer`)
    return first.at
  }
  const at = Date.parse(split)
  if (Number.isNaN(at)) throw new Error(`${split} is no version and no time`)
  return at
}

function directionOf(name, before, after) {
  const better = BETTER[name]
  if (better === undefined) return undefined
  if (before.count < FEWEST_VALUES || after.count < FEWEST_VALUES) return 'too few'
  if (before.value === after.value) return 'same'
  return (after.value > before.value) === (better === 'more') ? 'better' : 'worse'
}

export function compare(prepared, facts, { at, from }) {
  const length = Math.min(LONGEST_MS, at - from, prepared.now - at)
  if (length <= 0) throw new Error('there is no recorded time on one side of the split')
  const before = numbersOf(prepared, at - length, at)
  const after = numbersOf(prepared, at, at + length)
  const versions = [...new Map(facts.filter(({ version }) => version !== undefined).toReversed().map((fact) => [fact.version, fact.at]))]
    .filter(([, start]) => start >= at - length && start < at + length).reverse()
  return {
    at,
    days: length / DAY_MS,
    versions: versions.map(([version, start]) => ({ version, at: start })),
    numbers: Object.keys(before).map((name) => ({ name, before: before[name], after: after[name], direction: directionOf(name, before[name], after[name]) })),
  }
}
