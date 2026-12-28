import { describe, expect, it } from 'vitest'
import { check, draw, EMPTY, guide } from '../widget/seed/scene-slot/src/scene.ts'
import { SCHEMA } from '../widget/seed/scene-slot/src/vendor/catalog.js'

const PORTS = ['explode', 'spin']
const REFUSED = ['Photo']
const NOT_TAUGHT = ['Card', 'Tag', 'Metric', 'Form', 'Input', 'Select', 'SelectItem', 'Table', 'Col', 'Tabs', 'Paper', 'Node', 'Arrow', 'Sketch']
const PLACEHOLDERS = ['TypeName', 'Action']

const text = guide(PORTS)
const taught = text.split('\n').filter((line) => !line.includes('do not work here')).join('\n')
const found = (pattern: RegExp, from = taught): string[] => [...new Set([...from.matchAll(pattern)].map((one) => one[1] ?? ''))]
const signatures = found(/^([A-Z]\w*)\(/gm)

const fenced = found(/^```\w*\n([\s\S]*?)^```/gm)
const patterns = text.split('\n\n').filter((block) => block.startsWith('Pattern')).map((block) => block.slice(block.indexOf('\n') + 1))
const programs = [...fenced, ...patterns]

describe('3D scene: the guide', () => {
  it('has its examples where this check finds them', () => {
    expect(patterns.length).toBeGreaterThan(0)
    expect(programs).toHaveLength(text.match(/^root = /gm)?.length ?? 0)
  })

  it.each(programs.map((program, at) => [at + 1, program] as const))('shows an example that draw takes: %i', (_at, program) => {
    expect(draw(EMPTY, 'Example', program, false, PORTS)).toMatchObject({ open: 'Example' })
  })

  it.each(found(/@([A-Z]\w*)/g))('names @%s, which draw takes', (name) => {
    expect(check(`$a = 0\nroot = Stack([Button("Go", Action([@${name}($a, 1)]))])`, PORTS)).toEqual([])
  })

  it('calls only components that it teaches', () => {
    expect(found(/(?<![@\w])([A-Z]\w*)\(/g).filter((name) => !signatures.includes(name) && !PLACEHOLDERS.includes(name))).toEqual([])
  })

  it.each([...REFUSED, ...NOT_TAUGHT, '@Run', 'Query', 'Mutation', 'tables', 'charts', 'KPIs', 'data\\.rows', 'query\\.', 'assistant', 'share', 'height\\??:', '\\$explode'])('does not teach %s', (word) => {
    expect(taught.split('\n').filter((line) => !line.startsWith('- These ports') && new RegExp(`(?<!\\w)${word}(?!\\w)`).test(line))).toEqual([])
  })

  it.each(signatures)('gives %s only arguments and options of the catalog', (name) => {
    const [signature = ''] = taught.split('\n').find((line) => line.startsWith(`${name}(`))?.split(' — ') ?? []
    const shared = signature.includes('...PartOptions') ? /^`\.\.\.PartOptions`.*/m.exec(taught)?.[0] ?? '' : ''
    const known = JSON.stringify(SCHEMA.$defs[name])
    expect(found(/(\w+)\??: /g, `${signature} ${shared.replace('themselves: ', '')}`).filter((key) => !known.includes(`"${key}":`))).toEqual([])
  })

  it('leaves out what draw refuses or the page ignores', () => {
    expect(taught).toMatch(/^Button\(label: string, action: ActionExpression/m)
    expect(taught).not.toMatch(/^(?:Group|Repeat)\(.*(?:PartOptions|mirror|cut|bevel|opacity|pulse|outline)/m)
  })

  it('gives each component of the catalog, but for the named ones', () => {
    expect([...signatures, ...REFUSED, ...NOT_TAUGHT].sort()).toEqual(Object.keys(SCHEMA.properties).sort())
  })
})
