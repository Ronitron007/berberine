/**
 * The normalizer of slot state (composable slot, unit `slot.host`, `src/composable/normalize.ts` and `rename.ts`): the
 * flat state of the prototype becomes the nested state of the contract, the rename of `Toggle` to `OnOff` reads the text
 * as OpenUI Lang does (a whole identifier before `(`, never in a string), and a second pass changes nothing. The checks
 * here are pure: the check of each drawing is a stub, so a case shows what `normalize` does with its verdict.
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import { describe, expect, it } from 'vitest'
import { normalize, renameToggle } from '../src/composable/index.ts'
import type { Check, FlatState, SlotState } from '../src/composable/index.ts'

/** The stored state of Lab before the upgrade (U0 export, `state-lab.json`): flat, with `Toggle(` in its open drawing. */
const LAB: FlatState = {
  values: { speed: 0.3830357142857143, angle: 0, distance: 1.5433409436834093, gravity: 1, law: 'real', twin: 0.41762628424657533, dust: 0, time: 1, arrows: false, areas: false, path: true },
  drawings: [
    {
      name: 'What if there were two suns?',
      text: 'root = Card([TextContent("Pull the suns apart. Near them, the planet goes wild. Can you find a safe place?"), Row([Fader("twin", "Between the suns"), Fader("distance", "Planet distance")]), Row([Goal("Make it crash", "outcome", "crash"), Goal("Throw it out", "outcome", "escape")])])',
      before: { speed: 1, angle: 0, distance: 1, gravity: 1, law: 'real', twin: 0, dust: 0, time: 1, arrows: false, areas: false, path: true },
    },
    {
      name: 'Why does the moon not fall?',
      text: 'root = Card([TextContent("It does fall, all the time. But it also moves sideways so fast that it keeps missing."), Fader("speed", "Sideways speed"), Row([Goal("Make it crash", "outcome", "crash"), Goal("Make it escape", "outcome", "escape"), Goal("Bring back the circle", "shape", "circle"), Toggle("arrows", "Show the pull")])])',
      before: { speed: 1, angle: 0, distance: 1, gravity: 1, law: 'real', twin: 0, dust: 0, time: 1, arrows: false, areas: false, path: true },
    },
  ],
  open: 'Why does the moon not fall?',
  slotRev: 13,
  seen: { rev: 13, errors: [] },
  readings: { outcome: 'crash', shape: 'none', year: '-' },
}

/** A stub check: a text passes when it has no `Toggle(` and no `nope`. */
const stub = (text: string): Check => {
  const errors = [...(text.includes('Toggle(') ? ['unknown-component: Toggle'] : []), ...(text.includes('nope') ? ['there is no port "nope"'] : [])]
  return { ok: errors.length === 0, errors }
}

describe('S10: the rename of Toggle to OnOff', () => {
  it.each([
    ['a call', 'Toggle("a")', 'OnOff("a")'],
    ['a call with a space before the bracket', 'Toggle ("a")', 'OnOff ("a")'],
    ['each call of a text', 'root = Card([Toggle("a"), Row([Toggle("b", "B")])])', 'root = Card([OnOff("a"), Row([OnOff("b", "B")])])'],
    ['a call after a newline', 'a = Knob("x")\nb = Toggle("y")', 'a = Knob("x")\nb = OnOff("y")'],
  ])('rewrites %s', (_name, text, renamed) => {
    expect(renameToggle(text).text).toBe(renamed)
  })

  it.each([
    ['another name that ends with Toggle', 'MyToggle("a")'],
    ['another name that starts with Toggle', 'Toggles("a")'],
    ['a variable', '$Toggle("a")'],
    ['the word in a string', 'Text("Toggle(x)")'],
    ['the word in a single-quoted string', "Text('Toggle(x)')"],
    ['the word after an escaped quote in a string', 'Text("a \\" Toggle(b)")'],
    ['the word with no call', 'label = "x"\nToggle = 1'],
  ])('keeps %s', (_name, text) => {
    expect(renameToggle(text)).toEqual({ text, count: 0 })
  })
})

describe('S10: normalize gives the nested state, and a second pass changes nothing', () => {
  it('moves flat state into slots.main with valuesRev 0, keeps values, readings, open, seen, and each before', () => {
    const nested = normalize(LAB, stub)
    expect(nested.values).toEqual(LAB.values)
    expect(nested.valuesRev).toBe(0)
    expect(nested.readings).toEqual(LAB.readings)
    expect(Object.keys(nested.slots)).toEqual(['main'])
    const main = nested.slots.main
    expect(main?.open).toBe(LAB.open)
    expect(main?.rev).toBe(13)
    expect(main?.seen).toEqual({ rev: 13, errors: [] })
    expect(main?.drawings.map((drawing) => drawing.name)).toEqual(LAB.drawings.map((drawing) => drawing.name))
    expect(main?.drawings.map((drawing) => drawing.before)).toEqual(LAB.drawings.map((drawing) => drawing.before))
  })

  it('renames Toggle and marks each drawing with the verdict of the check', () => {
    const main = normalize(LAB, stub).slots.main
    expect(main?.drawings[0]).toMatchObject({ text: LAB.drawings[0]?.text, validated: true, validationErrors: [] })
    expect(main?.drawings[1]?.text).toBe(LAB.drawings[1]?.text.replace('Toggle("arrows"', 'OnOff("arrows"'))
    expect(main?.drawings[1]).toMatchObject({ validated: true, validationErrors: [] })
  })

  it('keeps the original text and the before snapshot of a drawing that fails, with its errors', () => {
    const broken: FlatState = { ...LAB, drawings: [{ name: 'Bad', text: 'root = Card([Toggle("nope")])', before: { speed: 2 } }] }
    expect(normalize(broken, stub).slots.main?.drawings).toEqual([
      { name: 'Bad', text: 'root = Card([Toggle("nope")])', before: { speed: 2 }, validated: false, validationErrors: ['there is no port "nope"'] },
    ])
  })

  it('gives no readings key for flat state with no readings', () => {
    const { readings: _readings, ...plain } = LAB
    expect('readings' in normalize(plain, stub)).toBe(false)
  })

  it('returns nested input by reference, and normalize(normalize(x)) equals normalize(x)', () => {
    const once = normalize(LAB, stub)
    let calls = 0
    const counting = (text: string): Check => { calls += 1; return stub(text) }
    const twice = normalize(once, counting)
    expect(twice).toBe(once)
    expect(calls).toBe(0)
    expect(normalize(structuredClone(once) as SlotState, stub)).toEqual(once)
  })
})
