/**
 * The program of the main widget against its catalog (spec kit_matching, unit 5, finding 22). `PROGRAM` of
 * `berberine/widget-main/src/index.ts` is a text that no type checker reads, so a name that the catalog `berberine-main@1`
 * does not have, or an argument of the wrong kind, draws nothing and gives no build error. The check parses the real
 * program with the real library: it must give no parse error, no prop error, and no name that the catalog lacks, and
 * `KitMatching` must stand inside the Settings tab, directly after `ModeSwitches`.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createParser } from '@openuidev/react-lang'
import { describe, expect, it } from 'vitest'
import { mainLibrary } from '../src/main-widget/library.tsx'

/**
 * The text of `PROGRAM`, read from the source: the shell package does not depend on the host half, so it can not import
 * the module. The text has no `${}`, so the template literal is the program.
 */
const SOURCE = readFileSync(join(import.meta.dirname, '..', '..', 'widget-main', 'src', 'index.ts'), 'utf8')
const PROGRAM = /^export const PROGRAM = `([^`]*)`$/mu.exec(SOURCE)?.[1] ?? ''

const parsed = createParser(mainLibrary.toJSONSchema()).parse(PROGRAM)

/** The names of the elements that stand directly inside the tab with this title. */
function childNames(root, title) {
  const tab = root.props.tabs.find((one) => one.props.title === title)
  return tab.props.children.map((one) => one.typeName)
}

describe('the program of main', () => {
  it('reads the program from the source', () => {
    expect(PROGRAM).toContain('root = Panel(')
    expect(PROGRAM).not.toContain('${')
  })

  it('parses against berberine-main@1 with no error', () => {
    expect(parsed.root).not.toBeNull()
    expect(parsed.meta.errors).toEqual([])
    expect(parsed.meta.unresolved).toEqual([])
    expect(parsed.meta.orphaned ?? []).toEqual([])
  })

  it('has the tabs Widgets, Activity, Connect, and Settings, and Activity runs no query of the program', () => {
    expect(parsed.root.props.tabs.map((tab) => tab.props.title)).toEqual(['Widgets', 'Activity', 'Connect', 'Settings'])
    expect(childNames(parsed.root, 'Activity')).toEqual(['CallActivity'])
    expect(PROGRAM).not.toMatch(/Query\("calls?"/u)
  })

  it('puts KitMatching in the Settings tab, directly after ModeSwitches', () => {
    const names = childNames(parsed.root, 'Settings')
    expect(names.indexOf('KitMatching')).toBeGreaterThan(-1)
    expect(names.indexOf('KitMatching')).toBe(names.indexOf('ModeSwitches') + 1)
  })

  it('binds KitMatching to the part kitMatching of the query settings, and runs the query again after a switch', () => {
    const tab = parsed.root.props.tabs.find((one) => one.props.title === 'Settings')
    const part = tab.props.children.find((one) => one.typeName === 'KitMatching').props
    expect(part.kitMatching).toMatchObject({ k: 'Member', field: 'kitMatching', obj: { k: 'RuntimeRef', n: 's', refType: 'query' } })
    expect(part.refresh.args[0].els[0]).toMatchObject({ k: 'Comp', name: 'Run', args: [{ k: 'RuntimeRef', n: 's', refType: 'query' }] })
  })

  it('gives the query settings a default for kitMatching, so the section loads', () => {
    expect(PROGRAM).toContain('kitMatching: null')
  })
})
