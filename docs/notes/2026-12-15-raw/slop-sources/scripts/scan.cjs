// Read-only scan of the installed widgets' own code (vendored libraries left out), using the TypeScript parser.
// Usage: node scan.cjs <widgets dir> <typescript module dir> <out.json>
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const [root, tsDir, outFile] = process.argv.slice(2)
const ts = require(tsDir)
const SKIP = (p) => p.includes('/vendor/') || /codex-chess\/src\/chess\.(mjs|d\.mts)$/.test(p) || p.includes('/node_modules/')
const files = []
;(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(tsx?|mjs|js|mts|cjs)$/.test(e.name) && !e.name.endsWith('.d.ts') && !SKIP(p)) files.push(p) } })(root)
const rel = (p) => path.relative(root, p)
const widgetOf = (p) => rel(p).split('/')[0]
const role = (p) => { const r = rel(p).split('/'); return r[1] === 'page' ? 'page' : r[1] === 'src' ? 'host' : 'check/tool' }
const F = []           // per-file facts
const hits = {}        // pattern -> [{file,line,text}]
const add = (k, sf, node, text) => { (hits[k] ||= []).push({ file: rel(sf.fileName), line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text: (text ?? node.getText(sf)).replace(/\s+/g, ' ').slice(0, 140) }) }
const fnBodies = []    // for clone detection
const lineOf = (sf, pos) => sf.getLineAndCharacterOfPosition(pos).line + 1
const isLiteralish = (e) => e && (ts.isStringLiteral(e) || ts.isNumericLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || e.kind === ts.SyntaxKind.NullKeyword || e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword || (ts.isIdentifier(e) && e.text === 'undefined') || (ts.isArrayLiteralExpression(e) && e.elements.length === 0) || (ts.isObjectLiteralExpression(e) && e.properties.length === 0) || (ts.isPrefixUnaryExpression(e) && ts.isNumericLiteral(e.operand)))
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8')
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : file.endsWith('.ts') || file.endsWith('.mts') ? ts.ScriptKind.TS : ts.ScriptKind.JS
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
  const f = { file: rel(file), widget: widgetOf(file), role: role(file), lines: text.split('\n').length, codeLines: 0, commentLines: 0, functions: 0, documented: 0, longFns: [], useState: {}, useEffect: 0, exports: [], imports: [] }
  // comment lines, via the scanner (not text matching)
  const commentLineSet = new Set(); const codeLineSet = new Set()
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, kind === ts.ScriptKind.TSX ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard, text)
  for (let t = scanner.scan(); t !== ts.SyntaxKind.EndOfFileToken; t = scanner.scan()) {
    const a = lineOf(sf, scanner.getTokenPos()), b = lineOf(sf, scanner.getTextPos())
    if (t === ts.SyntaxKind.SingleLineCommentTrivia || t === ts.SyntaxKind.MultiLineCommentTrivia) {
      const c = scanner.getTokenText()
      for (let l = a; l <= b; l++) commentLineSet.add(l)
      if (/@ts-(ignore|expect-error|nocheck)|eslint-disable/.test(c)) (hits.suppress ||= []).push({ file: f.file, line: a, text: c.slice(0, 120) })
      if (/\b(TODO|FIXME|XXX|HACK)\b/.test(c)) (hits.todo ||= []).push({ file: f.file, line: a, text: c.slice(0, 120) })
      if (/\b(legacy|backward|backwards|compat|deprecated|old (shape|name|field|format|key)|kept for)\b/i.test(c)) (hits.compatComment ||= []).push({ file: f.file, line: a, text: c.replace(/\s+/g, ' ').slice(0, 160) })
    } else if (t !== ts.SyntaxKind.WhitespaceTrivia && t !== ts.SyntaxKind.NewLineTrivia) { for (let l = a; l <= b; l++) codeLineSet.add(l) }
  }
  f.commentLines = commentLineSet.size; f.codeLines = [...codeLineSet].filter((l) => !commentLineSet.has(l) || true).length
  const mapIndexParams = new Set()
  const visit = (node, fnStack) => {
    // functions
    if (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isMethodDeclaration(node)) {
      f.functions++
      const len = lineOf(sf, node.end) - lineOf(sf, node.getStart(sf)) + 1
      const hasDoc = ts.getJSDocCommentsAndTags(node).length > 0 || (ts.isArrowFunction(node) && node.parent && ts.getJSDocCommentsAndTags(node.parent).length > 0) || (node.parent && node.parent.parent && ts.isVariableDeclarationList(node.parent.parent) && ts.getJSDocCommentsAndTags(node.parent.parent.parent).length > 0)
      if (hasDoc) f.documented++
      let name = node.name ? node.name.getText(sf) : (node.parent && ts.isVariableDeclaration(node.parent) ? node.parent.name.getText(sf) : (node.parent && ts.isPropertyAssignment(node.parent) ? node.parent.name.getText(sf) : '(anonymous)'))
      if (len >= 80) f.longFns.push({ name, line: lineOf(sf, node.getStart(sf)), len })
      if (node.body && len >= 6) {
        // normalised body: identifiers and literals replaced, so renamed copies still match
        const norm = []
        const walkTok = (n) => { if (n.getChildCount(sf) === 0) { norm.push(ts.isIdentifier(n) ? 'ID' : ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? 'STR' : ts.isNumericLiteral(n) ? 'NUM' : n.getText(sf)) } else n.getChildren(sf).forEach(walkTok) }
        walkTok(node.body)
        fnBodies.push({ file: f.file, widget: f.widget, name, line: lineOf(sf, node.getStart(sf)), len, exact: crypto.createHash('sha1').update(node.body.getText(sf).replace(/\s+/g, ' ')).digest('hex'), shape: crypto.createHash('sha1').update(norm.join(' ')).digest('hex'), tokens: norm.length })
      }
      fnStack = [...fnStack, { name, node }]
    }
    // catch clauses
    if (ts.isCatchClause(node)) {
      const st = node.block.statements
      const hasThrow = (n) => { let t = false; const w = (x) => { if (ts.isThrowStatement(x)) t = true; else if (!ts.isFunctionLike(x)) ts.forEachChild(x, w) }; w(n); return t }
      const onlyLogs = st.length > 0 && st.every((s) => ts.isExpressionStatement(s) && ts.isCallExpression(s.expression) && /console\.|log|warn/.test(s.expression.expression.getText(sf)))
      const returnsDefault = st.some((s) => ts.isReturnStatement(s) && (s.expression === undefined || isLiteralish(s.expression)))
      if (st.length === 0) add('catchEmpty', sf, node, node.getText(sf))
      else if (!hasThrow(node.block) && onlyLogs) add('catchLogOnly', sf, node)
      else if (!hasThrow(node.block) && returnsDefault) add('catchReturnsDefault', sf, node)
      else if (!hasThrow(node.block)) add('catchOther', sf, node)
      else add('catchRethrows', sf, node)
    }
    // .catch(() => ...) on promises
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'catch' && node.arguments.length === 1) {
      const cb = node.arguments[0]
      if (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) {
        const b = cb.body
        if (ts.isBlock(b) && b.statements.length === 0) add('promiseCatchEmpty', sf, node, node.getText(sf).slice(-80))
        else if (!ts.isBlock(b) && isLiteralish(b)) add('promiseCatchDefault', sf, node, node.getText(sf).slice(-80))
        else add('promiseCatchOther', sf, node, node.getText(sf).slice(-100))
      }
    }
    // type escapes
    if (node.kind === ts.SyntaxKind.AnyKeyword) add('anyType', sf, node, node.parent.getText(sf))
    if (ts.isAsExpression(node)) {
      if (ts.isAsExpression(node.expression) && node.expression.type.kind === ts.SyntaxKind.UnknownKeyword) add('asUnknownAs', sf, node)
      else if (node.type.getText(sf) !== 'const') add('asCast', sf, node)
    }
    if (ts.isNonNullExpression(node)) add('nonNull', sf, node)
    // fallbacks to a fixed value
    if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken || node.operatorToken.kind === ts.SyntaxKind.BarBarToken) && isLiteralish(node.right)) add(node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ? 'nullishDefault' : 'orDefault', sf, node)
    if (ts.isTypeOfExpression(node)) add('typeofCheck', sf, node, node.parent.getText(sf))
    // console, regex, storage, timers
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'console') add('console', sf, node, node.getText(sf).slice(0, 100))
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) add('regexLiteral', sf, node)
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'RegExp') add('regexLiteral', sf, node)
    if (ts.isIdentifier(node) && (node.text === 'localStorage' || node.text === 'sessionStorage') && !ts.isPropertyAccessExpression(node.parent) || (ts.isPropertyAccessExpression(node) && /^(localStorage|sessionStorage)$/.test(node.name.text))) add('webStorage', sf, node, node.parent.getText(sf))
    // React hooks
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const n = node.expression.text
      if (n === 'useState') { const owner = fnStack.find((x) => /^[A-Z]/.test(x.name)) || fnStack[0]; const k = owner ? owner.name : '(top)'; f.useState[k] = (f.useState[k] || 0) + 1 }
      if (n === 'useEffect' || n === 'useLayoutEffect') {
        f.useEffect++
        const cb = node.arguments[0]
        if (cb && (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb))) {
          const body = cb.body; let starts = false
          const w = (x) => { if (ts.isCallExpression(x)) { const t = x.expression.getText(sf); if (/(^|\.)(setInterval|setTimeout|addEventListener|requestAnimationFrame|subscribe)$/.test(t) || (ts.isNewExpression(x))) starts = true } if (!ts.isFunctionLike(x) || x === body) ts.forEachChild(x, w) }
          w(body)
          const returnsCleanup = ts.isBlock(body) && body.statements.some((s) => ts.isReturnStatement(s) && s.expression)
          if (starts && !returnsCleanup) add('effectNoCleanup', sf, node, node.getText(sf).slice(0, 140))
        }
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && /^(setInterval|setTimeout)$/.test(node.expression.text)) add('rawTimer', sf, node, node.getText(sf).slice(0, 80))
    // array index as key
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'map') {
      const cb = node.arguments[0]; if (cb && (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) && cb.parameters[1] && ts.isIdentifier(cb.parameters[1].name)) mapIndexParams.add(cb.parameters[1].name)
    }
    if (ts.isJsxAttribute(node) && node.name.getText(sf) === 'key' && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
      const e = node.initializer.expression
      if (ts.isIdentifier(e) && [...mapIndexParams].some((p) => p.text === e.text)) add('indexKey', sf, node)
    }
    // JSX controls
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf)
      const attrs = node.attributes.properties.map((a) => (a.name ? a.name.getText(sf) : '...'))
      if (/^(button|input|select|textarea)$/.test(tag)) add('nativeControl', sf, node, `<${tag}>`)
      if (/^(div|span|li|img|svg)$/.test(tag) && attrs.includes('onClick') && !attrs.includes('role')) add('clickableNonButton', sf, node, `<${tag} onClick> without role`)
      if (attrs.includes('style')) { const s = node.attributes.properties.find((a) => a.name && a.name.getText(sf) === 'style'); add('inlineStyle', sf, node, s.getText(sf).slice(0, 100)); if (/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(s.getText(sf))) add('inlineColour', sf, node, s.getText(sf).slice(0, 100)) }
      if (tag === 'button' && ts.isJsxOpeningElement(node)) {
        const el = node.parent; const textKids = el.children.filter((c) => (ts.isJsxText(c) && c.getText(sf).trim() !== '') || ts.isJsxExpression(c))
        if (textKids.length === 0 && !attrs.includes('aria-label') && !attrs.includes('title')) add('iconButtonNoName', sf, node, el.getText(sf).slice(0, 120))
      }
    }
    // exports and imports, for exports nobody imports
    if (ts.isImportDeclaration(node) && node.importClause) {
      const spec = node.moduleSpecifier.text; const names = []
      if (node.importClause.name) names.push('default')
      const nb = node.importClause.namedBindings
      if (nb && ts.isNamedImports(nb)) nb.elements.forEach((e) => names.push((e.propertyName || e.name).text))
      if (nb && ts.isNamespaceImport(nb)) names.push('*')
      f.imports.push({ spec, names })
    }
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isVariableStatement(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) && node.modifiers && node.modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      const isDefault = node.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
      if (isDefault) f.exports.push({ name: 'default', line: lineOf(sf, node.getStart(sf)) })
      else if (ts.isVariableStatement(node)) node.declarationList.declarations.forEach((d) => f.exports.push({ name: d.name.getText(sf), line: lineOf(sf, d.getStart(sf)) }))
      else if (node.name) f.exports.push({ name: node.name.text, line: lineOf(sf, node.getStart(sf)) })
    }
    if (ts.isExportAssignment(node)) f.exports.push({ name: 'default', line: lineOf(sf, node.getStart(sf)) })
    ts.forEachChild(node, (c) => visit(c, fnStack))
  }
  visit(sf, [])
  F.push(f)
}
// exports never imported inside the same widget (entry files left out)
const unusedExports = []
for (const f of F) {
  if (/(^|\/)(main\.tsx|src\/index\.ts)$/.test(f.file) || f.role === 'check/tool') continue
  const dir = path.dirname(f.file); const base = path.basename(f.file).replace(/\.(tsx?|mjs|js)$/, '')
  const importers = F.filter((g) => g.widget === f.widget && g !== f).flatMap((g) => g.imports.filter((i) => i.spec.startsWith('.') && path.normalize(path.join(path.dirname(g.file), i.spec)).replace(/\.(tsx?|mjs|js)$/, '') === path.join(dir, base)).flatMap((i) => i.names))
  for (const e of f.exports) if (!importers.includes(e.name) && !importers.includes('*') && !(f.file.endsWith('child.tsx') && /^(CATALOG_ID|Child)$/.test(e.name))) unusedExports.push({ file: f.file, line: e.line, text: e.name })
}
hits.unusedExport = unusedExports
// clones across files: same function body after renaming identifiers and literals
const groups = {}
for (const b of fnBodies) if (b.tokens >= 40) (groups[b.shape] ||= []).push(b)
const clones = Object.values(groups).filter((g) => new Set(g.map((x) => x.file)).size > 1).map((g) => ({ widgets: [...new Set(g.map((x) => x.widget))], copies: g.map((x) => `${x.file}:${x.line} ${x.name} (${x.len} lines)`), exact: new Set(g.map((x) => x.exact)).size === 1 }))
fs.writeFileSync(outFile, JSON.stringify({ files: F, hits, clones }, null, 1))
console.log('files', F.length, 'lines', F.reduce((a, f) => a + f.lines, 0))
for (const [k, v] of Object.entries(hits)) console.log(k.padEnd(20), String(v.length).padStart(4), 'in', new Set(v.map((x) => x.file.split('/')[0])).size, 'widgets')
console.log('clone groups', clones.length)
