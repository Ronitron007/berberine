import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { MAX_TSX_BYTES, scanWidgetPage } from '../src/kit-scan.ts'
import type { CompiledRule, PartMeta, PartsCatalog } from '../src/kit-types.ts'

const root = mkdtempSync(join(tmpdir(), 'berberine-kit-scan-'))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

let seq = 0
function writeWidget(files: Record<string, string>): string {
  const dir = join(root, `w-${String(++seq)}`)
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
  return dir
}

function rulePart(name: string, rules: CompiledRule[]): [string, PartMeta] {
  return [name, { name, exports: [], purpose: name, matchWords: [], rules, program: [] }]
}

function makeRuleCatalog(): PartsCatalog {
  const entries: Array<[string, PartMeta]> = [
    rulePart('button', [{ tag: 'button', attr: { absent: ['aria-pressed', 'data-active', 'role'] }, notInside: [{ kind: 'role', value: 'tablist' }, { kind: 'role', value: 'group' }] }]),
    rulePart('toggle', [
      { tag: 'button', attr: { present: ['aria-pressed'] }, notInside: [{ kind: 'role', value: 'group' }, { kind: 'role', value: 'tablist' }] },
      { tag: 'button', attr: { present: ['data-active'] }, notInside: [{ kind: 'role', value: 'group' }, { kind: 'role', value: 'tablist' }] },
    ]),
    rulePart('segmented-control', [{ role: ['group', 'radiogroup'], hasChild: [{ kind: 'tag', value: 'button' }] }]),
    rulePart('tabs', [{ role: ['tablist'] }]),
    rulePart('select', [{ tag: 'select' }]),
    rulePart('textarea', [{ tag: 'textarea' }]),
    rulePart('composer', [{ tag: 'form', hasChild: [{ kind: 'tag', value: 'textarea' }, { kind: 'tag', value: 'button' }] }]),
    rulePart('slider', [{ tag: 'input', type: { allow: ['range'] } }, { tag: 'input', role: ['slider'] }]),
    rulePart('player-bar', [{ tag: 'audio' }, { tag: 'video' }]),
    rulePart('checkbox', [{ tag: 'input', type: { allow: ['checkbox'] } }]),
    rulePart('number-input', [{ tag: 'input', type: { allow: ['number'] } }]),
    rulePart('date-picker', [{ tag: 'input', type: { allow: ['date'] } }]),
    rulePart('input', [{ tag: 'input', type: { exclude: ['hidden', 'checkbox', 'radio', 'range', 'number', 'date', 'file'] } }]),
    rulePart('switch', [{ role: ['switch'] }]),
    rulePart('alert', [{ role: ['alert'] }]),
    rulePart('status-line', [{ role: ['status'] }]),
    rulePart('collapsible', [{ tag: 'details', hasChild: [{ kind: 'tag', value: 'summary' }] }]),
    rulePart('separator', [{ tag: 'hr' }]),
    rulePart('toolbar', [{ role: ['toolbar'] }]),
    rulePart('table', [{ tag: 'table' }]),
    rulePart('progress', [{ tag: 'progress' }, { role: ['progressbar'] }]),
    rulePart('dialog', [{ tag: 'dialog' }, { role: ['dialog'] }]),
    rulePart('code-editor', [{ tag: 'pre', attr: { present: ['contentEditable'] } }, { tag: 'code', attr: { present: ['contentEditable'] } }]),
  ]
  const meta = Object.fromEntries(entries)
  const parts = Object.fromEntries(entries.map(([n]) => [n, '']))
  return { index: '', parts, meta }
}

const loadCatalog = async () => makeRuleCatalog()

describe('kit-scan TypeScript AST scanner', () => {
  it('matches all 23 Spec Section 3 rule rows accurately', async () => {
    const cases: Array<[string, string]> = [
      ['<button>Save</button>', 'button.tsx'],
      ['<button aria-pressed={true}>Bold</button>', 'toggle.tsx'],
      ['<div role="group"><button>A</button><button>B</button></div>', 'segmented-control.tsx'],
      ['<div role="tablist"><button role="tab">One</button></div>', 'tabs.tsx'],
      ['<select><option>A</option></select>', 'select.tsx'],
      ['<textarea />', 'textarea.tsx'],
      ['<form><textarea /><button>Send</button></form>', 'composer.tsx'],
      ['<input type="range" />', 'slider.tsx'],
      ['<audio controls />', 'player-bar.tsx'],
      ['<input type="checkbox" />', 'checkbox.tsx'],
      ['<input type="number" />', 'number-input.tsx'],
      ['<input type="date" />', 'date-picker.tsx'],
      ['<input type="text" />', 'input.tsx'],
      ['<div role="switch" aria-checked={false} />', 'switch.tsx'],
      ['<div role="alert">Boom</div>', 'alert.tsx'],
      ['<p role="status">Saved</p>', 'status-line.tsx'],
      ['<details><summary>More</summary><p>Hi</p></details>', 'collapsible.tsx'],
      ['<hr />', 'separator.tsx'],
      ['<div role="toolbar" />', 'toolbar.tsx'],
      ['<table><tbody><tr><td>1</td></tr></tbody></table>', 'table.tsx'],
      ['<progress value={50} max={100} />', 'progress.tsx'],
      ['<dialog open />', 'dialog.tsx'],
      ['<pre contentEditable>code</pre>', 'code-editor.tsx'],
    ]
    for (const [jsx, expectedUse] of cases) {
      const dir = writeWidget({ 'page/view.tsx': `export function V() { return (${jsx}) }\n` })
      const res = await scanWidgetPage(dir, loadCatalog)
      expect(res.skipped).toBeUndefined()
      expect(res.hints.map((h) => h.use), `jsx: ${jsx}`).toEqual([expectedUse])
    }
  })

  it('handles input type edge cases: omitted type matches; file, dynamic type, and spread do not match', async () => {
    const dir = writeWidget({
      'page/view.tsx': `
export function V({ kind, props }: { kind: string; props: Record<string, unknown> }) {
  return (
    <div>
      <input placeholder="plain" />
      <input type="file" />
      <input type={kind} />
      <input {...props} />
      <div role="slider" />
    </div>
  )
}
`,
    })
    const res = await scanWidgetPage(dir, loadCatalog)
    expect(res.hints).toHaveLength(1)
    expect(res.hints[0]?.use).toBe('input.tsx')
    expect(res.hints[0]?.places).toHaveLength(1)
  })

  it('handles forms with/without textarea and .map() button groups cleanly', async () => {
    const dir = writeWidget({
      'page/forms.tsx': `
export function Forms({ items }: { items: string[] }) {
  return (
    <div>
      <form><input type="text" /><button>Submit</button></form>
      <form><textarea /><button>Send</button></form>
      <div role="group">{items.map((x) => <button key={x}>{x}</button>)}</div>
      <div role="tablist"><button role="tab">Tab 1</button></div>
    </div>
  )
}
`,
    })
    const res = await scanWidgetPage(dir, loadCatalog)
    const uses = res.hints.map((h) => h.use).sort()
    expect(uses).toEqual(['button.tsx', 'composer.tsx', 'input.tsx', 'segmented-control.tsx', 'tabs.tsx'])
    // Only the non-composer form's button is hinted (1 place).
    expect(res.hints.find((h) => h.use === 'button.tsx')?.places).toHaveLength(1)
  })

  it('respects copied kit marks per element and ignores comments and strings', async () => {
    const dir = writeWidget({
      'page/view.tsx': `
// <button>commented</button>
const html = "<select><option>x</option></select>"
export function V({ buttonVariants }: { buttonVariants: () => string }) {
  return (
    <div>
      <button data-slot="button">Kit slot</button>
      <button data-brne="button">Kit brne</button>
      <button className={buttonVariants()}>Kit variants</button>
      <button data-brne="custom-thing">Custom</button>
    </div>
  )
}
`,
    })
    const res = await scanWidgetPage(dir, loadCatalog)
    expect(res.hints).toHaveLength(1)
    expect(res.hints[0]?.use).toBe('button.tsx')
    expect(res.hints[0]?.places).toHaveLength(1)
  })

  it('groups every occurrence across files without capping and extracts kit imports', async () => {
    const manyButtons = Array.from({ length: 12 }, (_, i) => `<button>B${String(i)}</button>`).join('\n')
    const dir = writeWidget({
      'page/a.tsx': `
import { Card } from '@berberine/shell/ui/card.tsx'
import { Stat } from '@berberine/shell/ui/stat'
export function A() { return <Card>${manyButtons}<Stat /></Card> }
`,
      'page/b.tsx': `
import { Card } from '@berberine/shell/ui/card.tsx'
export function B() { return <Card><button>B13</button><select /></Card> }
`,
    })
    const res = await scanWidgetPage(dir, loadCatalog)
    expect(res.kitPartsImported).toEqual(['card', 'stat'])
    expect(res.hints.find((h) => h.use === 'button.tsx')?.places).toHaveLength(13)
    expect(res.hints.find((h) => h.use === 'select.tsx')?.places).toHaveLength(1)
    expect(res.rawControls.count).toBe(14)
    expect(res.rawControls.kinds).toEqual(['button.tsx', 'select.tsx'])
  })

  it('never throws on missing catalog, skips >1 MB .tsx, and ignores >1.4 MB vendor .js (S4)', async () => {
    const dirWithJs = writeWidget({
      'page/vendor.js': 'a'.repeat(1_400_000),
      'page/view.tsx': 'export function V() { return <select /> }\n',
    })
    const okRes = await scanWidgetPage(dirWithJs, loadCatalog)
    expect(okRes.skipped).toBeUndefined()
    expect(okRes.hints.map((h) => h.use)).toEqual(['select.tsx'])

    const dirBigTsx = writeWidget({
      'page/big.tsx': `export const x = "${'a'.repeat(MAX_TSX_BYTES + 10)}";\n`,
    })
    const bigRes = await scanWidgetPage(dirBigTsx, loadCatalog)
    expect(bigRes.hints).toEqual([])
    expect(bigRes.skipped).toContain('page/big.tsx')

    const brokenRes = await scanWidgetPage(dirWithJs, async () => { throw new Error('ENOENT parts.json') })
    expect(brokenRes.hints).toEqual([])
    expect(brokenRes.skipped).toContain('ENOENT parts.json')
  })

  it('meets S5 precision bar (<= 10% wrong hints) on a realistic mixed widget corpus', async () => {
    const dir = writeWidget({
      'page/tracker.tsx': `
export function Tracker({ tabs }: { tabs: string[] }) {
  return (
    <div>
      <div role="tablist">{tabs.map((t) => <button key={t} role="tab">{t}</button>)}</div>
      <div role="group"><button aria-pressed={true}>Details</button><button aria-pressed={false}>Private</button></div>
      <button aria-pressed={true}>Pin</button>
      <button data-active="true">Filter</button>
      <form><input type="text" /><button>Add</button></form>
      <form><textarea /><button>Comment</button></form>
      <p role="status">Saved</p>
      <div role="alert">Failed</div>
      <div role="slider" />
      <button data-brne="button">Copied kit button</button>
    </div>
  )
}
`,
    })
    const res = await scanWidgetPage(dir, loadCatalog)
    const expected = new Set(['tabs.tsx', 'segmented-control.tsx', 'toggle.tsx', 'input.tsx', 'button.tsx', 'composer.tsx', 'status-line.tsx', 'alert.tsx'])
    const total = res.hints.reduce((sum, h) => sum + h.places.length, 0)
    const wrong = res.hints.filter((h) => !expected.has(h.use)).reduce((sum, h) => sum + h.places.length, 0)
    expect(total).toBeGreaterThanOrEqual(9)
    expect(wrong / total).toBeLessThanOrEqual(0.10)
    for (const h of res.hints) expect(Object.hasOwn(makeRuleCatalog().parts, h.use.replace(/\.tsx$/, ''))).toBe(true)
  })
})
