// Kit Matching on the real dist/parts.json of @berberine/shell (spec `kit_matching`, S1, S2, S5, S7): the match tags of the
// parts in src/ui/ must give the search and the scan the results that the spec asks for. Build the file first:
// corepack pnpm --filter @berberine/shell run build. Run: corepack pnpm exec vitest run --root berberine/mcp
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { matchBrief } from '../src/kit-search.ts'
import type { PartsCatalog } from '../src/kit-types.ts'
import { corpusScore, NO_KIT_NEED, RULE_ROWS, S7_CASES, scanWith, view } from './kit-cases.ts'

const FILE = join(dirname(createRequire(import.meta.url).resolve('@berberine/shell/package.json')), 'dist', 'parts.json')
const load = async (): Promise<PartsCatalog> => JSON.parse(await readFile(FILE, 'utf8')) as PartsCatalog
const catalog = await load()

describe('the real dist/parts.json', () => {
  it('has the match data of each part, and each part of a rule row', () => {
    expect(Object.keys(catalog.meta).sort()).toEqual(Object.keys(catalog.parts).sort())
    for (const [part] of RULE_ROWS) expect(catalog.meta[part]?.rules.length, part).toBeGreaterThan(0)
  })

  it.each(S7_CASES)('ranks %s first as %s (S7)', (need, part) => {
    expect(matchBrief({ summary: 'A widget.', needs: [need] }, catalog).results[0]?.best?.part).toBe(part)
  })

  it('gives no part for a need outside the kit (S7)', () => {
    expect(matchBrief({ summary: 'A widget.', needs: [NO_KIT_NEED] }, catalog).results[0]?.best).toBeUndefined()
  })

  it.each(RULE_ROWS)('gives %s for %s (S1, S2)', async (part, jsx, found) => {
    const { hints, skipped } = await scanWith({ 'page/view.tsx': view(jsx) }, load)
    expect(skipped).toBeUndefined()
    expect(hints).toEqual([{ found, use: `${part}.tsx`, places: ['page/view.tsx:4:7'] }])
  })

  it('gives at most 1 wrong hint in 10 on the labelled set, and misses none (S5)', async () => {
    const { total, wrong, missed } = await corpusScore(load)
    expect(missed).toEqual([])
    expect(wrong / total).toBeLessThanOrEqual(0.1)
  })
})
