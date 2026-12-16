// Scores the detect.mjs rules against hand-labels.jsonl, then a stricter AST pass.
// No regular expressions. The scan uses the TypeScript compiler API. The scores use the dataset fields.
//
// node data/kit-matching-spike/score-rules.mjs <folder of the 12 widgets>
// The folder is the one on origin/spike/installed-widgets (spikes/installed-widgets).

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const widgetsRoot = process.argv[2]
if (widgetsRoot === undefined) throw new Error('usage: node data/kit-matching-spike/score-rules.mjs <widgets folder>')

const KINDS = new Map([
  ['.tsx', ts.ScriptKind.TSX], ['.jsx', ts.ScriptKind.JSX], ['.js', ts.ScriptKind.JSX],
  ['.mjs', ts.ScriptKind.JSX], ['.cjs', ts.ScriptKind.JSX], ['.ts', ts.ScriptKind.TS], ['.mts', ts.ScriptKind.TS],
])

const readJsonl = (name) => readFileSync(join(here, 'data', name), 'utf8').trim().split('\n').filter((line) => line.length > 0).map((line) => JSON.parse(line))
const elements = readJsonl('elements.jsonl')
const labels = readJsonl('hand-labels.jsonl')
const keyOf = (row) => `${row.widget}\t${row.file}\t${row.line}\t${row.tag}`
const elementByKey = new Map(elements.map((row) => [keyOf(row), row]))

function tagText(name) {
  if (ts.isIdentifier(name)) return name.text
  if (ts.isPropertyAccessExpression(name)) return `${tagText(name.expression)}.${name.name.text}`
  return 'this'
}

function literalRole(attributes) {
  for (const property of attributes.properties) {
    if (!ts.isJsxAttribute(property) || !ts.isIdentifier(property.name) || property.name.text !== 'role') continue
    const value = property.initializer
    if (value === undefined) return ''
    if (ts.isStringLiteral(value)) return value.text
    if (ts.isJsxExpression(value) && value.expression !== undefined && ts.isStringLiteralLike(value.expression)) return value.expression.text
    return '(expr)'
  }
  return undefined
}

function sourceFiles(dir) {
  const found = []
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name.endsWith('.d.ts') || !KINDS.has(extname(entry.name))) continue
    const full = join(entry.parentPath, entry.name)
    if (full.split(sep).includes('node_modules') || full.split(sep).includes('vendor')) continue
    found.push(full)
  }
  return found.sort()
}

/** Ancestor roles for each element, from a TypeScript walk of the widget sources. */
function ancestorRoles(root) {
  const found = new Map()
  const perWidget = []
  const widgets = readdirSync(root, { withFileTypes: true }).filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of widgets) {
    const widget = entry.name
    const widgetDir = join(root, widget)
    const started = performance.now()
    let elementsSeen = 0
    for (const file of sourceFiles(widgetDir)) {
      const text = readFileSync(file, 'utf8')
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, KINDS.get(extname(file)))
      const path = relative(widgetDir, file).split(sep).join('/')
      const visit = (node) => {
        if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
          const open = ts.isJsxElement(node) ? node.openingElement : node
          const tag = tagText(open.tagName)
          const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
          const roles = []
          for (let at = node.parent; at !== undefined; at = at.parent) {
            if (!ts.isJsxElement(at)) continue
            const role = literalRole(at.openingElement.attributes)
            if (role !== undefined && role !== '(expr)' && role !== '') roles.push(role)
          }
          found.set(`${widget}\t${path}\t${line}\t${tag}`, roles)
          elementsSeen += 1
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
    }
    perWidget.push({ widget, ms: performance.now() - started, elementsSeen })
  }
  return { found, perWidget }
}

function positive(label) {
  return label !== 'none' && label !== 'member'
}

function refine(element, roles) {
  const inGroup = roles.includes('group') || roles.includes('tablist')
  if (element.role === 'tab') return { part: null, rule: 'role-tab-is-a-member' }
  if (element.tag === 'button' && element.part === 'Button' && inGroup) return { part: null, rule: 'button-inside-group-or-tablist' }
  if (element.tag === 'button' && element.part === 'Button' && element.attrs.includes('data-active')) return { part: null, rule: 'data-active-toggle-segment' }
  if (element.role === 'slider' && element.tag !== 'input') return { part: null, rule: 'slider-role-on-non-input' }
  if (element.part === null && element.role === 'status') return { part: 'Alert', rule: 'role-status-is-alert' }
  return { part: element.part, rule: null }
}

function causeOfFalsePositive(element, roles) {
  if (element.role === 'tab') return 'member button with role=tab, predicted Tabs'
  if (element.tag === 'button' && (roles.includes('group') || roles.includes('tablist'))) return 'button inside a role=group or role=tablist ancestor'
  if (element.tag === 'button' && element.attrs.includes('data-active')) return 'button with data-active, a segment of a hand-made toggle'
  if (element.role === 'slider' && element.tag !== 'input') return 'div with role=slider, a custom knob, not an input'
  if (element.tag === 'button') return 'plain button with no group role and no data-active'
  return `${element.tag} predicted ${element.part ?? 'nothing'}`
}

function causeOfMiss(element) {
  if (element.tag === 'textarea') return 'textarea, and the kit has no textarea part'
  if (element.role === 'group') return 'div with role=group, a hand-made tab row'
  if (element.role === 'status') return 'div with role=status, a hand-made alert'
  return `${element.tag} role=${element.role ?? 'none'} predicted nothing`
}

function score(rows, partFor) {
  let tp = 0
  let fp = 0
  let fn = 0
  let tn = 0
  const falsePositives = []
  const misses = []
  for (const row of rows) {
    const truth = row.label.label
    const part = partFor(row)
    const wanted = positive(truth)
    const predicted = part !== null && part !== undefined
    if (wanted && predicted && part === truth) tp += 1
    else if (wanted && predicted) {
      fp += 1
      fn += 1
      falsePositives.push({ ...row.element, truth, part, kind: 'wrong-part' })
      misses.push({ ...row.element, truth, part })
    } else if (wanted) {
      fn += 1
      misses.push({ ...row.element, truth, part })
    } else if (predicted) {
      fp += 1
      falsePositives.push({ ...row.element, truth, part })
    } else tn += 1
  }
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp)
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn)
  return {
    tp, fp, fn, tn, precision, recall,
    top1OnRealControls: tp / (tp + fn),
    exactMatch: (tp + tn) / rows.length,
    falsePositives, misses,
  }
}

function round(value) {
  return Math.round(value * 10000) / 10000
}

function summarise(result) {
  return {
    tp: result.tp, fp: result.fp, fn: result.fn, tn: result.tn,
    precision: round(result.precision), recall: round(result.recall),
    top1OnRealControls: round(result.top1OnRealControls), exactMatch: round(result.exactMatch),
  }
}

function countBy(items, pick) {
  const counts = {}
  for (const item of items) {
    const key = pick(item)
    counts[key] = (counts[key] ?? 0) + 1
  }
  return counts
}

function warningsByWidget(rows, partFor) {
  const counts = {}
  for (const row of rows) {
    const part = partFor(row)
    if (part === null || part === undefined) continue
    counts[row.widget] = (counts[row.widget] ?? 0) + 1
  }
  return counts
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[mid]
  return (sorted[mid - 1] + sorted[mid]) / 2
}

/** Wall time of detect.mjs on one widget folder, then on all of them. */
function timeDetect(root) {
  const detect = join(here, 'detect.mjs')
  const widgets = readdirSync(root, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort()
  const perWidget = []
  for (const widget of widgets) {
    const dir = mkdtempSync(join(tmpdir(), 'kit-rules-'))
    const out = join(dir, 'out')
    mkdirSync(out)
    symlinkSync(join(root, widget), join(dir, widget))
    const started = performance.now()
    const run = spawnSync(process.execPath, [detect, dir, out], { encoding: 'utf8' })
    const ms = performance.now() - started
    rmSync(dir, { recursive: true, force: true })
    if (run.status !== 0) throw new Error(`detect.mjs failed for ${widget}: ${run.stderr}`)
    perWidget.push({ widget, ms })
  }
  const allDir = mkdtempSync(join(tmpdir(), 'kit-rules-all-'))
  const allOut = join(allDir, 'out')
  mkdirSync(allOut)
  const started = performance.now()
  const all = spawnSync(process.execPath, [detect, root, allOut], { encoding: 'utf8' })
  const totalMs = performance.now() - started
  rmSync(allDir, { recursive: true, force: true })
  if (all.status !== 0) throw new Error(`detect.mjs failed: ${all.stderr}`)
  return { perWidget, totalMs }
}

const walked = ancestorRoles(widgetsRoot)
const joined = []
for (const label of labels) {
  const element = elementByKey.get(keyOf(label))
  if (element === undefined) throw new Error(`hand label has no element: ${keyOf(label)}`)
  const roles = walked.found.get(keyOf(label))
  if (roles === undefined) throw new Error(`hand label has no AST node: ${keyOf(label)}`)
  joined.push({ label, element, roles })
}

const baseline = score(joined, (row) => row.element.part)
const refined = score(joined, (row) => refine(row.element, row.roles).part)
const expected = { tp: 133, fp: 44, fn: 17, tn: 30 }
if (baseline.tp !== expected.tp || baseline.fp !== expected.fp || baseline.fn !== expected.fn || baseline.tn !== expected.tn) {
  throw new Error(`baseline drifted from the audited counts: ${JSON.stringify(summarise(baseline))}`)
}

const falsePositiveBreakdown = countBy(baseline.falsePositives, (item) => causeOfFalsePositive(item, joined.find((row) => row.element === item)?.roles ?? walked.found.get(keyOf(item)) ?? []))
const missBreakdown = countBy(baseline.misses, (item) => causeOfMiss(item))
const dropped = baseline.falsePositives.filter((item) => {
  const roles = walked.found.get(keyOf(item)) ?? []
  return refine(item, roles).part === null
})
const stillFalse = baseline.falsePositives.filter((item) => {
  const roles = walked.found.get(keyOf(item)) ?? []
  return refine(item, roles).part !== null
})

const allForWarnings = elements.map((element) => ({ widget: element.widget, element, roles: walked.found.get(keyOf(element)) ?? [] }))
const beforeWarnings = warningsByWidget(allForWarnings, (row) => row.element.part)
const afterWarnings = warningsByWidget(allForWarnings, (row) => refine(row.element, row.roles).part)
const widgetNames = readdirSync(widgetsRoot, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort()
const blast = widgetNames.map((widget) => ({ widget, before: beforeWarnings[widget] ?? 0, after: afterWarnings[widget] ?? 0 }))
const beforeValues = blast.map((row) => row.before)
const afterValues = blast.map((row) => row.after)

const detectTiming = timeDetect(widgetsRoot)

const results = {
  handLabels: labels.length,
  elements: elements.length,
  baseline: summarise(baseline),
  refined: summarise(refined),
  falsePositiveBreakdown,
  missBreakdown,
  falsePositivesDropped: dropped.length,
  falsePositivesRemaining: stillFalse.length,
  remainingFalsePositives: stillFalse.map((item) => ({ widget: item.widget, file: item.file, line: item.line, tag: item.tag, truth: item.truth, part: item.part, cause: causeOfFalsePositive(item, walked.found.get(keyOf(item)) ?? []) })),
  droppedByRule: countBy(dropped, (item) => refine(item, walked.found.get(keyOf(item)) ?? []).rule ?? 'none'),
  blast,
  blastSummary: {
    before: { min: Math.min(...beforeValues), median: median(beforeValues), max: Math.max(...beforeValues) },
    after: { min: Math.min(...afterValues), median: median(afterValues), max: Math.max(...afterValues) },
  },
  scan: {
    astWalkMs: walked.perWidget,
    detectMs: detectTiming.perWidget,
    detectTotalMs: detectTiming.totalMs,
  },
  warningPayload: {
    code: 'kit-part',
    blocking: false,
    file: 'page/library.tsx',
    line: 208,
    tag: 'button',
    part: 'Button',
    import: '@berberine/shell/ui/button',
    message: 'This button can be the kit Button.',
  },
}

writeFileSync(join(here, 'results-rules.json'), JSON.stringify(results, null, 2) + '\n')
console.log(JSON.stringify({
  baseline: results.baseline,
  refined: results.refined,
  falsePositiveBreakdown: results.falsePositiveBreakdown,
  missBreakdown: results.missBreakdown,
  droppedByRule: results.droppedByRule,
  falsePositivesDropped: results.falsePositivesDropped,
  falsePositivesRemaining: results.falsePositivesRemaining,
  blastSummary: results.blastSummary,
  blast: results.blast,
  detectTotalMs: results.scan.detectTotalMs,
  detectMs: results.scan.detectMs,
  astWalkMs: results.scan.astWalkMs,
}, null, 2))
