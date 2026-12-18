// The scan at install (spec `kit_matching`, S1-S5, section 3) on a fixture catalog with the rules of section 3. Unit 2
// runs the same rows on the real dist/parts.json. Run: corepack pnpm exec vitest run --root berberine/mcp
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MAX_TSX_BYTES, scanWidgetPage } from '../src/kit-scan.ts'
import type { CompiledRule, ElementRef, PartsCatalog } from '../src/kit-types.ts'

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
    if (key === 'notInside') rule.notInside = list.map(ref)
  }
  return rule
}

const CATALOG: PartsCatalog = {
  index: '',
  parts: {},
  meta: Object.fromEntries(Object.entries(RULES).map(([name, rules]) => [name, { name, exports: [], purpose: '', matchWords: [], rules: rules.map(compile), program: [] }])),
}

const view = (jsx: string) => `export function View({ items, kind, props, on }: any) {\n  return (\n    <>\n      ${jsx}\n    </>\n  )\n}\n`

/** Scan a widget folder with these files, the paths relative to the folder. */
async function scan(files: Record<string, string>, load = async () => CATALOG) {
  const dir = await mkdtemp(join(tmpdir(), 'kit-scan-'))
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true })
    await writeFile(join(dir, path), text)
  }
  return scanWidgetPage(dir, load)
}
const usesOf = async (jsx: string) => (await scan({ 'page/view.tsx': view(jsx) })).hints.map((hint) => hint.use)

describe('rule rows of section 3 (S1)', () => {
  it.each([
    ['button', '<button onClick={on}>Go</button>', '<button>'],
    ['toggle', '<button aria-pressed={on}>Pin</button>', '<button aria-pressed>'],
    ['toggle', '<button data-active={on}>Bold</button>', '<button data-active>'],
    ['segmented-control', '<div role="group"><button>A</button><button>B</button></div>', '<div role="group">'],
    ['tabs', '<div role="tablist"><button role="tab">A</button></div>', '<div role="tablist">'],
    ['select', '<select><option>a</option></select>', '<select>'],
    ['textarea', '<textarea />', '<textarea>'],
    ['composer', '<form><textarea /><button>Send</button></form>', '<form>'],
    ['slider', '<input type="range" />', '<input type="range">'],
    ['slider', '<input role="slider" />', '<input role="slider">'],
    ['player-bar', '<audio src="a.mp3" />', '<audio>'],
    ['player-bar', '<video src="a.mp4" />', '<video>'],
    ['checkbox', '<input type="checkbox" />', '<input type="checkbox">'],
    ['number-input', '<input type="number" />', '<input type="number">'],
    ['date-picker', '<input type="date" />', '<input type="date">'],
    ['input', '<input type="email" />', '<input>'],
    ['switch', '<div role="switch" aria-checked={on} />', '<div role="switch">'],
    ['alert', '<p role="alert">Bad</p>', '<p role="alert">'],
    ['status-line', '<span role="status">Saved</span>', '<span role="status">'],
    ['collapsible', '<details><summary>More</summary>Text</details>', '<details>'],
    ['separator', '<hr />', '<hr>'],
    ['toolbar', '<div role="toolbar"><span>B</span></div>', '<div role="toolbar">'],
    ['table', '<table><tbody /></table>', '<table>'],
    ['progress', '<progress value={1} />', '<progress>'],
    ['progress', '<div role="progressbar" />', '<div role="progressbar">'],
    ['dialog', '<dialog open>Hi</dialog>', '<dialog>'],
    ['dialog', '<div role="dialog">Hi</div>', '<div role="dialog">'],
    ['code-editor', '<pre contentEditable>x</pre>', '<pre contentEditable>'],
    ['code-editor', '<code contentEditable>x</code>', '<code contentEditable>'],
  ])('%s from %s', async (part, jsx, found) => {
    const { hints } = await scan({ 'page/view.tsx': view(jsx) })
    expect(hints).toEqual([{ found, use: `${part}.tsx`, places: ['page/view.tsx:4:7'] }])
  })

  it('covers each rule row', () => {
    expect(Object.keys(RULES)).toHaveLength(23)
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

/** Labelled pages: each line holds one control, and the comment names the part that a hint on it must give, or none. */
const CORPUS = [
  ['<button onClick={on}>Save</button>', 'button'],
  ['<button aria-pressed={on}>Pin</button>', 'toggle'],
  ['<div role="group"><button aria-pressed={on}>A</button><button>B</button></div>', 'segmented-control'],
  ['<div role="tablist"><button role="tab">A</button><button role="tab">B</button></div>', 'tabs'],
  ['<form><input name="q" /><button>Search</button></form>', 'input button'],
  ['<form><textarea /><button>Send</button></form>', 'composer'],
  ['<div role="slider" aria-valuenow={1} />', ''],
  ['<input type="hidden" name="id" />', ''],
  ['<input type="radio" />', ''],
  ['<span role="status">Saved</span>', 'status-line'],
  ['<p role="alert">Failed</p>', 'alert'],
  ['<div className="card"><h2>Title</h2></div>', ''],
  ['<ul>{items.map((x: string) => <li key={x}>{x}</li>)}</ul>', ''],
  ['<label><input type="checkbox" /> Done</label>', 'checkbox'],
  ['<textarea value={kind} />', 'textarea'],
  ['<select value={kind}><option>a</option></select>', 'select'],
  ['<progress max={10} value={3} />', 'progress'],
  ['<audio controls src="a.mp3" />', 'player-bar'],
  ['<details><summary>More</summary><p>x</p></details>', 'collapsible'],
  ['<button data-slot="button">Go</button>', ''],
] as const

describe('precision on a labelled set (S5)', () => {
  it('gives at most 1 wrong hint in 10', async () => {
    let total = 0
    let wrong = 0
    for (const [jsx, label] of CORPUS) {
      const left = label === '' ? [] : label.split(' ').map((part) => `${part}.tsx`)
      const { hints } = await scan({ 'page/view.tsx': view(jsx) })
      for (const use of hints.flatMap((hint) => hint.places.map(() => hint.use))) {
        total += 1
        if (left.includes(use)) left.splice(left.indexOf(use), 1)
        else wrong += 1
      }
      expect(left).toEqual([])
    }
    expect(total).toBeGreaterThan(10)
    expect(wrong / total).toBeLessThanOrEqual(0.1)
  })
})
