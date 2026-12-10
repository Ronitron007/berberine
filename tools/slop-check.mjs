#!/usr/bin/env node
/**
 * Ratcheted Tier-1 slop gate for berberine product code (`berberine/`, `apps/desktop/src/berberine-*.ts`),
 * desktop berberine specs (`apps/desktop/tests/berberine-*.ts`), and check scripts (`tools/`).
 *
 * Enforces R1-R8 against `tools/slop-baseline.json`:
 *   R1  Scoped oxlint across product code, widget templates/seeds, desktop specs, and tools/*.mjs
 *   R2  File size (<=400 lines) and function size (<=80 lines) ceilings; existing monoliths locked at net-zero growth
 *   R3  jscpd cross-file duplication ceilings for product code and tools/*.mjs
 *   R4  Type escapes (`as any`, `as unknown`, `@ts-ignore`/`@ts-expect-error`) and unannotated silent catches
 *   R5  Module-level mutable singletons in `berberine/<pkg>/src/` and test reflection/global backdoors
 *   R6  Cross-package dynamic-import test hacks in `apps/desktop/tests/`
 *   R7  `CLAUDE.md` byte size and max single-line length budget (target <=20 KB, <=300 chars/line)
 *   R8  Inline `data:text/html` UI freeze in product code
 *
 * Usage:
 *   node tools/slop-check.mjs                    # verify against tools/slop-baseline.json (exit 0 or 1)
 *   node tools/slop-check.mjs --ratchet          # shrink baseline values downward only; fails on regressions
 *   node tools/slop-check.mjs --write-baseline   # write fresh baseline (initial setup only)
 *   node tools/slop-check.mjs --root <dir>       # run against another repository root (for unit tests)
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_ROOT = fileURLToPath(new URL('../', import.meta.url))
const SKIP_DIRS = new Set(['node_modules', 'lib', 'dist', '.desktop-build'])
const MAX_FILE_LINES = 400
const MAX_FN_LINES = 80
const CLAUDE_TARGET_BYTES = 20_000
const CLAUDE_TARGET_LINE_CHARS = 300

const TYPE_ESCAPE_RE = new RegExp(`\\b${'as'}\\s+(?:any|unknown)\\b|@ts-(?:ignore|expect-error|nocheck)`, 'g')
const SILENT_CATCH_RE = /\.catch\(\s*\(\s*\)\s*=>\s*(?:\{\s*\}|undefined|null|false)\s*\)|\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g
const IGNORE_TAG_RE = /\/\/\s*ignore-error:\s*\S/
const SINGLETON_RE = /^(?:let\s+[A-Za-z_$]|const\s+[A-Za-z0-9_$]+\s*=\s*new\s+(?:Map|Set|WeakMap|WeakSet)\s*\()/
const BACKDOOR_RE = new RegExp(`Runtime\\.${'queryObjects'}|\\b(?:window|globalThis)\\.__(?:dw|brne|berberine)\\w*`, 'g')
const CROSS_IMPORT_RE = /\.\.\/berberine\//
const INLINE_HTML_RE = new RegExp(`${'data:text'}/html`, 'g')
const FN_DECL_RE = /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/

const toPosix = (p) => p.split('\\').join('/')
const isTestFile = (rel) => /\.(?:spec|test)\.[a-z]+$/u.test(rel)
const isCommentLine = (line) => {
  const trimmed = line.trim()
  return trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')
}

function parseArgs(argv) {
  const opts = { root: DEFAULT_ROOT, ratchet: false, writeBaseline: false, skipLint: false, skipDup: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--ratchet') opts.ratchet = true
    else if (arg === '--write-baseline') opts.writeBaseline = true
    else if (arg === '--skip-lint') opts.skipLint = true
    else if (arg === '--skip-dup') opts.skipDup = true
    else if (arg === '--root' && argv[i + 1]) opts.root = resolve(argv[++i])
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return opts
}

/** Resolve a binary from `<root>/node_modules/.bin`, falling back to the script's repo or main git worktree. */
function resolveBin(root, name) {
  const candidates = [root, DEFAULT_ROOT, process.cwd()]
  for (const base of candidates) {
    const direct = join(base, 'node_modules', '.bin', name)
    if (existsSync(direct)) return direct
    try {
      const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      const shared = join(dirname(resolve(base, common)), 'node_modules', '.bin', name)
      if (existsSync(shared)) return shared
    } catch (error) {
      if (error && typeof error === 'object' && 'status' in error) continue
      throw error
    }
  }
  return undefined
}

function walkFiles(dir, exts, out = []) {
  if (!existsSync(dir)) return out
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue
    const full = join(dir, ent.name)
    if (ent.isDirectory()) walkFiles(full, exts, out)
    else if (exts.some((ext) => ent.name.endsWith(ext))) out.push(full)
  }
  return out
}

function collectScope(root) {
  const product = [
    ...walkFiles(join(root, 'berberine'), ['.ts', '.tsx', '.js', '.mjs']),
    ...readdirList(join(root, 'apps', 'desktop', 'src'), (f) => (f.startsWith('berberine-') || f === 'preload-widget-bar.ts') && f.endsWith('.ts')),
  ].sort()
  const tests = readdirList(join(root, 'apps', 'desktop', 'tests'), (f) => f.startsWith('berberine-') && f.endsWith('.ts')).sort()
  const tools = walkFiles(join(root, 'tools'), ['.mjs', '.js']).filter((f) => !f.endsWith('.test.mjs')).sort()
  return { product, tests, tools, all: [...product, ...tests, ...tools] }
}

function readdirList(dir, predicate) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter(predicate).map((name) => join(dir, name))
}

/** Find functions exceeding `MAX_FN_LINES` using brace-depth tracking. */
function measureLongFunctions(rel, lines) {
  const found = {}
  if (isTestFile(rel)) return found
  for (let i = 0; i < lines.length; i++) {
    const match = FN_DECL_RE.exec(lines[i])
    if (!match) continue
    let depth = 0
    let started = false
    let end = i
    for (let j = i; j < lines.length; j++) {
      for (const ch of lines[j]) {
        if (ch === '{') { depth++; started = true }
        else if (ch === '}') depth--
      }
      if (started && depth <= 0) { end = j; break }
    }
    const len = end - i + 1
    if (len > MAX_FN_LINES) {
      const key = `${rel}::${match[1]}`
      found[key] = Math.max(found[key] ?? 0, len)
    }
  }
  return found
}

function countLineMatches(lines, re, skipTag = null) {
  let total = 0
  const hits = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (isCommentLine(line)) continue
    if (skipTag && skipTag.test(line)) continue
    const code = line.replace(/\/\/.*$/u, '')
    const matches = code.match(re)
    if (matches && matches.length > 0) {
      total += matches.length
      hits.push(i + 1)
    }
  }
  return { total, hits }
}

function scanStaticMetrics(root, scope) {
  const fileLines = {}
  const fnLines = {}
  const typeEscapes = {}
  const silentCatches = {}
  const singletons = {}
  const testBackdoors = {}
  const crossPackageImports = {}
  const inlineHtml = {}
  const hitLines = {}

  const record = (bucket, key, rel, res) => {
    if (res.total > 0) {
      bucket[rel] = res.total
      hitLines[`${key}:${rel}`] = res.hits
    }
  }

  for (const full of scope.all) {
    const rel = toPosix(relative(root, full))
    const text = readFileSync(full, 'utf8')
    const lines = text.split('\n')
    if (lines.length > MAX_FILE_LINES) fileLines[rel] = lines.length
    Object.assign(fnLines, measureLongFunctions(rel, lines))

    record(typeEscapes, 'typeEscapes', rel, countLineMatches(lines, TYPE_ESCAPE_RE))
    record(silentCatches, 'silentCatches', rel, countLineMatches(lines, SILENT_CATCH_RE, IGNORE_TAG_RE))
    record(testBackdoors, 'testBackdoors', rel, countLineMatches(lines, BACKDOOR_RE))

    if (rel.startsWith('berberine/') && rel.includes('/src/') && /\.(?:ts|tsx)$/u.test(rel)) {
      const hits = []
      for (let i = 0; i < lines.length; i++) {
        if (SINGLETON_RE.test(lines[i])) hits.push(i + 1)
      }
      if (hits.length > 0) { singletons[rel] = hits.length; hitLines[`singletons:${rel}`] = hits }
    }
    if (rel.startsWith('apps/desktop/tests/')) {
      record(crossPackageImports, 'crossPackageImports', rel, countLineMatches(lines, CROSS_IMPORT_RE))
    }
    if (rel.startsWith('berberine/') || rel.startsWith('apps/desktop/src/')) {
      record(inlineHtml, 'inlineHtml', rel, countLineMatches(lines, INLINE_HTML_RE))
    }
  }

  const claudeMd = measureClaudeMd(root)
  return {
    metrics: { fileLines, fnLines, typeEscapes, silentCatches, singletons, testBackdoors, crossPackageImports, inlineHtml, claudeMd },
    hitLines,
  }
}

function measureClaudeMd(root) {
  const file = join(root, 'CLAUDE.md')
  if (!existsSync(file)) return { bytes: 0, maxLineChars: 0 }
  const buf = readFileSync(file)
  const lines = buf.toString('utf8').split('\n')
  let maxLineChars = 0
  for (const line of lines) if (line.length > maxLineChars) maxLineChars = line.length
  return { bytes: buf.length, maxLineChars }
}

function runOxlint(root, scope) {
  const bin = resolveBin(root, 'oxlint')
  if (!bin) return ['R1 lint: oxlint binary not found in node_modules/.bin']
  const config = join(root, 'tools', 'slop-oxlint.json')
  if (!existsSync(config)) return [`R1 lint: missing config ${config}`]
  const targets = [
    ...(existsSync(join(root, 'berberine')) ? [join(root, 'berberine')] : []),
    ...scope.product.filter((f) => f.includes('/apps/desktop/src/')),
    ...scope.tests,
    ...(existsSync(join(root, 'tools')) ? [join(root, 'tools')] : []),
  ]
  if (targets.length === 0) return []
  try {
    execFileSync(bin, ['-c', config, ...targets], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return []
  } catch (error) {
    const out = [error.stdout, error.stderr].filter(Boolean).join('\n').trim()
    return [`R1 lint: oxlint failed:\n${out}`]
  }
}

function runJscpdSubset(bin, paths, configObj) {
  if (paths.length === 0) return { clones: 0, duplicatedLines: 0 }
  const dir = mkdtempSync(join(tmpdir(), 'berberine-slop-jscpd-'))
  try {
    const cfgPath = join(dir, 'jscpd.json')
    const outDir = join(dir, 'out')
    writeFileSync(cfgPath, `${JSON.stringify(configObj)}\n`)
    execFileSync(bin, ['--config', cfgPath, '--silent', '--output', outDir, ...paths], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    const reportPath = join(outDir, 'jscpd-report.json')
    if (!existsSync(reportPath)) return { clones: 0, duplicatedLines: 0 }
    const report = JSON.parse(readFileSync(reportPath, 'utf8'))
    const total = report.statistics?.total ?? { clones: 0, duplicatedLines: 0 }
    return { clones: total.clones ?? 0, duplicatedLines: total.duplicatedLines ?? 0 }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function measureDuplication(root) {
  const bin = resolveBin(root, 'jscpd')
  if (!bin) throw new Error('jscpd binary not found in node_modules/.bin')
  const productTargets = [
    ...(existsSync(join(root, 'berberine')) ? [join(root, 'berberine')] : []),
    ...readdirList(join(root, 'apps', 'desktop', 'src'), (f) => f.startsWith('berberine-') && f.endsWith('.ts')),
  ]
  const toolsTargets = existsSync(join(root, 'tools')) ? [join(root, 'tools')] : []
  const base = { minTokens: 60, minLines: 6, mode: 'mild', reporters: ['json'], noColors: true, noTips: true }
  const product = runJscpdSubset(bin, productTargets, {
    ...base,
    format: ['typescript', 'tsx'],
    pattern: '**/*.{ts,tsx}',
    ignore: ['**/node_modules/**', '**/lib/**', '**/dist/**', '**/tests/**', '**/*.spec.*', '**/*.test.*'],
  })
  const tools = runJscpdSubset(bin, toolsTargets, {
    ...base,
    format: ['javascript'],
    pattern: '**/*.{mjs,js}',
    ignore: ['**/node_modules/**', '**/*.test.mjs'],
  })
  return { product, tools }
}

function compareMap(label, hint, current, baseline, defaultLimit, hitLines, keyPrefix) {
  const failures = []
  const improvements = []
  for (const [key, val] of Object.entries(current)) {
    const limit = Object.prototype.hasOwnProperty.call(baseline, key) ? baseline[key] : defaultLimit
    if (val > limit) {
      const lines = hitLines?.[`${keyPrefix}:${key}`]
      const loc = lines && lines.length > 0 ? ` (lines: ${lines.slice(0, 6).join(', ')})` : ''
      failures.push(`${label}: ${key}${loc} has ${val} > limit ${limit}. ${hint}`)
    } else if (Object.prototype.hasOwnProperty.call(baseline, key) && val < limit) {
      improvements.push(`${label}: ${key} dropped ${limit} -> ${val}`)
    }
  }
  for (const key of Object.keys(baseline)) {
    if (!Object.prototype.hasOwnProperty.call(current, key)) improvements.push(`${label}: ${key} cleared (${baseline[key]} -> 0)`)
  }
  return { failures, improvements }
}

function evaluateAgainstBaseline(current, baseline, hitLines) {
  const failures = []
  const improvements = []
  const add = (res) => { failures.push(...res.failures); improvements.push(...res.improvements) }

  add(compareMap('R2 file-size', `Split or extract so files stay <=${MAX_FILE_LINES} lines (net-zero growth on existing >${MAX_FILE_LINES}L files).`, current.fileLines, baseline.fileLines ?? {}, MAX_FILE_LINES))
  add(compareMap('R2 fn-size', `Extract helpers so functions stay <=${MAX_FN_LINES} lines.`, current.fnLines, baseline.fnLines ?? {}, MAX_FN_LINES))
  add(compareMap('R4 type-escapes', 'Remove type escape (any/unknown cast or ts-comment); use typed helpers or validation.', current.typeEscapes, baseline.typeEscapes ?? {}, 0, hitLines, 'typeEscapes'))
  add(compareMap('R4 silent-catches', 'Handle error explicitly or tag with `// ignore-error: <reason>`.', current.silentCatches, baseline.silentCatches ?? {}, 0, hitLines, 'silentCatches'))
  add(compareMap('R5 singletons', 'Move module-level mutable state into a Cordis service or ctx.effect() scope.', current.singletons, baseline.singletons ?? {}, 0, hitLines, 'singletons'))
  add(compareMap('R5 test-backdoors', 'Test through public IPC/HTTP/MCP/DOM contracts instead of private reflection or window.__* globals.', current.testBackdoors, baseline.testBackdoors ?? {}, 0, hitLines, 'testBackdoors'))
  add(compareMap('R6 cross-package-test', 'Move this test into the package it tests and import statically.', current.crossPackageImports, baseline.crossPackageImports ?? {}, 0, hitLines, 'crossPackageImports'))
  add(compareMap('R8 inline-html', 'Do not add new inline `data:text/html` UI strings in TS; bundle real assets.', current.inlineHtml, baseline.inlineHtml ?? {}, 0, hitLines, 'inlineHtml'))

  const bClaude = baseline.claudeMd ?? { bytes: CLAUDE_TARGET_BYTES, maxLineChars: CLAUDE_TARGET_LINE_CHARS }
  if (current.claudeMd.bytes > bClaude.bytes) {
    failures.push(`R7 claude-md-budget: CLAUDE.md grew to ${current.claudeMd.bytes} bytes > limit ${bClaude.bytes} (target <=${CLAUDE_TARGET_BYTES}). Link docs instead of appending prose.`)
  } else if (current.claudeMd.bytes < bClaude.bytes) improvements.push(`R7 claude-md bytes: ${bClaude.bytes} -> ${current.claudeMd.bytes}`)
  if (current.claudeMd.maxLineChars > bClaude.maxLineChars) {
    failures.push(`R7 claude-md-budget: CLAUDE.md max line is ${current.claudeMd.maxLineChars} chars > limit ${bClaude.maxLineChars} (target <=${CLAUDE_TARGET_LINE_CHARS}).`)
  } else if (current.claudeMd.maxLineChars < bClaude.maxLineChars) improvements.push(`R7 claude-md maxLineChars: ${bClaude.maxLineChars} -> ${current.claudeMd.maxLineChars}`)

  if (current.duplication && baseline.duplication) {
    for (const [scopeName, key] of [['product', 'duplicatedLines'], ['product', 'clones'], ['tools', 'duplicatedLines'], ['tools', 'clones']]) {
      const cur = current.duplication[scopeName][key]
      const lim = baseline.duplication[scopeName][key]
      if (cur > lim) failures.push(`R3 duplication (${scopeName}.${key}): ${cur} > limit ${lim}. Extract shared helper (e.g. tools/lib/).`)
      else if (cur < lim) improvements.push(`R3 duplication (${scopeName}.${key}): ${lim} -> ${cur}`)
    }
  }
  return { failures, improvements }
}

function buildRatchetedBaseline(current, previous) {
  const shrinkMap = (cur, prev) => {
    const next = {}
    for (const key of Object.keys(cur).sort()) {
      const val = Object.prototype.hasOwnProperty.call(prev, key) ? Math.min(cur[key], prev[key]) : cur[key]
      if (val > 0) next[key] = val
    }
    return next
  }
  const prev = previous ?? {}
  return {
    schemaVersion: 1,
    limits: { maxFileLines: MAX_FILE_LINES, maxFnLines: MAX_FN_LINES, claudeTargetBytes: CLAUDE_TARGET_BYTES, claudeTargetLineChars: CLAUDE_TARGET_LINE_CHARS },
    fileLines: shrinkMap(current.fileLines, prev.fileLines ?? {}),
    fnLines: shrinkMap(current.fnLines, prev.fnLines ?? {}),
    duplication: current.duplication ?? prev.duplication ?? { product: { clones: 0, duplicatedLines: 0 }, tools: { clones: 0, duplicatedLines: 0 } },
    typeEscapes: shrinkMap(current.typeEscapes, prev.typeEscapes ?? {}),
    silentCatches: shrinkMap(current.silentCatches, prev.silentCatches ?? {}),
    singletons: shrinkMap(current.singletons, prev.singletons ?? {}),
    testBackdoors: shrinkMap(current.testBackdoors, prev.testBackdoors ?? {}),
    crossPackageImports: shrinkMap(current.crossPackageImports, prev.crossPackageImports ?? {}),
    inlineHtml: shrinkMap(current.inlineHtml, prev.inlineHtml ?? {}),
    claudeMd: {
      bytes: Math.min(current.claudeMd.bytes, prev.claudeMd?.bytes ?? current.claudeMd.bytes),
      maxLineChars: Math.min(current.claudeMd.maxLineChars, prev.claudeMd?.maxLineChars ?? current.claudeMd.maxLineChars),
    },
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const scope = collectScope(opts.root)
  const baselinePath = join(opts.root, 'tools', 'slop-baseline.json')

  const lintFailures = opts.skipLint ? [] : runOxlint(opts.root, scope)
  const { metrics, hitLines } = scanStaticMetrics(opts.root, scope)
  if (!opts.skipDup) metrics.duplication = measureDuplication(opts.root)

  if (opts.writeBaseline) {
    const fresh = buildRatchetedBaseline(metrics, null)
    writeFileSync(baselinePath, `${JSON.stringify(fresh, null, 2)}\n`)
    console.log(`slop-check: wrote baseline to ${toPosix(relative(opts.root, baselinePath))} (${scope.all.length} files scanned)`)
    if (lintFailures.length > 0) { console.error(lintFailures.join('\n')); process.exit(1) }
    return
  }

  if (!existsSync(baselinePath)) {
    console.error(`slop-check: missing baseline ${baselinePath}. Run with --write-baseline to initialize.`)
    process.exit(1)
  }
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  const { failures, improvements } = evaluateAgainstBaseline(metrics, baseline, hitLines)
  const allFailures = [...lintFailures, ...failures]

  if (allFailures.length > 0) {
    console.error(`slop-check: FAIL (${allFailures.length} violation${allFailures.length === 1 ? '' : 's'}):`)
    for (const line of allFailures) console.error(`  - ${line}`)
    process.exit(1)
  }

  if (opts.ratchet && improvements.length > 0) {
    const tightened = buildRatchetedBaseline(metrics, baseline)
    writeFileSync(baselinePath, `${JSON.stringify(tightened, null, 2)}\n`)
    console.log(`slop-check: ratcheted baseline down (${improvements.length} improvement${improvements.length === 1 ? '' : 's'})`)
  } else if (improvements.length > 0) {
    console.log(`slop-check: PASS (${scope.all.length} files; ${improvements.length} baseline ratchet improvement${improvements.length === 1 ? '' : 's'} available via --ratchet)`)
  } else {
    console.log(`slop-check: PASS (${scope.all.length} files, 0 violations)`)
  }
}

main()
