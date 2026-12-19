/**
 * The check of a slot drawing (composable slot, unit `slot.host`): `src/composable/validate.ts`, `patch.ts`, `catalog.ts`,
 * and `start` of `ctx.slot`. Each case runs the real parser of lang-core on the real slot catalog of the shell, which
 * `beforeAll` makes with `berberine/shell/scripts/slot-catalog.ts`, the script of the shell build. The 7 drawings are the
 * stored drawings of Studio, Darkroom, and Lab (the read-only export of the spike U0), checked against the port ids of each
 * widget (`~/berberine-widgets/<slug>/src/ports.ts`).
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createSlot, LANG_CORE, loadCatalog, mergeChange, renameToggle, SlotRefusal, validate } from '../src/composable/index.ts'
import type { ActionKinds, Port, ReadyCatalog, SlotCatalog } from '../src/composable/index.ts'

const SHELL = join(import.meta.dirname, '..', '..', 'shell')
const require = createRequire(import.meta.url)

/** Write the slot catalog of the shell sources to `dir`, as the shell build does. */
function makeCatalog(dir: string): string {
  const out = join(dir, 'slot-catalog.json')
  execFileSync(process.execPath, [require.resolve('tsx/cli'), 'scripts/slot-catalog.ts', '--out', out], { cwd: SHELL, stdio: 'pipe', env: { ...process.env, OPENUI_TELEMETRY_DISABLED: '1' } })
  return out
}

function ready(catalog: SlotCatalog): ReadyCatalog {
  if (!catalog.ok) throw new Error(catalog.reason)
  return catalog
}

/** The actions of a widget with the slot actions, one custom mutation, and one custom query. */
const ACTIONS: ActionKinds = new Map(([
  ['get', 'query'], ['guide', 'query'], ['look', 'query'],
  ['set', 'mutation'], ['reset', 'mutation'], ['measured', 'mutation'], ['draw', 'mutation'], ['edit', 'mutation'],
  ['open', 'mutation'], ['drop', 'mutation'], ['seen', 'mutation'],
  ['customMutation', 'mutation'], ['customQuery', 'query'],
] as const).map(([name, kind]) => [name, { kind }]))

const PORTS: Port[] = [
  { id: 'cutoff', kind: 'number', label: 'Cutoff', min: 0, max: 1, start: 0.5 },
  { id: 'drive', kind: 'number', label: 'Drive', min: 0, max: 10, start: 2 },
  { id: 'arrows', kind: 'switch', label: 'Arrows', start: false },
  { id: 'mode', kind: 'choice', label: 'Mode', options: ['soft', 'hard'], start: 'soft' },
  { id: 'steps', kind: 'steps', label: 'Steps', length: 4, min: 0, max: 1, start: [1, 0, 0, 0] },
]
const IDS = PORTS.map((port) => port.id)

/** The port ids of the three slot widgets, from their `src/ports.ts`. */
const WIDGET_PORTS: Record<string, string[]> = {
  studio: ['playing', 'tempo', 'swing', 'volume', 'key', 'mood', 'kickSteps', 'snareSteps', 'hatSteps', 'bassNotes', 'chordSteps', 'chords', 'leadNotes',
    'kickOn', 'snareOn', 'hatOn', 'bassOn', 'chordOn', 'leadOn', 'kickLevel', 'snareLevel', 'hatLevel', 'bassLevel', 'chordLevel', 'leadLevel',
    'kickPunch', 'hatLength', 'bassSound', 'bassCutoff', 'bassBite', 'bassDrive', 'bassLength', 'chordCutoff', 'chordWide', 'chordLength',
    'leadSound', 'leadCutoff', 'leadLength', 'space', 'echo', 'pump', 'crunch', 'filter'],
  darkroom: ['exposure', 'contrast', 'shadows', 'highlights', 'warmth', 'tint', 'saturation', 'orangeWarmth', 'blueDepth', 'greenShift', 'shadowHue',
    'shadowTint', 'lightHue', 'lightTint', 'fade', 'grain', 'grainSize', 'glow', 'halation', 'soft', 'vignette', 'leak', 'split', 'dust'],
  lab: ['speed', 'angle', 'distance', 'gravity', 'law', 'twin', 'dust', 'time', 'arrows', 'areas', 'path'],
}

/** The 7 stored drawings of the slot widgets, as the export of U0 has them. Lab's second drawing still says `Toggle(`. */
const STORED = [
  { widget: "studio", name: "Build and drop", text: "root = Card([Row([Macro(\"Tension\", [{port: \"filter\", from: 0, to: 0.72}, {port: \"space\", from: 0.35, to: 0.95}, {port: \"echo\", from: 0.3, to: 0.85}, {port: \"kickLevel\", from: 0.9, to: 0.25}], \"Turn it up slowly over four bars\"), Look(\"DROP\", {filter: 0, space: 0.2, echo: 0.2, kickLevel: 1, kickPunch: 0.95, pump: 0.7, bassDrive: 0.45, bassCutoff: 1100}, \"Everything comes back, harder\"), Look(\"Back to normal\", {filter: 0, space: 0.35, echo: 0.3, kickLevel: 0.9, kickPunch: 0.5, pump: 0.35, bassDrive: 0.1, bassCutoff: 520})])])" },
  { widget: "studio", name: "Dirty bass", text: "root = Card([Row([Macro(\"Dirt\", [{port: \"bassDrive\", from: 0, to: 0.85}, {port: \"bassCutoff\", from: 380, to: 2600}, {port: \"bassBite\", from: 2, to: 11}], \"Clean to filthy\"), Knob(\"bassLength\", \"Tail\"), Compare(\"Hold for clean\")]), Choice(\"bassSound\")])" },
  { widget: "studio", name: "Melody ideas", text: "root = Card([Row([Look(\"Calm\", {leadNotes: [7, -1, -1, -1, 6, -1, 4, -1, 2, -1, -1, -1, 4, -1, -1, -1], leadSound: \"bell\", leadLength: 0.9}, \"Few notes, long tail\"), Look(\"Climbing\", {leadNotes: [0, -1, 2, -1, 4, -1, 6, -1, 7, -1, 9, -1, 11, -1, 9, 7], leadSound: \"soft\", leadLength: 0.35}, \"Goes up all the time\"), Look(\"Question\", {leadNotes: [-1, -1, 9, 8, 7, -1, 4, -1, -1, -1, 8, 7, 6, -1, 2, -1], leadSound: \"square\", leadLength: 0.2}, \"Asks, then answers\")]), Row([Knob(\"leadCutoff\", \"Bright\"), Knob(\"echo\"), Knob(\"leadLength\", \"Length\")])])" },
  { widget: "darkroom", name: "Cold morning", text: "root = Card([Row([Macro(\"Cold\", [{port: \"warmth\", from: 0, to: -0.75}, {port: \"saturation\", from: 0, to: -0.4}, {port: \"fade\", from: 0, to: 0.45}, {port: \"highlights\", from: 0, to: 0.4}, {port: \"soft\", from: 0, to: 0.35}], \"Dusk to frost\"), Pad(\"exposure\", \"contrast\", [\"dark\", \"light\", \"flat\", \"hard\"]), Compare(\"Hold for the photo\")])])" },
  { widget: "darkroom", name: "Old film", text: "root = Card([Row([Macro(\"Age\", [{port: \"fade\", from: 0, to: 0.85}, {port: \"grain\", from: 0, to: 0.7}, {port: \"halation\", from: 0, to: 0.8}, {port: \"dust\", from: 0, to: 0.8}], \"New print to lost in a drawer\"), Compare(\"Hold for the photo\")]), Row([Look(\"Summer 1974\", {warmth: 0.5, fade: 0.4, saturation: 0.15, grain: 0.35, halation: 0.6, leak: 0.55}, \"Golden and leaking\"), Look(\"Night bus\", {warmth: -0.35, tint: -0.45, contrast: 0.3, shadowHue: 175, shadowTint: 0.7, grain: 0.5, vignette: 0.5}, \"Green and lonely\"), Look(\"Newspaper\", {saturation: -1, contrast: 0.6, grain: 0.85, grainSize: 2.6, fade: 0.3}, \"Hard black and white\")])])" },
  { widget: "lab", name: "What if there were two suns?", text: "root = Card([TextContent(\"Pull the suns apart. Near them, the planet goes wild. Can you find a safe place?\"), Row([Fader(\"twin\", \"Between the suns\"), Fader(\"distance\", \"Planet distance\")]), Row([Goal(\"Make it crash\", \"outcome\", \"crash\"), Goal(\"Throw it out\", \"outcome\", \"escape\")])])" },
  { widget: "lab", name: "Why does the moon not fall?", text: "root = Card([TextContent(\"It does fall, all the time. But it also moves sideways so fast that it keeps missing.\"), Fader(\"speed\", \"Sideways speed\"), Row([Goal(\"Make it crash\", \"outcome\", \"crash\"), Goal(\"Make it escape\", \"outcome\", \"escape\"), Goal(\"Bring back the circle\", \"shape\", \"circle\"), Toggle(\"arrows\", \"Show the pull\")])])" },
]

let dir: string
let file: string
let catalog: ReadyCatalog
const check = (text: string, ports: readonly string[] = IDS) => validate(catalog, text, { ports, actions: ACTIONS })

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'berberine-slot-validate-'))
  file = makeCatalog(dir)
  catalog = ready(loadCatalog(() => file))
})

afterAll(() => { rmSync(dir, { recursive: true, force: true }) })

describe('S4: a drawing passes only with an explicit root, complete text, known names, known ports, and actions of the right kind', () => {
  it('takes a drawing of each slot part, OnOff too, and Query("get") and Query("customQuery")', () => {
    const text = [
      'root = Card([Row([Knob("cutoff", "Cut"), Fader("drive"), Pad("cutoff", "drive", ["a", "b", "c", "d"]), OnOff("arrows", "Arrows")]), Row([Choice("mode"), Roll("steps"), Macro("Both", [{port: "cutoff", from: 0, to: 1}, {port: "drive", from: 2, to: 8}]), Look("Hard", {mode: "hard", arrows: true}), Compare(), Goal("Win", "outcome", "win")]), TextContent(state.values.mode)])',
      'state = Query("get", {}, null)',
      'extra = Query("customQuery", {})',
      'save = Mutation("customMutation", {})',
    ].join('\n')
    expect(check(text)).toEqual({ ok: true, errors: [] })
  })

  it('takes each of the 7 stored drawings after the rename of Toggle to OnOff, with the ports of its widget', () => {
    const results = STORED.map(({ widget, name, text }) => {
      const renamed = renameToggle(text)
      return { widget, name, renamed: renamed.count, result: check(renamed.text, WIDGET_PORTS[widget]) }
    })
    expect(results.filter((one) => !one.result.ok)).toEqual([])
    expect(results.map((one) => one.renamed)).toEqual([0, 0, 0, 0, 0, 0, 1])
  })

  it.each([
    ['syntax: text that is not complete', 'root = Card([TextContent("hi")', /not complete/],
    ['an unknown component', 'root = Card([ImaginaryKnob("x")])', /unknown-component/],
    ['the old name Toggle', 'root = Card([Toggle("arrows")])', /unknown-component/],
    ['an unknown port of a Knob', 'root = Card([Knob("nope")])', /there is no port "nope"/],
    ['an unknown port of a Pad', 'root = Card([Pad("cutoff", "nope")])', /there is no port "nope"/],
    ['an unknown port of an OnOff', 'root = Card([OnOff("nope")])', /there is no port "nope"/],
    ['an unknown port in a Macro move', 'root = Card([Macro("M", [{port: "nope", from: 0, to: 1}])])', /there is no port "nope"/],
    ['an unknown port key of a Look', 'root = Card([Look("L", {cutoff: 1, nope: 2})])', /there is no port "nope"/],
    ['a variable as a port', 'root = Card([Knob($p)])\n$p = "cutoff"', /not an expression or a variable/],
    ['an expression as a port', 'root = Card([Knob("cut" + "off")])', /not an expression or a variable/],
    ['a variable as a Macro port', 'root = Card([Macro("M", [{port: $p, from: 0, to: 1}])])\n$p = "cutoff"', /not an expression or a variable/],
    ['a variable as the values of a Look', 'root = Card([Look("L", $v)])\n$v = {cutoff: 1}', /not an expression or a variable/],
    ['a slot part inside an expression', 'root = Card([$on ? Knob("nope") : TextContent("off")])\n$on = true', /inside an expression/],
    ['an unknown action', 'root = Card([TextContent("hi")])\nq = Query("nope", {})', /names no action/],
    ['a Query of a mutation', 'root = Card([TextContent("hi")])\nq = Query("reset", {})', /names a mutation/],
    ['a Query of a custom mutation', 'root = Card([TextContent("hi")])\nq = Query("customMutation", {})', /names a mutation/],
    ['a Mutation of a query', 'root = Card([TextContent("hi")])\nm = Mutation("look", {})', /names a query/],
    ['an action name that is not plain text', 'root = Card([TextContent("hi")])\nq = Query($t, {})\n$t = "get"', /plain text/],
    ['a fallback root', 'box = Card([])', /no root statement/],
    ['an unresolved name', 'root = Card([missing])', /missing/],
    ['no statement at all', '???', /no root/],
  ])('refuses %s', (_name, text, error) => {
    const result = check(text)
    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toMatch(error)
  })
})

describe('S4: edit merges a fragment, and the merged program passes the whole check', () => {
  const base = 'root = Card([a])\na = Knob("cutoff")'
  it('merges a fragment that names a statement of the base, also with no root of its own', () => {
    expect(mergeChange(catalog, base, 'a = Knob("drive", "Drive")')).toBe('root = Card([a])\na = Knob("drive", "Drive")')
    expect(mergeChange(catalog, base, 'root = Card([a, b])\nb = OnOff("arrows")')).toContain('b = OnOff("arrows")')
  })
  it('refuses a change with no statement, a change that is not complete, and a change that replaces nothing', () => {
    expect(() => mergeChange(catalog, base, '???')).toThrow(SlotRefusal)
    expect(() => mergeChange(catalog, base, '???')).toThrow(/no statement/)
    expect(() => mergeChange(catalog, base, 'a = Knob("drive"')).toThrow(/not complete/)
    expect(() => mergeChange(catalog, base, 'a = Knob("cutoff")')).toThrow(/replaced nothing/)
  })
})

describe('the slot catalog: a catalog that is missing or made for another lang-core is unavailable, never a verdict on a drawing', () => {
  it('pins the lang-core of package.json, and that is the lang-core that this package loads', () => {
    const own = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
    expect(own.dependencies['@openuidev/lang-core']).toBe(LANG_CORE)
    let folder = dirname(require.resolve('@openuidev/lang-core'))
    while (!folder.endsWith(join('@openuidev', 'lang-core'))) folder = dirname(folder)
    expect((JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { version: string }).version).toBe(LANG_CORE)
  })
  it('gives slot-catalog-unavailable for a missing file', () => {
    const missing = loadCatalog(() => join(dir, 'none.json'))
    expect(missing.ok).toBe(false)
    expect(missing.ok ? '' : missing.reason).toMatch(/none\.json/)
  })
  it('gives both versions for a catalog stamped with another lang-core', () => {
    const stale = join(dir, 'stale.json')
    writeFileSync(stale, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as object, langCore: '1.0.0' }))
    const loaded = loadCatalog(() => stale)
    expect(loaded.ok).toBe(false)
    expect(loaded.ok ? '' : loaded.reason).toMatch(/1\.0\.0[\s\S]*1\.0\.1/)
  })
})

describe('start: the nested start state of a slot widget', () => {
  it('gives each port its start value, valuesRev 0, and an empty main slot at rev 1', () => {
    const slot = createSlot({ catalog, running: () => undefined })
    expect(slot.start(PORTS)).toEqual({
      values: { cutoff: 0.5, drive: 2, arrows: false, mode: 'soft', steps: [1, 0, 0, 0] },
      valuesRev: 0,
      slots: { main: { drawings: [], open: '', rev: 1, seen: { rev: 0, errors: [] } } },
    })
  })
  it('opens a valid first drawing, checked as a draw is', () => {
    const slot = createSlot({ catalog, running: () => undefined })
    const state = slot.start(PORTS, { first: { name: 'First', text: 'root = Card([Knob("cutoff"), OnOff("arrows")])' } })
    expect(state.slots.main).toEqual({
      drawings: [{ name: 'First', text: 'root = Card([Knob("cutoff"), OnOff("arrows")])', before: state.values, checkedAgainst: expect.any(String), validated: true, validationErrors: [] }],
      open: 'First', rev: 1, seen: { rev: 0, errors: [] },
    })
  })
  it('throws for an invalid first drawing, and for a first drawing when the catalog is unavailable', () => {
    const slot = createSlot({ catalog, running: () => undefined })
    expect(() => slot.start(PORTS, { first: { name: 'Bad', text: 'root = Card([Knob("nope")])' } })).toThrow(/there is no port "nope"/)
    const blind = createSlot({ catalog: loadCatalog(() => join(dir, 'none.json')), running: () => undefined })
    expect(() => blind.start(PORTS, { first: { name: 'First', text: 'root = Card([Knob("cutoff")])' } })).toThrow(/^slot-catalog-unavailable/)
    expect(blind.start(PORTS).slots.main?.rev).toBe(1)
  })
})

it.each(['', 'A'.repeat(41)])('refuses an unusable first drawing name %j', (name) => {
  const slot = createSlot({ catalog, running: () => undefined })
  expect(() => slot.start([], { first: { name, text: 'root = Card([])' } })).toThrow(/name/)
})
