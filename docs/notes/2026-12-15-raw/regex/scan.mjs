// One-off inventory scanner. Finds every place a regular expression is created in JS/TS source
// by walking the TypeScript syntax tree. No text matching on source code.
import { createRequire } from 'node:module'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, extname, basename } from 'node:path'
const require = createRequire(import.meta.url)
const ts = require('typescript')

const root = process.argv[2]
const out = process.argv[3]
const EXTS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const SKIP = new Set(['node_modules', '.git', 'lib', 'dist', '.desktop-build'])

function walk(dir, acc) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(ent.name)) continue
    const full = join(dir, ent.name)
    if (ent.isDirectory()) walk(full, acc)
    else if (ent.isFile() && EXTS.has(extname(ent.name))) acc.push(full)
  }
  return acc
}

function isRegExpCtor(node) {
  if (!(ts.isNewExpression(node) || ts.isCallExpression(node))) return false
  const callee = node.expression
  if (ts.isIdentifier(callee)) return callee.text === 'RegExp'
  // globalThis.RegExp / window.RegExp
  return ts.isPropertyAccessExpression(callee) && callee.name.text === 'RegExp'
}

// Describe how the regex is used: the method it is passed to or called on, or the name it is stored under.
function usage(node) {
  let p = node.parent
  while (p && (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isNonNullExpression(p))) p = p.parent
  if (!p) return 'other'
  if (ts.isPropertyAccessExpression(p) && p.expression === node) return `regex.${p.name.text}()`
  if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
    const c = p.expression
    if (ts.isPropertyAccessExpression(c)) return `.${c.name.text}(regex)`
    if (ts.isIdentifier(c)) return `${c.text}(regex)`
    return 'call(regex)'
  }
  if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return `const ${p.name.text}`
  if (ts.isPropertyAssignment(p)) return `property ${p.name.getText()}`
  if (ts.isArrayLiteralExpression(p)) return 'array item'
  if (ts.isPropertyDeclaration(p)) return `field ${p.name.getText()}`
  return ts.SyntaxKind[p.kind]
}

const files = walk(root, [])
const rows = []
let parsed = 0
const t0 = Date.now()
for (const full of files) {
  const rel = relative(root, full).split('\\').join('/')
  let text
  try { text = readFileSync(full, 'utf8') } catch { continue }
  const sf = ts.createSourceFile(basename(full), text, ts.ScriptTarget.Latest, true)
  parsed++
  const visit = (node) => {
    let kind = null
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) kind = 'literal'
    else if (isRegExpCtor(node)) kind = ts.isNewExpression(node) ? 'new RegExp' : 'RegExp()'
    if (kind) {
      const { line, character } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
      rows.push({ file: rel, line: line + 1, col: character + 1, kind, use: usage(node), text: node.getText(sf).slice(0, 300) })
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}
writeFileSync(out, JSON.stringify({ root, files: parsed, ms: Date.now() - t0, rows }, null, 0))
console.log(`files parsed: ${parsed}, regex sites: ${rows.length}, ms: ${Date.now() - t0}`)
