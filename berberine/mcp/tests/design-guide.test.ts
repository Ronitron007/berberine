import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { DESIGN_GUIDE } from '../src/design-guide.ts'
import { ALLOWED_TEXT } from '../src/page-gate.ts'

const SLOT_INDEX = fileURLToPath(new URL('../../shell/src/slot/index.tsx', import.meta.url))
const WIDGET_TYPES = fileURLToPath(new URL('../widget/widget.d.ts', import.meta.url))
const SLOT_HEADING = '\n## A Slot'

function parse(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
}

function guideImports(guide: string): { from: string, names: string[] }[] {
  const code = guide.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('import ')).join('\n')
  return parse('guide.ts', code).statements.filter(ts.isImportDeclaration).map((statement) => {
    const bindings = statement.importClause?.namedBindings
    return {
      from: ts.isStringLiteral(statement.moduleSpecifier) ? statement.moduleSpecifier.text : '',
      names: bindings !== undefined && ts.isNamedImports(bindings) ? bindings.elements.map((element) => element.name.text) : [],
    }
  })
}

function slotExports(): string[] {
  const statements = parse(SLOT_INDEX, readFileSync(SLOT_INDEX, 'utf8')).statements.filter(ts.isExportDeclaration)
  return statements.flatMap((statement) => (statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause) ? statement.exportClause.elements.map((element) => element.name.text) : []))
}

function slotMembers(): string[] {
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isInterfaceDeclaration(node) && node.name.text === 'Slot') {
      for (const member of node.members) if (member.name !== undefined && ts.isIdentifier(member.name)) found.push(member.name.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(parse(WIDGET_TYPES, readFileSync(WIDGET_TYPES, 'utf8')))
  return found
}

function ctxSlotNames(guide: string): string[] {
  return guide.split('ctx.slot.').slice(1).map((rest) => {
    let end = 0
    while (end < rest.length && ts.isIdentifierPart(rest.charCodeAt(end), ts.ScriptTarget.Latest)) end++
    return rest.slice(0, end)
  })
}

function allowed(from: string): boolean {
  return ALLOWED_TEXT.split(', ').some((entry) => (entry.endsWith('*') ? from.startsWith(entry.slice(0, -1)) : entry === from))
}

describe('design guide', () => {
  it('has the rules for a widget and for the Slot, with the built names, and no text about the kit matching', () => {
    expect(DESIGN_GUIDE).toContain('# Designing a widget')
    expect(DESIGN_GUIDE).toContain('## A Slot: a program you draw at run time')
    for (const name of ["from '@berberine/shell/slot'", 'ctx.slot.start(PORTS)', 'ctx.slot.actions(PORTS, ABOUT)', 'const ports = useSlotPorts(s)', '<SlotFrame data={s} id="main"', 'Use KnobView for fixed knobs']) expect(DESIGN_GUIDE).toContain(name)
    expect(DESIGN_GUIDE.length).toBeLessThanOrEqual(9000)
    expect(DESIGN_GUIDE).not.toMatch(/\b(parts|brief)\b|widget kit/i)
  })
})

describe('design guide: the concept', () => {
  const concept = DESIGN_GUIDE.indexOf('\n## First, the concept')
  const layout = DESIGN_GUIDE.indexOf('\n## Layout')

  it('comes before the layout, and says first which widgets do not need it', () => {
    expect(concept).toBeGreaterThan(0)
    expect(layout).toBeGreaterThan(concept)
    const section = DESIGN_GUIDE.slice(concept, layout)
    expect(section.indexOf('A plain tool')).toBeLessThan(section.indexOf('\n1. '))
    expect(section).toMatch(/form.*review queue.*table.*needs no scene/)
  })

  it('names no person and no widget of the operator', () => {
    expect(DESIGN_GUIDE).not.toMatch(/Rohan|Morning|\bSit\b|\blamps?\b|\bhis\b/)
  })
})

describe('design guide: the answers of the user', () => {
  const start = DESIGN_GUIDE.indexOf('\n## Input from the user')
  const section = DESIGN_GUIDE.slice(start, DESIGN_GUIDE.indexOf('\n## ', start + 1))

  it('says what an answer changes, takes an answer in the user\'s own words, and takes an answered question away', () => {
    expect(start).toBeGreaterThan(0)
    expect(section).toMatch(/say what it changes and when/)
    expect(section).toMatch(/also offer a text field/)
    expect(section).toMatch(/An answered question leaves/)
  })
})

describe('design guide: the Slot', () => {
  const slot = DESIGN_GUIDE.slice(DESIGN_GUIDE.indexOf(SLOT_HEADING))

  it('imports only modules that the page gate allows', () => {
    const imports = guideImports(DESIGN_GUIDE)
    expect(imports.map((one) => one.from)).toContain('@berberine/shell/slot')
    for (const one of imports) expect(allowed(one.from), one.from).toBe(true)
  })

  it('imports from @berberine/shell/slot only names that it exports', () => {
    const exported = slotExports()
    const named = guideImports(DESIGN_GUIDE).filter((one) => one.from === '@berberine/shell/slot').flatMap((one) => one.names)
    expect(named.length).toBeGreaterThan(0)
    for (const name of named) expect(exported, name).toContain(name)
  })

  it('names only members of ctx.slot', () => {
    const members = slotMembers()
    expect(members).toEqual(expect.arrayContaining(['start', 'actions', 'check']))
    const api = readFileSync(new URL('../src/create-guide.ts', import.meta.url), 'utf8')
    const named = [...ctxSlotNames(DESIGN_GUIDE), ...ctxSlotNames(api)]
    expect(named.length).toBeGreaterThan(0)
    for (const name of named) expect(members, name).toContain(name)
  })

  it('separates reset failures from an unexpected success payload', () => {
    expect(slot).toContain('if (!r.ok) show(r.message)')
    expect(slot).toContain('else if (isCommitted(r.result)) ports.sync(r.result)')
    expect(slot).toContain('else show("Unexpected reset result")')
  })

  it('explains seen and gives separate recovery steps for edit failures', () => {
    expect(slot).toContain('seen.rev === rev')
    expect(slot).toContain('stale rev')
    expect(slot).toContain('invalid program')
    expect(slot).toContain('slot-catalog-unavailable')
  })

  it('keeps the Slot part to 4,000 characters and the rest to 5,000', () => {
    expect(DESIGN_GUIDE.indexOf(SLOT_HEADING)).toBeGreaterThan(0)
    expect(slot.length).toBeLessThanOrEqual(4000)
    expect(DESIGN_GUIDE.length - slot.length).toBeLessThanOrEqual(5000)
  })
})
