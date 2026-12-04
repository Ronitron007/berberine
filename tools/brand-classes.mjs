#!/usr/bin/env node
/**
 * The class check of the brand look (PR #244, finding `undefined_palette_classes`). Each class that a part of
 * `deepwidgets/shell/src/ui` or a file of `deepwidgets/shell/src/main-widget` writes must give at least one CSS rule.
 * A class that Tailwind can not resolve, such as `bg-hive` with no `--color-hive` in the theme, gives no rule and no
 * build error. Thus a part loses its look with no warning, and this check finds it.
 * - The classes: each string in a `className` attribute or property, and each string argument of `cva`, `clsx`, and
 *   `cn`, read with the TypeScript parser. A string that a call of another function takes, or that a comparison takes,
 *   is not a class.
 * - The rules: the CSS of two real builds, each with its real Vite config, as tools/ui-sdk-load.mjs builds them. The
 *   shell build (`src/styles.css`) must have each class of `src/ui` and of `src/main-widget`. A page build of the page
 *   template (`page.css`) must have each class of `src/ui`, because an agent page imports the parts.
 *   The values of `defaultVariants` of `cva` are variant names, not classes.
 * - `MARKERS` lists the classes that give no rule by design, each with its reason.
 * - The brand rules (docs/brand/README.md, spec `design.tokens`) for each part of `src/ui`: no shadow class, because the
 *   depth comes from the `brne-*` utilities of `src/glass.css`; no `ring-*` focus, because the focus mark is
 *   `outline-focus`; no Tailwind colour outside the palette and the token map, such as `bg-black` or `text-white`; no
 *   `rounded-full` outside `ROUND`. Each control in `FOCUSABLE` must write `outline-focus`, and each part in `PARTS`
 *   must be in the scan.
 * Prints `brand-classes: pass` and exits 0 only when each class has a rule. Needs `build:artifacts` and the shell build
 * (`build:web`) first, as `page.css` imports the token sheets of `dist/tokens`. It starts no host and needs no network.
 * It writes only in a new folder in $TMPDIR, and removes that folder at the end.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { buildStaged, stageWith } from './fixtures/chart-page.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SHELL = join(ROOT, 'deepwidgets/shell')
const TEMPLATE = join(ROOT, 'deepwidgets/mcp/widget/template')
const ts = createRequire(join(ROOT, 'package.json'))('typescript')

/** Classes that give no CSS rule by design. */
const MARKERS = new Map([
  ['peer', 'Tailwind marker for `peer-*` variants; it has no rule of its own.'],
  ['group', 'Tailwind marker for `group-*` variants; it has no rule of its own.'],
])
/** The parts that must be in the scan of `src/ui`, so a renamed or moved part does not leave the check. */
const PARTS = ['alert', 'badge', 'button', 'card', 'chart', 'checkbox', 'combobox', 'dialog', 'input', 'popover', 'progress',
  'select', 'slider', 'switch', 'tabs']
/** The parts with a control that takes the keyboard focus. Each one must show the brand focus outline. */
const FOCUSABLE = ['badge', 'button', 'checkbox', 'combobox', 'dialog', 'input', 'popover', 'select', 'slider', 'switch', 'tabs']
/** The parts that may write `rounded-full`, with the reason. */
const ROUND = new Map([
  ['switch', 'the track and the knob of the brand switch are round (storybook .sw).'],
  ['slider', 'the thumb of the brand slider is round (storybook .slider .thumb).'],
])
/** Class names, after the variants, that break a brand rule, with the rule. */
const FORBIDDEN = [
  [/^shadow-(?!none$)/, 'depth comes from a brne-* utility of src/glass.css'],
  [/^ring-/, 'the focus mark is outline-focus, not a ring'],
  [/^(bg|text|border|outline|fill|stroke)-(black|white|(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+)(\/\d+)?$/,
    'a colour comes from the palette or the token map'],
]
/** Functions whose string arguments are classes. */
const CLASS_CALLS = new Set(['cva', 'clsx', 'cn'])

const work = realpathSync(await mkdtemp(join(tmpdir(), 'deepwidgets-brand-classes-')))
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 2000)}`}`)
}

function filesOf(dir, test) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...filesOf(path, test))
    else if (test(entry.name)) out.push(path)
  }
  return out
}

/** True when the string `node` is a class: no call of another function and no comparison sits between it and `root`. */
function isClassString(node, root) {
  for (let child = node, parent = node.parent; child !== root && parent !== undefined; child = parent, parent = parent.parent) {
    if (ts.isCallExpression(parent) && parent.arguments.includes(child) && !CLASS_CALLS.has(parent.expression.getText())) return false
    if (ts.isBinaryExpression(parent) && ![ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(parent.operatorToken.kind)) return false
    if (ts.isPropertyAssignment(parent) && parent.name === child) return false
    // The values of `defaultVariants` of `cva` name a variant, not a class.
    if (ts.isPropertyAssignment(parent) && parent.name.getText() === 'defaultVariants') return false
    if (ts.isElementAccessExpression(parent) && parent.argumentExpression === child) return false
    if (ts.isConditionalExpression(parent) && parent.condition === child) return false
  }
  return true
}

/** Each class of the strings under `root`. Tokens next to a `${}` of a template are not whole classes, so they are left. */
function classesUnder(root, add) {
  const visit = (node) => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && isClassString(node, root)) {
      for (const token of node.text.split(/\s+/)) if (token !== '') add(token)
    } else if (ts.isTemplateExpression(node) && isClassString(node, root)) {
      const parts = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)]
      parts.forEach((part, index) => {
        const tokens = part.split(/(\s+)/)
        tokens.forEach((token, at) => {
          const touchesBefore = at === 0 && index > 0
          const touchesAfter = at === tokens.length - 1 && index < parts.length - 1
          if (token.trim() !== '' && !touchesBefore && !touchesAfter) add(token)
        })
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(root)
}

/** Map of each class to the files that write it. */
function classesOf(files) {
  const found = new Map()
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const add = (token) => {
      const where = found.get(token) ?? new Set()
      where.add(relative(ROOT, file))
      found.set(token, where)
    }
    const visit = (node) => {
      if (ts.isJsxAttribute(node) && node.name.getText() === 'className' && node.initializer !== undefined) classesUnder(node.initializer, add)
      else if (ts.isPropertyAssignment(node) && node.name.getText() === 'className') classesUnder(node.initializer, add)
      else if (ts.isCallExpression(node) && CLASS_CALLS.has(node.expression.getText())) {
        for (const arg of node.arguments) classesUnder(arg, add)
        return
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return found
}

/** The class names of each selector of `css`, with each CSS escape undone. */
function selectorClasses(css) {
  const names = new Set()
  for (const match of css.matchAll(/\.((?:\\[0-9a-fA-F]{1,6} ?|\\[^\n0-9a-fA-F]|[A-Za-z0-9_\-\u0080-￿])+)/g)) {
    names.add(match[1].replace(/\\([0-9a-fA-F]{1,6}) ?|\\(.)/g, (_all, hex, char) => hex === undefined ? char : String.fromCodePoint(parseInt(hex, 16))))
  }
  return names
}

function cssOf(dir) {
  return filesOf(dir, (name) => name.endsWith('.css')).map((file) => readFileSync(file, 'utf8')).join('\n')
}

function checkClasses(build, classes, css) {
  const defined = selectorClasses(css)
  const missing = [...classes].filter(([name]) => !MARKERS.has(name) && !defined.has(name))
  console.log(`${build}: ${String(classes.size)} classes, ${String(defined.size)} classes in the CSS`)
  check(`${build}: each class gives a CSS rule`, missing.length === 0, missing.map(([name, files]) => `${name} (${[...files].join(', ')})`).join('; '))
}

function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

/** The class name after its variants: `focus-visible:outline-focus` gives `outline-focus`. */
function utilityOf(token) {
  let depth = 0
  let start = 0
  for (let at = 0; at < token.length; at += 1) {
    if (token[at] === '[') depth += 1
    else if (token[at] === ']') depth -= 1
    else if (token[at] === ':' && depth === 0) start = at + 1
  }
  return token.slice(start)
}

/** The brand rules of each part of `src/ui`. `byPart` maps the name of a part to its classes. */
function checkBrandRules(byPart) {
  const missing = PARTS.filter((part) => !byPart.has(part) || byPart.get(part).size === 0)
  check('src/ui: each part of PARTS is in the scan', missing.length === 0, missing.join(', '))
  const broken = []
  for (const [part, classes] of byPart) {
    for (const token of classes) {
      const name = utilityOf(token)
      for (const [pattern, rule] of FORBIDDEN) if (pattern.test(name)) broken.push(`${part}: ${token} (${rule})`)
      if (name === 'rounded-full' && !ROUND.has(part)) broken.push(`${part}: ${token} (no round shapes beyond the radii of ROUND)`)
    }
  }
  check('src/ui: each class keeps the brand rules', broken.length === 0, broken.join('; '))
  const noFocus = FOCUSABLE.filter((part) => ![...(byPart.get(part) ?? [])].some((token) => utilityOf(token) === 'outline-focus'))
  check('src/ui: each focusable part shows the brand focus outline (outline-focus)', noFocus.length === 0, noFocus.join(', '))
}

try {
  const uiFiles = filesOf(join(SHELL, 'src/ui'), (name) => name.endsWith('.tsx'))
  checkBrandRules(new Map(uiFiles.map((file) => [basename(file, '.tsx'), new Set(classesOf([file]).keys())])))
  const ui = classesOf(uiFiles)
  const panel = classesOf(filesOf(join(SHELL, 'src/main-widget'), (name) => name.endsWith('.tsx')))
  const both = new Map(ui)
  for (const [name, files] of panel) both.set(name, new Set([...(both.get(name) ?? []), ...files]))

  const { build } = await import(pathToFileURL(createRequire(join(SHELL, 'package.json')).resolve('vite')).href)
  const shellOut = join(work, 'shell')
  await build({ root: SHELL, configFile: join(SHELL, 'vite.config.ts'), logLevel: 'warn', build: { outDir: shellOut, emptyOutDir: true } })
  checkClasses('the shell build, src/ui and src/main-widget', both, cssOf(shellOut))

  const staging = join(work, 'template', 'staging')
  mkdirSync(staging, { recursive: true })
  const kit = join(ROOT, 'deepwidgets/widget-kit')
  const lang = folder(kit, '@openuidev/react-lang')
  stageWith(staging, TEMPLATE, {
    extras: {},
    core: {
      'react': folder(kit, 'react'),
      'react-dom': folder(kit, 'react-dom'),
      '@types/react': folder(kit, '@types/react'),
      '@types/react-dom': folder(kit, '@types/react-dom'),
      '@openuidev/react-lang': lang,
      'zod': folder(lang, 'zod'),
      '@deepwidgets/widget-kit': realpathSync(kit),
      '@deepwidgets/shell': realpathSync(SHELL),
    },
  })
  const pageOut = join(work, 'template', 'out')
  await buildStaged(ROOT, staging, pageOut)
  checkClasses('a page build of the page template (page.css), src/ui', ui, cssOf(pageOut))
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
} finally {
  rmSync(work, { recursive: true, force: true })
}
const failed = results.filter((result) => !result.ok)
console.log(failed.length === 0 ? 'brand-classes: pass' : `brand-classes: ${String(failed.length)} of ${String(results.length)} failed`)
process.exit(failed.length === 0 ? 0 : 1)
