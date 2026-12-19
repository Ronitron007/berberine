// Version A names and Version B silence in the page guide (spec `kit_matching`, S6, S8).
import { describe, expect, it } from 'vitest'
import { createApiText, libraryGuideText, READY_PARTS_CLAUSE } from '../src/library-guide.ts'

const LEAK = /\b(parts|brief|needs)\b/i
const INDEX = '- stat.tsx: A big number with a label.\n- list.tsx: Rows of items.\n'

describe('library guide text', () => {
  it.each([true, false])('fits the prose budget including instructions (askFirst %s)', (askFirst) => {
    const guide = libraryGuideText(INDEX, askFirst, ['list', 'stat'])
    const prose = guide.replace('- list.tsx\n- stat.tsx\n', '')
    expect(prose.length).toBeLessThanOrEqual(8000)
  })

  it('defaults to Ask first (names and brief) when askFirst is absent', () => {
    const guide = libraryGuideText(INDEX, undefined, ['list', 'stat'])
    expect(guide).toContain('- list.tsx')
    expect(guide).toContain('- stat.tsx')
    expect(guide).toContain('brief')
    expect(guide).not.toContain('A big number with a label.')
    expect(guide).toContain('shadcn-widgets@1')
  })

  it('lists names and asks for a brief when askFirst is true', () => {
    const guide = libraryGuideText(INDEX, true, ['list', 'stat'])
    expect(guide).toContain('- list.tsx')
    expect(guide).toContain('- stat.tsx')
    expect(guide).toContain('brief')
    expect(guide).not.toContain('A big number with a label.')
  })

  it('has no parts, brief, or needs when askFirst is false', () => {
    const guide = libraryGuideText(INDEX, false, ['stat'])
    expect(guide).not.toMatch(LEAK)
    expect(guide).toContain('shadcn-widgets@1')
    expect(guide).toContain('@berberine/shell/ui/*')
    expect(guide).not.toContain('A big number with a label.')
    expect(guide).not.toContain('## The parts of the widget kit')
  })

  it('drops the ready-parts clause from the create guide and keeps the period', () => {
    const api = `A widget can also have a page of its own${READY_PARTS_CLAUSE}. Call widget_guide with mode "library" for it. The set is shadcn-widgets@1.`
    const text = createApiText(api, false)
    expect(text).toBe('A widget can also have a page of its own. Call widget_guide with mode "library" for it. The set is shadcn-widgets@1.')
    expect(text).not.toMatch(LEAK)
    expect(createApiText(api, undefined)).toBe(api)
  })
})
