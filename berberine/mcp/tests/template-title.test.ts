// templateFiles puts the whole title in src/index.ts as one string literal (spec `agent_library.guide.one_way`).
// Run: corepack pnpm exec vitest run --root berberine/mcp tests/template-title.test.ts
import { transform } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { templateFiles } from '../src/creation.ts'

describe('the title of widget_template', () => {
  for (const title of ["Today's steps", 'a "quoted" one', 'cost $&', 'back\\slash $` and $\'']) {
    it(`gives ${JSON.stringify(title)} as a valid string literal`, async () => {
      const source = (await templateFiles('title-check', title))[0]?.text ?? ''
      await expect(transform(source, { loader: 'ts' })).resolves.toBeDefined()
      const literal = /^ {4}title: (".*"),$/mu.exec(source)?.[1] ?? ''
      expect(JSON.parse(literal)).toBe(title)
      expect(source).not.toContain('__TITLE__')
    })
  }
})
