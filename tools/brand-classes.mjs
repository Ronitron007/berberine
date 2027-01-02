#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { MAIN_FILES, mainFindings } from './brand-classes-main.mjs'
import { ARRANGEMENTS } from '../berberine/shell/src/skin/arrange.ts'
import { MATERIALS } from '../berberine/shell/src/skin/contract.ts'
import { surfaceFindings } from './brand-classes-surface.mjs'
import { buildStaged, stageWith } from './fixtures/chart-page.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SHELL = join(ROOT, 'berberine/shell')
const TEMPLATE = join(ROOT, 'berberine/mcp/widget/template')
const ts = createRequire(join(ROOT, 'package.json'))('typescript')
const postcss = createRequire(createRequire(join(SHELL, 'package.json')).resolve('vite'))('postcss')

const [SKIN_SOURCE, TOKEN_SHEET] = [join(SHELL, 'src/skins.tokens.json'), join(SHELL, 'src/berberine-tokens.css')]
const SCAN_FOLDERS = ['ui', 'components', 'program', 'main-widget', 'setup', 'dock'].map((name) => `berberine/shell/src/${name}`).concat('berberine/widget-kit/src')
const NON_COLOUR = new Set(['--dsw-font-family', '--ds-font-family-code', '--bb-radius-knob'])
const MASK = /^(-webkit-)?mask(-image|-box-image)?$/
const NAMED = new Set((
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon ' +
  'darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon ' +
  'lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen ' +
  'mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell ' +
  'sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '))
const HEX = /(?:^|[^\w&-])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![\w-])/
const FUNC = /(?:^|[^\w&-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/
const COLOUR_ATTRS = /^(fill|stroke|color|stopColor|floodColor|lightingColor)$/
const COLOUR_KEYS = /^(color|background|backgroundColor|border\w*Color|outlineColor|fill|stroke|caretColor|accentColor|textDecorationColor|boxShadow|textShadow)$/
const COLOUR_UTILITY = '(?:bg|text|border(?:-[xytrblse])?|outline|fill|stroke|ring|ring-offset|from|via|to|decoration|divide|placeholder|caret|accent|shadow|inset-shadow|inset-ring)'
const TAILWIND_HUE = '(?:black|white|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|mauve|olive|mist|taupe)-\\d+)'
const OPACITY = '(?:/(?:[\\d.]+|\\[[^\\]]*\\]|\\([^)]*\\)))?'
const TAILWIND_COLOUR = new RegExp(`^${COLOUR_UTILITY}-${TAILWIND_HUE}${OPACITY}$`)
const TAILWIND_VAR = new RegExp(`^--color-${TAILWIND_HUE}$`)
const DARK_SELECTOR = /(?:^|[^\w-])\.dark(?![\w-])/
const DARK_THEME = /data-ds-dark-theme|dsDarkTheme/
const CORE_END = '/* brne-core:end */'

const MARKERS = new Map([
  ...Object.entries(MATERIALS).filter(([, { of }]) => of !== undefined).map(([name, { of }]) => [`brne-${name}`, `a look that a skin can give apart from ${of}`]),
  ...Object.entries(ARRANGEMENTS).filter(([, { forms, on, own }]) => on === undefined && forms[own].length === 0).map(([name, { about }]) => [`brne-${name}`, `a skin can pick another form for ${about}`]),
  ['brne-group', 'a row of controls. The focus mark of one lies over the next one.'],
  ['brne-over', 'the fill of a plate over text, for a skin with a see-through plate.'],
  ['peer', 'Tailwind marker for `peer-*` variants; it has no rule of its own.'],
  ['group', 'Tailwind marker for `group-*` variants; it has no rule of its own.'],
])
const FIXED_COLOUR = /^(?:a fixed colour value|the (?:fixed|named) colour)\b/
const OWN_COLOURS = new Map([
  ['berberine/shell/src/setup/previews.tsx', { count: 17, why: 'drawings of four widgets; a picture keeps its colours in each skin' }],
  ['berberine/shell/src/ui/image-upload/read.ts', { count: 1, why: 'the white ground of an image that becomes a JPEG' }],
  ['berberine/shell/src/slot/slot.css', { count: 13, why: 'a known gap; no skin sets these colours yet' }],
])
const PARTS = ['alert', 'badge', 'button', 'card', 'chart', 'checkbox', 'combobox', 'dialog', 'input', 'popover', 'progress',
  'select', 'slider', 'switch', 'tabs']
const FOCUSABLE = ['badge', 'button', 'checkbox', 'combobox', 'dialog', 'input', 'select', 'slider', 'switch', 'tabs']
const ROUND = new Map([
  ['switch', 'the track and the knob of the brand switch are round (storybook .sw).'],
  ['slider', 'the thumb of the brand slider is round (storybook .slider .thumb).'], ['status-dot', 'it is a dot of 8 points.'],
])
const FORBIDDEN = [
  [/^shadow-(?!none$)/, 'depth comes from a brne-* utility of src/glass.css'],
  [/^ring-/, 'the focus mark is outline-focus, not a ring'],
]
const CLASS_CALLS = new Set(['cva', 'clsx', 'cn'])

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

function isClassString(node, root) {
  for (let child = node, parent = node.parent; child !== root && parent !== undefined; child = parent, parent = parent.parent) {
    if (ts.isCallExpression(parent) && parent.arguments.includes(child) && !CLASS_CALLS.has(parent.expression.getText())) return false
    if (ts.isBinaryExpression(parent) && ![ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(parent.operatorToken.kind)) return false
    if (ts.isPropertyAssignment(parent) && parent.name === child) return false
    if (ts.isPropertyAssignment(parent) && parent.name.getText() === 'defaultVariants') return false
    if (ts.isElementAccessExpression(parent) && parent.argumentExpression === child) return false
    if (ts.isConditionalExpression(parent) && parent.condition === child) return false
  }
  return true
}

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
  const missing = [...classes].filter(([name]) => !MARKERS.has(name.split('/')[0]) && !defined.has(name))
  console.log(`${build}: ${String(classes.size)} classes, ${String(defined.size)} classes in the CSS`)
  check(`${build}: each class gives a CSS rule`, missing.length === 0, missing.map(([name, files]) => `${name} (${[...files].join(', ')})`).join('; '))
}

function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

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

export function skinNames(source = SKIN_SOURCE) {
  const data = JSON.parse(readFileSync(source, 'utf8'))
  const keys = (group) => Object.keys(group ?? {}).filter((key) => !key.startsWith('$')).map((key) => `--${key}`)
  const skins = Object.entries(data.skin ?? {}).filter(([key]) => !key.startsWith('$')).map(([, group]) => new Set(keys(group)))
  const tokens = new Set(skins.length === 0 ? [] : [...skins[0]].filter((name) => skins.every((skin) => skin.has(name))))
  return { palette: new Set(keys(data.palette)), shared: new Set([...keys(data.shared?.root), ...keys(data.shared?.body)]), tokens }
}

function readFindings(text, names) {
  const out = []
  for (const match of text.matchAll(/\(\s*(--[\w-]+)/g)) {
    const name = match[1]
    if (names.palette.has(name)) out.push(`reads the palette entry ${name}; read a skin token`)
    else if (TAILWIND_VAR.test(name)) out.push(`reads the Tailwind palette variable ${name}; read a skin token`)
    else if (/^--(bb|dsw|ds)-/.test(name) && !names.tokens.has(name) && !names.shared.has(name) && !NON_COLOUR.has(name)) {
      out.push(`reads ${name}, which has no value in each skin; read a skin token`)
    }
  }
  return out
}

function colourContext(node) {
  const parent = ts.isJsxExpression(node.parent) ? node.parent.parent : node.parent
  if (ts.isJsxAttribute(parent)) return COLOUR_ATTRS.test(parent.name.getText())
  return ts.isPropertyAssignment(parent) && parent.initializer === node && COLOUR_KEYS.test(parent.name.getText().replace(/['"]/g, ''))
}

function stringFindings(text, names, context = false) {
  const out = []
  const colour = context || text.includes('color-mix(')
  if (HEX.test(text) && /^#[0-9a-fA-F]+$/.test(text.trim()) && text.trim() !== '#00000000') out.push(`the fixed colour ${text.trim()}; read a skin token`)
  for (const token of text.split(/\s+/)) {
    if (token === '') continue
    out.push(...classFindings(token, names))
    const value = utilityOf(token)
    if (FUNC.test(value) || (HEX.test(value) && (colour || value.includes('[')))) out.push(`the fixed colour ${token}; read a skin token`)
    if (colour && NAMED.has(token.replace(/[,;]$/, '').toLowerCase())) out.push(`the named colour ${token} in a colour value; read a skin token`)
    const named = (/\[([^\]]*)\]/.exec(value)?.[1].replace(/--[\w-]+/g, '').match(/[a-zA-Z]+/g) ?? []).find((word) => NAMED.has(word.toLowerCase()))
    if (named !== undefined) out.push(`the named colour ${named} in ${token}; read a skin token`)
    out.push(...readFindings(value, names))
  }
  if (DARK_SELECTOR.test(text)) out.push(`a .dark selector in ${JSON.stringify(text.slice(0, 120))}; the skin follows prefers-color-scheme`)
  if (DARK_THEME.test(text)) out.push('reads data-ds-dark-theme; the skin follows prefers-color-scheme')
  return out
}

function classFindings(token, names) {
  const out = []
  const name = utilityOf(token).replace(/^!/, '').replace(/!$/, '')
  if (/(^|:)dark:/.test(token.slice(0, token.length - utilityOf(token).length))) out.push(`the dark: class ${token}; the skin map gives the value of each skin`)
  if (new RegExp(`^text-destructive${OPACITY}$`).test(name)) out.push(`the class ${token}: text-destructive is the error fill; write text-destructive-text`)
  if (TAILWIND_COLOUR.test(name)) out.push(`the Tailwind colour class ${token}; use a class of a skin token`)
  const palette = [...names.palette].map((entry) => entry.slice('--bb-'.length)).sort((a, b) => b.length - a.length)
  const brand = new RegExp(`^${COLOUR_UTILITY}-(?:${palette.map((entry) => entry.replace(/[-]/g, '\\-')).join('|')})${OPACITY}$`)
  if (palette.length > 0 && brand.test(name)) out.push(`the palette class ${token}; use a class of a skin token`)
  return out
}

function partFindings(file, names) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out = [], main = MAIN_FILES.includes(relative(ROOT, file))
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push(...stringFindings(node.text, names, colourContext(node)), ...(main ? mainFindings(node, node.text, ts, NAMED) : []))
    else if (ts.isTemplateExpression(node)) {
      const text = node.head.text + node.templateSpans.map((span) => (ts.isStringLiteral(span.expression) ? span.expression.text : ' ') + span.literal.text).join('')
      out.push(...stringFindings(text, names, colourContext(node)), ...(main ? mainFindings(node, text, ts, NAMED) : []))
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return out
}

function sheetFindings(file, names) {
  const text = readFileSync(file, 'utf8')
  const [begin, end] = [text.indexOf('/* brne-core:begin'), text.indexOf(CORE_END)]
  const root = postcss.parse(begin === -1 || end < begin ? text : text.slice(0, begin) + text.slice(end + CORE_END.length), { from: file })
  const out = []
  root.walkAtRules((rule) => {
    if (rule.name === 'custom-variant' && /^dark\b/.test(rule.params.trim())) out.push(`@custom-variant ${rule.params.trim()}; the skin follows prefers-color-scheme`)
    if (DARK_THEME.test(rule.params)) out.push(`@${rule.name} ${rule.params.trim()} reads data-ds-dark-theme`)
  })
  root.walkRules((rule) => {
    if (DARK_SELECTOR.test(rule.selector)) out.push(`the .dark selector ${rule.selector}; the skin follows prefers-color-scheme`)
    if (DARK_THEME.test(rule.selector)) out.push(`the selector ${rule.selector} reads data-ds-dark-theme; the skin follows prefers-color-scheme`)
  })
  root.walkDecls((decl) => {
    const where = `${decl.prop}: ${decl.value}`.slice(0, 160)
    out.push(...readFindings(decl.value, names).map((finding) => `${finding} (${where})`))
    if (MASK.test(decl.prop)) return
    if (HEX.test(decl.value) || FUNC.test(decl.value)) out.push(`a fixed colour value; read a skin token (${where})`)
    const named = (decl.value.replace(/var\([^)]*\)/g, '').match(/(?<![\w-])[a-zA-Z]+(?![\w-])/g) ?? []).find((word) => NAMED.has(word.toLowerCase()))
    if (named !== undefined) out.push(`the named colour ${named}; read a skin token (${where})`)
  })
  return out
}

function wordsOf(file) {
  const words = new Set()
  const visit = (node) => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) for (const word of node.text.split(/\s+/)) words.add(word)
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX))
  return [...words]
}

function checkSurfaces() {
  const src = join(SHELL, 'src')
  const files = ['ui', 'components', 'program'].flatMap((folder) => filesOf(join(src, folder), (name) => /\.tsx?$/.test(name)))
  const broken = surfaceFindings(new Map(files.map((file) => [relative(src, file), wordsOf(file)])), utilityOf)
  check('src/ui, src/components, and src/program: each surface is a material (materials.level)', broken.length === 0, broken.join('\n  '))
}

export function scanSkins(files, names = skinNames()) {
  return files.filter((file) => file !== SKIN_SOURCE && file !== TOKEN_SHEET).flatMap((file) => {
    const own = file.endsWith('.css') ? sheetFindings(file, names) : /\.tsx?$/.test(file) ? partFindings(file, names) : []
    return [...new Set(own)].map((finding) => ({ file: relative(ROOT, file), finding }))
  })
}

export function skinScanFiles() {
  const parts = SCAN_FOLDERS.flatMap((folder) => filesOf(join(ROOT, folder), (name) => /\.(tsx?|css)$/.test(name)))
  const sheets = [join(SHELL, 'page.css'), ...filesOf(join(SHELL, 'src'), (name) => name.endsWith('.css'))]
  return [...new Set([...parts, ...sheets, ...MAIN_FILES.map((file) => join(ROOT, file))])].filter((file) => file !== TOKEN_SHEET).sort()
}

function openFindings(findings) {
  const settled = new Set()
  for (const [file, { count, why }] of OWN_COLOURS) {
    const found = findings.filter((entry) => entry.file === file && FIXED_COLOUR.test(entry.finding)).length
    console.log(`OWN COLOURS ${file}: ${String(found)} of ${String(count)} (${why})`)
    if (found === count) settled.add(file)
    else if (found < count) findings.push({ file, finding: `${String(found)} fixed colours, and OWN_COLOURS says ${String(count)}; write the new count` })
  }
  return findings.filter(({ file, finding }) => !(settled.has(file) && FIXED_COLOUR.test(finding)))
}

async function main() {
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-brand-classes-')))
try {
  const findings = openFindings(scanSkins(skinScanFiles()))
  check('the skin scan: each part and each sheet reads skin tokens only (skins.rule)', findings.length === 0,
    findings.map(({ file, finding }) => `${file}: ${finding}`).join('\n  '))
  checkSurfaces()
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
  const kit = join(ROOT, 'berberine/widget-kit')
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
      '@berberine/widget-kit': realpathSync(kit),
      '@berberine/shell': realpathSync(SHELL),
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
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
