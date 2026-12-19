// @vitest-environment node
/**
 * The check of the slot catalog (composable slot, unit `slot.catalog`). `scripts/slot-catalog.ts` writes
 * `dist/slot-catalog.json`, and the widgets runtime checks each drawing of a slot with it. `dist/` is not in git, so this
 * spec runs the script into a temporary folder, as CI would build it.
 * - parity: `createParser` of lang-core on the schema of the file gives what the page gives, `createStreamingParser` of
 *   react-lang on `slotLibrary`, for the fixtures of the spike (U0).
 * - ports: each prop of a slot part that names a port has an entry in `ports`, and each entry names a real prop.
 * - version: the file names the lang-core that react-lang loads.
 * Run: corepack pnpm exec vitest run --root berberine/shell tests/slot-catalog.spec.mjs
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createParser } from '@openuidev/lang-core'
import { createStreamingParser } from '@openuidev/react-lang'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { slotLibrary } from '../src/slot/library.ts'

const SHELL = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const folder = mkdtempSync(join(tmpdir(), 'berberine-slot-catalog-'))
afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

/** The slot parts. `OnOff` is the `Toggle` of the prototype (plan delta D1). */
const PARTS = ['Knob', 'Fader', 'Pad', 'OnOff', 'Choice', 'Macro', 'Look', 'Roll', 'Compare', 'Goal']

/** The props that name ports, from the plan. `Goal` names a reading, and `Compare` names nothing. */
const PORTS = {
  Knob: [{ kind: 'prop', key: 'port' }],
  Fader: [{ kind: 'prop', key: 'port' }],
  Pad: [{ kind: 'prop', key: 'x' }, { kind: 'prop', key: 'y' }],
  OnOff: [{ kind: 'prop', key: 'port' }],
  Choice: [{ kind: 'prop', key: 'port' }],
  Macro: [{ kind: 'arrayField', key: 'moves', field: 'port' }],
  Look: [{ kind: 'recordKeys', key: 'values' }],
  Roll: [{ kind: 'prop', key: 'port' }],
  Compare: [],
  Goal: [],
}

/** The fixtures of the spike: three slot parts, the parser errors, and the cases that parse with no error. */
const FIXTURES = {
  knob: 'root = Card([Knob("cutoff")])',
  nestedMacro: 'root = Card([Row([Macro("Dirt", [{port: "bassDrive", from: 0, to: 1}])])])',
  nestedLook: 'root = Card([Row([Look("A", {leadNotes: [1, 2]})])])',
  unknownComponent: 'root = Card([ImaginaryKnob("x")])',
  unknownAction: 'root = Card([TextContent("hi")])\nq = Query("nope", {})',
  queryOfMutation: 'root = Card([TextContent("Ready")])\nq = Query("reset", {})',
  queryGet: 'root = Card([TextContent("Ready")])\ns = Query("get", {}, null)',
  fallbackRoot: 'box = Card([])',
  incomplete: 'root = Card([TextContent("hi")',
  unresolved: 'root = Card([missing])',
  multiStatement: 'root = Card([a, b])\na = Knob("cutoff")\nb = Fader("bassDrive", "Drive")',
}

/** What both sides must agree on. */
const outcome = (result) => ({
  root: result.root,
  errors: result.meta.errors.map((error) => `${error.code} ${error.severity ?? 'error'}`).sort(),
  incomplete: result.meta.incomplete,
  unresolved: result.meta.unresolved,
  statementCount: result.meta.statementCount,
  tools: [...result.queryStatements, ...result.mutationStatements].map((statement) => statement.toolAST),
})

let catalog
beforeAll(() => {
  const file = join(folder, 'slot-catalog.json')
  const script = spawnSync(process.execPath, [require.resolve('tsx/cli'), join(SHELL, 'scripts', 'slot-catalog.ts'), '--out', file], { cwd: SHELL, encoding: 'utf8' })
  expect(script.status, `${script.stdout}${script.stderr}`).toBe(0)
  catalog = JSON.parse(readFileSync(file, 'utf8'))
}, 60_000)

describe('the slot catalog', () => {
  it('parses each fixture as the page does', () => {
    expect(catalog.root).toBe('Card')
    const host = createParser(catalog.schema, catalog.root)
    const page = slotLibrary.toJSONSchema()
    for (const [name, text] of Object.entries(FIXTURES)) {
      expect(outcome(host.parse(text)), name).toEqual(outcome(createStreamingParser(page, 'Card').set(text, true)))
    }
  })

  it('knows the slot parts, and refuses a part it does not know', () => {
    const host = createParser(catalog.schema, 'Card')
    for (const name of ['knob', 'nestedMacro', 'nestedLook', 'multiStatement']) {
      const { meta, root } = host.parse(FIXTURES[name])
      expect(meta.errors, name).toEqual([])
      expect(root.typeName, name).toBe('Card')
    }
    expect(host.parse(FIXTURES.knob).root.props.children.map((child) => child.typeName)).toEqual(['Knob'])
    expect(host.parse(FIXTURES.unknownComponent).meta.errors.map((error) => error.code)).toEqual(['unknown-component'])
    expect(Object.keys(catalog.schema.$defs)).toEqual(expect.arrayContaining(PARTS))
    expect(catalog.schema.$defs).not.toHaveProperty('Toggle')
  })

  it('has an entry of ports for each slot part, and each entry names a real prop', () => {
    expect(Object.keys(catalog.ports).sort()).toEqual([...PARTS].sort())
    expect(catalog.ports).toEqual(PORTS)
    for (const [part, entries] of Object.entries(catalog.ports)) {
      const props = catalog.schema.$defs[part].properties
      // A prop called port, or an array of objects with a port, names a port. The table must list it.
      for (const [key, prop] of Object.entries(props)) {
        if (key === 'port') expect(entries, part).toContainEqual({ kind: 'prop', key })
        if (prop.items?.properties?.port !== undefined) expect(entries, part).toContainEqual({ kind: 'arrayField', key, field: 'port' })
      }
      for (const entry of entries) {
        const prop = props[entry.key]
        expect(prop, `${part}.${entry.key}`).toBeDefined()
        if (entry.kind === 'prop') expect(prop.type, `${part}.${entry.key}`).toBe('string')
        if (entry.kind === 'arrayField') expect(prop.items.properties[entry.field], `${part}.${entry.key}[].${entry.field}`).toEqual({ type: 'string' })
        if (entry.kind === 'recordKeys') expect([prop.type, prop.propertyNames], `${part}.${entry.key}`).toEqual(['object', { type: 'string' }])
      }
    }
  })

  it('names the lang-core that react-lang loads', () => {
    const entry = createRequire(require.resolve('@openuidev/react-lang')).resolve('@openuidev/lang-core')
    const home = /^(.*[\\/]node_modules[\\/]@openuidev[\\/]lang-core)[\\/]/u.exec(entry)?.[1]
    expect(home, entry).toBeDefined()
    expect(catalog.langCore).toBe(JSON.parse(readFileSync(join(home, 'package.json'), 'utf8')).version)
  })

  it('gives the guide of the slot parts, made from their definitions', () => {
    for (const name of PARTS) expect(catalog.partsGuide, name).toContain(`\n- ${slotLibrary.toSpec().components[name].signature}: `)
    expect(catalog.partsGuide).toContain('- OnOff(port: string, label?: string): On and off, for a switch port.')
    expect(catalog.partsGuide).not.toMatch(/\bToggle\b/u)
  })
})
