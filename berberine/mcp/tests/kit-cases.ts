// The cases of Kit Matching (spec `kit_matching`) that the fixture tests and the test of the real dist/parts.json share.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { scanWidgetPage } from '../src/kit-scan.ts'
import type { PartsCatalog } from '../src/kit-types.ts'

/** The S7 needs and the part that must rank first for each. */
export const S7_CASES = [
  ['file tabs with rename', 'closable-tabs'],
  ['audio scrubber', 'player-bar'],
  ['code editor', 'code-editor'],
  ['date picker', 'date-picker'],
  ['confirmation button', 'confirm-button'],
  // The needs of two agents that made a status card by hand (spec `kit_components.status_card.match`).
  ['card for each post', 'status-card'],
  ['container/card enclosure for each post', 'status-card'],
] as const

/** A need that no part of the kit fits (S7). */
export const NO_KIT_NEED = '3d webgl shader graph'

/** One row for each rule of section 3: the part, the JSX, and the element as the hint names it. */
export const RULE_ROWS = [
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
    ['status-card', '<article><h3>Fix</h3></article>', '<article>'],
] as const

export const view = (jsx: string) => `export function View({ items, kind, props, on }: any) {\n  return (\n    <>\n      ${jsx}\n    </>\n  )\n}\n`

/** Scan a widget folder with these files, the paths relative to the folder. */
export async function scanWith(files: Record<string, string>, load: () => Promise<PartsCatalog>) {
  const dir = await mkdtemp(join(tmpdir(), 'kit-scan-'))
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true })
    await writeFile(join(dir, path), text)
  }
  return scanWidgetPage(dir, load)
}

/** Labelled pages: each line holds one control, and the comment names the part that a hint on it must give, or none. */
export const CORPUS = [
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
  ['<article className="card"><h3>Post</h3><p>Body</p></article>', 'status-card'],
  ['<article data-slot="status-card"><h3>Post</h3></article>', ''],
] as const

/** Scans each page of CORPUS: the hints in all, the wrong ones, and the labelled controls with no hint. */
export async function corpusScore(load: () => Promise<PartsCatalog>) {
  let total = 0
  let wrong = 0
  const missed: string[] = []
  for (const [jsx, label] of CORPUS) {
    const left = label === '' ? [] : label.split(' ').map((part) => `${part}.tsx`)
    const { hints } = await scanWith({ 'page/view.tsx': view(jsx) }, load)
    for (const use of hints.flatMap((hint) => hint.places.map(() => hint.use))) {
      total += 1
      if (left.includes(use)) left.splice(left.indexOf(use), 1)
      else wrong += 1
    }
    missed.push(...left.map((use) => `${use} in ${jsx}`))
  }
  return { total, wrong, missed }
}
