// The scan at install (spec `kit_matching`, S1-S5, section 3) on a fixture catalog with the rules of section 3. Unit 2
// runs the same rows on the real dist/parts.json. Run: corepack pnpm exec vitest run --root berberine/mcp
import { describe, expect, it } from 'vitest'
import { MAX_TSX_BYTES } from '../src/kit-scan.ts'
import type { CompiledRule, ElementRef, PartsCatalog } from '../src/kit-types.ts'
import { corpusScore, RULE_ROWS, scanWith, view } from './kit-cases.ts'

/** The `@match-rule` tags of section 3, one string for each rule. */
const RULES: Record<string, string[]> = {
  'button': ['tag=button + attr=!aria-pressed + attr=!data-active + attr=!role + notInside=role:tablist,role:group'],
  'toggle': ['tag=button + attr=aria-pressed + notInside=role:group,role:tablist', 'tag=button + attr=data-active + notInside=role:group,role:tablist'],
  'segmented-control': ['role=group,radiogroup + hasChild=button'],
  'tabs': ['role=tablist'],
  'select': ['tag=select'],
  'textarea': ['tag=textarea'],
  'composer': ['tag=form + hasChild=textarea + hasChild=button'],
  'slider': ['tag=input + type=range', 'tag=input + role=slider'],
  'player-bar': ['tag=audio', 'tag=video'],
  'checkbox': ['tag=input + type=checkbox'],
  'number-input': ['tag=input + type=number'],
  'date-picker': ['tag=input + type=date'],
  // `attr=!role` is not in section 3: without it, <input role="slider"> gives input.tsx too. Unit 2 must add it.
  'input': ['tag=input + type=!hidden,checkbox,radio,range,number,date,file + attr=!role'],
  'switch': ['role=switch'],
  'alert': ['role=alert'],
  'status-line': ['role=status'],
  'collapsible': ['tag=details + hasChild=summary'],
  'separator': ['tag=hr'],
  'toolbar': ['role=toolbar'],
  'table': ['tag=table'],
  'progress': ['tag=progress', 'role=progressbar'],
  'dialog': ['tag=dialog', 'role=dialog'],
  'code-editor': ['tag=pre + attr=contentEditable', 'tag=code + attr=contentEditable'],
  'status-card': ['tag=article'],
}

const ref = (text: string): ElementRef => text.startsWith('role:') ? { kind: 'role', value: text.slice(5) } : { kind: 'tag', value: text }

/** The compiled form that Unit 2 writes into dist/parts.json. */
function compile(text: string): CompiledRule {
  const rule: CompiledRule = {}
  for (const condition of text.split(' + ')) {
    const [key = '', raw = ''] = condition.split('=')
    const not = raw.startsWith('!')
    const list = (not ? raw.slice(1) : raw).split(',')
    if (key === 'tag') rule.tag = raw
    if (key === 'type') rule.type = not ? { exclude: list } : { allow: list }
    if (key === 'role') rule.role = list
    if (key === 'attr') rule.attr = { ...rule.attr, [not ? 'absent' : 'present']: [...(not ? rule.attr?.absent ?? [] : rule.attr?.present ?? []), ...list] }
    if (key === 'hasChild') rule.hasChild = [...rule.hasChild ?? [], ...list.map(ref)]
    if (key === 'notInside') rule.notInside = [...rule.notInside ?? [], ...list.map(ref)]
  }
  return rule
}

const CATALOG: PartsCatalog = {
  index: '',
  parts: {},
  meta: Object.fromEntries(Object.entries(RULES).map(([name, rules]) => [name, { name, exports: [], purpose: '', matchWords: [], rules: rules.map(compile), program: [] }])),
}


const scan = (files: Record<string, string>, load = async () => CATALOG) => scanWith(files, load)
const usesOf = async (jsx: string) => (await scan({ 'page/view.tsx': view(jsx) })).hints.map((hint) => hint.use)

describe('rule rows of section 3 (S1)', () => {
  it.each(RULE_ROWS)('%s from %s', async (part, jsx, found) => {
    const { hints } = await scan({ 'page/view.tsx': view(jsx) })
    expect(hints).toEqual([{ found, use: `${part}.tsx`, places: ['page/view.tsx:4:7'] }])
  })

  it('covers each rule row', () => {
    expect(Object.keys(RULES)).toHaveLength(24)
  })
})

describe('attributes the scan can not read (S2)', () => {
  it('reads a missing type as text', async () => {
    expect(await usesOf('<input />')).toEqual(['input.tsx'])
  })

  it.each(['<input type="file" />', '<input type={kind} />', '<input {...props} />', '<input type="text" {...props} />'])('gives no input hint for %s', async (jsx) => {
    expect(await usesOf(jsx)).toEqual([])
  })

  it('reads a literal in braces as text', async () => {
    expect(await usesOf(`<input type={'range'} />`)).toEqual(['slider.tsx'])
  })
})

describe('containers (S2)', () => {
  it('keeps the hints in a form with no textarea', async () => {
    expect(await usesOf('<form><input /><button>Save</button></form>')).toEqual(['input.tsx', 'button.tsx'])
  })

  it('silences the textarea and the button of a composer', async () => {
    expect(await usesOf('<form><label><textarea /></label><div><button>Send</button><button aria-pressed={on}>Pin</button></div></form>')).toEqual(['composer.tsx'])
  })

  it('finds a group of buttons in a map, and not its buttons', async () => {
    expect(await usesOf('<div role="group">{items.map((x: string) => <button key={x}>{x}</button>)}</div>')).toEqual(['segmented-control.tsx'])
  })

  it('keeps each place of two notInside conditions, as parts.ts compiles them (Codex review)', async () => {
    const meta = { name: 'button', exports: [], purpose: '', matchWords: [], rules: [compile('tag=button + notInside=role:toolbar + notInside=form')], program: [] }
    expect(meta.rules[0]?.notInside).toEqual([{ kind: 'role', value: 'toolbar' }, { kind: 'tag', value: 'form' }])
    const load = async () => ({ index: '', parts: {}, meta: { button: meta } })
    for (const jsx of ['<div role="toolbar"><button /></div>', '<form><button /></form>']) expect((await scan({ 'page/view.tsx': view(jsx) }, load)).hints).toEqual([])
    expect((await scan({ 'page/view.tsx': view('<div><button /></div>') }, load)).hints.map((hint) => hint.use)).toEqual(['button.tsx'])
  })

  it('does not count JSX in an attribute as a child (Codex review)', async () => {
    expect(await usesOf('<div role="group" render={<button />}><span>real</span></div>')).toEqual(['button.tsx'])
    expect(await usesOf('<form data-x={<textarea />}><button>real</button></form>')).toEqual(['textarea.tsx', 'button.tsx'])
  })

  it('keeps tracker lines 476-477 as toggles, and lines 978-1031 as one group', async () => {
    const pressed = '<div className="seg"><button type="button" aria-pressed={!on}>Details</button><button type="button" data-brne="tracker-private-comments" aria-pressed={on}>Private</button></div>'
    expect(await usesOf(pressed)).toEqual(['toggle.tsx'])
    const group = '<div className="seg" role="group" aria-label="View mode" data-brne="tracker-view-toggle"><button type="button" aria-pressed={on} data-brne="tracker-view-tree">Tree</button><button type="button" aria-pressed={!on}>Kanban</button></div>'
    expect(await usesOf(group)).toEqual(['segmented-control.tsx'])
  })
})

describe('copies of kit parts and text (S2)', () => {
  it.each(['<button data-slot="button">Go</button>', '<button data-brne="button">Go</button>', '<button className={buttonVariants({ size: "sm" })}>Go</button>'])('is silent for %s', async (jsx) => {
    expect(await usesOf(jsx)).toEqual([])
  })

  it('still hints a button with another mark', async () => {
    expect(await usesOf('<button data-brne="custom">Go</button><button data-slot="toggle">Go</button>')).toEqual(['button.tsx'])
  })

  it('reads no tag in a comment or a string', async () => {
    const text = 'export const a = "<button>"\nexport const b = `<textarea></textarea>`\n// <select></select>\n/* <hr /> */\n'
    expect((await scan({ 'page/view.tsx': text })).hints).toEqual([])
  })
})

describe('the answer (S1)', () => {
  it('groups each place under one hint, with no cap, and lists the kit imports', async () => {
    const buttons = Array.from({ length: 15 }, (_, i) => `<button key="${String(i)}">B</button>`).join('\n      ')
    const result = await scan({
      'page/a.tsx': `import { Stat } from '@berberine/shell/ui/stat.tsx'\nimport { List } from '@berberine/shell/ui/list'\n${view(buttons)}`,
      'page/parts/b.tsx': view('<select /><button>C</button>'),
      'page/c.js': 'const x = "<button>"',
    })
    expect(result.hints.map((hint) => [hint.found, hint.use, hint.places.length])).toEqual([['<button>', 'button.tsx', 16], ['<select>', 'select.tsx', 1]])
    expect(result.hints[0]?.places.slice(0, 2)).toEqual(['page/a.tsx:6:7', 'page/a.tsx:7:7'])
    expect(result.hints[0]?.places.at(-1)).toBe('page/parts/b.tsx:4:17')
    expect(result.kitPartsImported).toEqual(['list', 'stat'])
    expect(result.rawControls).toEqual({ count: 17, kinds: ['<button>', '<select>'] })
    expect(result.skipped).toBeUndefined()
  })

  it('gives nothing for a widget with no page', async () => {
    expect(await scan({ 'src/index.ts': 'export {}' })).toEqual({ hints: [], kitPartsImported: [], rawControls: { count: 0, kinds: [] } })
  })
})

describe('failure and size (S4)', () => {
  const page = { 'page/view.tsx': view('<select />') }

  it('skips when the catalog does not load', async () => {
    const result = await scan(page, async () => { throw new Error('no parts.json') })
    expect(result.hints).toEqual([])
    expect(result.skipped).toMatch(/no parts\.json/u)
  })

  it('skips when a .tsx file is over 1 MB', async () => {
    const result = await scan({ ...page, 'page/big.tsx': `export const big = '${'x'.repeat(MAX_TSX_BYTES)}'\n` })
    expect(result.hints).toEqual([])
    expect(result.skipped).toMatch(/page\/big\.tsx/u)
  })

  it('scans past a large .js file', async () => {
    const result = await scan({ ...page, 'page/vendor.js': `export const big = '${'x'.repeat(1_400_000)}'\n` })
    expect(result.skipped).toBeUndefined()
    expect(result.hints.map((hint) => hint.use)).toEqual(['select.tsx'])
  })

  it('skips when the walk throws', async () => {
    const deep = `${'<div>'.repeat(20_000)}${'</div>'.repeat(20_000)}`
    const result = await scan({ 'page/view.tsx': view(deep) })
    expect(result.skipped).toBeDefined()
  })
})


describe('precision on a labelled set (S5)', () => {
  it('gives at most 1 wrong hint in 10, and misses no labelled control', async () => {
    const { total, wrong, missed } = await corpusScore(async () => CATALOG)
    expect(missed).toEqual([])
    expect(total).toBeGreaterThan(10)
    expect(wrong / total).toBeLessThanOrEqual(0.1)
  })
})
