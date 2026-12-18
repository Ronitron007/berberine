// JSX nested in an attribute or an expression, and the place of each hint (spec `kit_matching`, S1, S2). Codex review
// of PR 469 (board post 49). Run: corepack pnpm exec vitest run --root berberine/mcp
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { scanWidgetPage } from '../src/kit-scan.ts'
import type { CompiledRule, PartsCatalog } from '../src/kit-types.ts'

const part = (name: string, rules: CompiledRule[]) => ({ name, exports: [], purpose: '', matchWords: [], rules, program: [] })
const group = { kind: 'role', value: 'group' } as const
const CATALOG: PartsCatalog = {
  index: '',
  parts: {},
  meta: {
    'button': part('button', [{ tag: 'button', attr: { absent: ['aria-pressed', 'data-active', 'role'] }, notInside: [{ kind: 'role', value: 'tablist' }, group] }]),
    'segmented-control': part('segmented-control', [{ role: ['group', 'radiogroup'], hasChild: [{ kind: 'tag', value: 'button' }] }]),
    'composer': part('composer', [{ tag: 'form', hasChild: [{ kind: 'tag', value: 'textarea' }, { kind: 'tag', value: 'button' }] }]),
    'textarea': part('textarea', [{ tag: 'textarea' }]),
    'input': part('input', [{ tag: 'input', type: { exclude: ['hidden', 'checkbox', 'radio', 'range', 'number', 'date', 'file'] }, attr: { absent: ['role'] } }]),
  },
}

/** The hints of one file `page/view.tsx` with these lines in its JSX, each line at column 7 from line 4. */
async function hintsOf(...lines: string[]) {
  const dir = await mkdtemp(join(tmpdir(), 'kit-scan-nested-'))
  await mkdir(join(dir, 'page'))
  const jsx = lines.map((line) => `      ${line}\n`).join('')
  await writeFile(join(dir, 'page', 'view.tsx'), `export function View({ on, setPreview }: any) {\n  return (\n    <>\n${jsx}    </>\n  )\n}\n`)
  return (await scanWidgetPage(dir, async () => CATALOG)).hints
}

describe('JSX in an attribute is a tree of its own', () => {
  it('does not give a grandparent a child from an attribute of its child', async () => {
    expect(await hintsOf('<div role="group"><section render={<button />} /></div>')).toEqual([{ found: '<button>', use: 'button.tsx', places: ['page/view.tsx:4:42'] }])
  })

  it('does not make a composer from a textarea in an attribute', async () => {
    const hints = await hintsOf('<form><section render={<textarea />} /><button>Send</button></form>')
    expect(hints.map((hint) => hint.use).sort()).toEqual(['button.tsx', 'textarea.tsx'])
  })

  it('still finds the group of the real children', async () => {
    expect((await hintsOf('<div role="group"><button>A</button><button>B</button></div>')).map((hint) => hint.use)).toEqual(['segmented-control.tsx'])
  })
})

describe('a copy mark is the mark of its own element', () => {
  it('keeps the hint of a button whose handler makes JSX with the mark', async () => {
    expect((await hintsOf('<button onClick={() => setPreview(<span className={buttonVariants()} />)}>Save</button>')).map((hint) => hint.use)).toEqual(['button.tsx'])
  })

  it('keeps the hint of a button with a marked element in an attribute', async () => {
    expect((await hintsOf('<button data-x={<i className={buttonVariants()} />}>Go</button>')).map((hint) => hint.use)).toEqual(['button.tsx'])
  })

  it('silences a button with the mark in its own attribute', async () => {
    expect(await hintsOf('<button className={buttonVariants()}>Go</button>')).toEqual([])
  })
})

describe('the place of each hint', () => {
  it('names the line of each control in a form with an input and a button', async () => {
    expect(await hintsOf('<form>', '<input name="q" />', '<button>Search</button>', '</form>')).toEqual([
      { found: '<input>', use: 'input.tsx', places: ['page/view.tsx:5:7'] },
      { found: '<button>', use: 'button.tsx', places: ['page/view.tsx:6:7'] },
    ])
  })
})
