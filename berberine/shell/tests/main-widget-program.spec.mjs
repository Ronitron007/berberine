import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createParser } from '@openuidev/react-lang'
import { describe, expect, it } from 'vitest'
import { mainLibrary } from '../src/main-widget/library.tsx'

const SOURCE = readFileSync(join(import.meta.dirname, '..', '..', 'widget-main', 'src', 'index.ts'), 'utf8')
const PROGRAM = /^export const PROGRAM = `([^`]*)`$/mu.exec(SOURCE)?.[1] ?? ''

const parsed = createParser(mainLibrary.toJSONSchema()).parse(PROGRAM)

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

  it('gives the section Appearance the part dock of the query settings', () => {
    const tab = parsed.root.props.tabs.find((one) => one.props.title === 'Settings')
    const part = tab.props.children.find((one) => one.typeName === 'Appearance').props
    expect(part.dock).toMatchObject({ k: 'Member', field: 'dock', obj: { k: 'RuntimeRef', n: 's', refType: 'query' } })
    expect(PROGRAM).toContain('dock: null')
  })
})
