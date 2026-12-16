// Detects every element a widget draws and every component it defines.
// It reads syntax only, with the TypeScript compiler API. It runs no code and uses no pattern matching on text.
//
// Usage: node detect.mjs <folder that holds one folder for each widget> <output folder>
// Output: elements.jsonl, components.jsonl, opaque.jsonl, summary.json
import ts from 'typescript'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'

const [root, outDir] = process.argv.slice(2)
if (root === undefined || outDir === undefined) throw new Error('usage: node detect.mjs <widgets folder> <output folder>')

const KINDS = new Map([
  ['.tsx', ts.ScriptKind.TSX], ['.jsx', ts.ScriptKind.JSX], ['.js', ts.ScriptKind.JSX], ['.mjs', ts.ScriptKind.JSX],
  ['.cjs', ts.ScriptKind.JSX], ['.ts', ts.ScriptKind.TS], ['.mts', ts.ScriptKind.TS],
])
const KIT = '@berberine/shell/ui/'
/** The kit part a role names. */
const ROLE_PARTS = new Map([
  ['alert', 'Alert'], ['alertdialog', 'Dialog'], ['button', 'Button'], ['checkbox', 'Checkbox'], ['combobox', 'Combobox'],
  ['dialog', 'Dialog'], ['grid', 'Table'], ['progressbar', 'Progress'], ['searchbox', 'Input'], ['separator', 'Separator'],
  ['slider', 'Slider'], ['switch', 'Switch'], ['tab', 'Tabs'], ['table', 'Table'], ['tablist', 'Tabs'], ['tabpanel', 'Tabs'],
  ['textbox', 'Input'],
])
/** The kit part a tag names. */
const TAG_PARTS = new Map([
  ['button', 'Button'], ['dialog', 'Dialog'], ['hr', 'Separator'], ['meter', 'Progress'], ['progress', 'Progress'],
  ['select', 'Select'], ['table', 'Table'],
])
/** The kit part an input type names. A type with no part maps to null. */
const INPUT_PARTS = new Map([
  ['checkbox', 'Checkbox'], ['range', 'Slider'], ['button', 'Button'], ['submit', 'Button'], ['reset', 'Button'],
  ['color', null], ['file', null], ['hidden', null], ['image', null], ['radio', null],
])
/** Tags that are controls or hold controls, and have no kit part. */
const CONTROL_TAGS = new Set([
  'a', 'audio', 'datalist', 'details', 'fieldset', 'form', 'iframe', 'input', 'label', 'legend', 'optgroup', 'option',
  'output', 'summary', 'textarea', 'video',
])
const WRAPPERS = new Set(['memo', 'forwardRef', 'observer', 'lazy'])
const CREATORS = new Set(['createElement', 'h', 'jsx', 'jsxs', 'jsxDEV'])
const OPAQUE = new Set(['innerHTML', 'outerHTML', 'dangerouslySetInnerHTML', 'insertAdjacentHTML'])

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

const capital = (name) => name.length > 0 && name.charAt(0) !== name.charAt(0).toLowerCase()
const isFunction = (node) => ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)
const isElement = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)

function propertyName(name) {
  if (name === undefined) return undefined
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text
  return undefined
}

/** The name a function, a class or a JSX constant is defined under, and the form of the definition. */
function definition(node) {
  if (ts.isFunctionDeclaration(node)) {
    return node.name === undefined ? { name: 'default', form: 'function' } : { name: node.name.text, form: 'function' }
  }
  if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
    if (node.name !== undefined) return { name: node.name.text, form: 'class' }
  }
  if (ts.isMethodDeclaration(node) && ts.isObjectLiteralExpression(node.parent)) {
    const name = propertyName(node.name)
    return name === undefined ? undefined : { name, form: 'method' }
  }
  if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node) && !ts.isClassExpression(node) && !isElement(node) && !ts.isJsxFragment(node)) return undefined
  let form = isElement(node) || ts.isJsxFragment(node) ? 'constant' : ts.isArrowFunction(node) ? 'arrow' : ts.isClassExpression(node) ? 'class' : 'function'
  let child = node
  let parent = node.parent
  while (parent !== undefined) {
    if (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isSatisfiesExpression(parent) || ts.isNonNullExpression(parent)) {
      child = parent; parent = parent.parent; continue
    }
    if (ts.isCallExpression(parent) && parent.arguments.includes(child)) {
      const callee = ts.isIdentifier(parent.expression) ? parent.expression.text : ts.isPropertyAccessExpression(parent.expression) ? parent.expression.name.text : ''
      if (!WRAPPERS.has(callee)) return undefined
      form = `${callee}(${form})`; child = parent; parent = parent.parent; continue
    }
    break
  }
  if (parent === undefined) return undefined
  if (ts.isVariableDeclaration(parent) && parent.initializer === child && ts.isIdentifier(parent.name)) return { name: parent.name.text, form }
  if (ts.isPropertyAssignment(parent) && parent.initializer === child) {
    const name = propertyName(parent.name)
    if (name === undefined) return undefined
    const literal = parent.parent
    const call = literal.parent
    // defineComponent({ name: 'TopBar', component: (...) => <div /> }): the component takes the name the call gives it.
    if (ts.isCallExpression(call) && call.arguments.includes(literal)) {
      const callee = ts.isIdentifier(call.expression) ? call.expression.text : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : 'call'
      for (const property of literal.properties) {
        if (ts.isPropertyAssignment(property) && propertyName(property.name) === 'name' && ts.isStringLiteralLike(property.initializer)) {
          return { name: property.initializer.text, form: `${callee}({ ${name}: ${form} })` }
        }
      }
      if (ts.isVariableDeclaration(call.parent) && ts.isIdentifier(call.parent.name)) return { name: call.parent.name.text, form: `${callee}({ ${name}: ${form} })` }
    }
    return { name, form }
  }
  if (ts.isExportAssignment(parent)) return { name: 'default', form }
  if (ts.isBinaryExpression(parent) && parent.right === child && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    if (ts.isPropertyAccessExpression(parent.left)) return { name: parent.left.name.text, form }
    if (ts.isIdentifier(parent.left)) return { name: parent.left.text, form }
  }
  if ((ts.isFunctionExpression(node) || ts.isClassExpression(node)) && node.name !== undefined) return { name: node.name.text, form }
  return undefined
}

function exported(node) {
  let at = node
  while (at !== undefined && !ts.isSourceFile(at)) {
    if (ts.isExportAssignment(at)) return true
    if (ts.canHaveModifiers(at) && ts.getModifiers(at)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) return true
    if (ts.isVariableStatement(at) || ts.isFunctionDeclaration(at) || ts.isClassDeclaration(at)) return false
    at = at.parent
  }
  return false
}

/** A JSX attribute as: no attribute, a value that is not a literal, or the literal text. */
function attribute(attributes, name) {
  for (const property of attributes.properties) {
    if (!ts.isJsxAttribute(property) || !ts.isIdentifier(property.name) || property.name.text !== name) continue
    const value = property.initializer
    if (value === undefined) return { known: false }
    if (ts.isStringLiteral(value)) return { known: true, text: value.text }
    if (ts.isJsxExpression(value) && value.expression !== undefined && ts.isStringLiteralLike(value.expression)) return { known: true, text: value.expression.text }
    return { known: false }
  }
  return undefined
}

function partOf(tag, role, type) {
  if (role !== undefined) return role.known ? ROLE_PARTS.get(role.text.trim().toLowerCase()) ?? null : null
  if (tag !== 'input') return TAG_PARTS.get(tag) ?? null
  if (type === undefined) return 'Input'
  if (!type.known) return null
  const kind = type.text.trim().toLowerCase()
  return INPUT_PARTS.has(kind) ? INPUT_PARTS.get(kind) : 'Input'
}

function tagText(name) {
  if (ts.isIdentifier(name)) return name.text
  if (ts.isPropertyAccessExpression(name)) return `${tagText(name.expression)}.${name.name.text}`
  if (ts.isJsxNamespacedName(name)) return `${name.namespace.text}:${name.name.text}`
  return 'this'
}

function scanFile(widget, widgetDir, file) {
  const text = readFileSync(file, 'utf8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, KINDS.get(extname(file)))
  const path = relative(widgetDir, file).split(sep).join('/')
  const line = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
  const endLine = (node) => source.getLineAndCharacterOfPosition(node.getEnd()).line + 1
  const imports = new Map()
  const elements = []
  const definitions = []
  const opaque = []
  const frames = []

  const frame = () => frames[frames.length - 1]
  function element(tag, how, node, attributes) {
    const owner = frame()
    const role = attributes === undefined ? undefined : attribute(attributes, 'role')
    const type = attributes === undefined ? undefined : attribute(attributes, 'type')
    const names = []
    let spread = false
    if (attributes !== undefined) {
      for (const property of attributes.properties) {
        if (ts.isJsxSpreadAttribute(property)) spread = true
        else if (ts.isIdentifier(property.name)) names.push(property.name.text)
        else names.push(tagText(property.name))
      }
    }
    let parentTag = null
    let outer = true
    for (let at = node.parent; at !== undefined && at !== owner?.node; at = at.parent) {
      if (ts.isJsxElement(at)) { parentTag = tagText(at.openingElement.tagName); outer = false; break }
    }
    const kids = []
    let hasText = false
    if (ts.isJsxElement(node)) {
      for (const child of node.children) {
        if (ts.isJsxElement(child)) kids.push(tagText(child.openingElement.tagName))
        else if (ts.isJsxSelfClosingElement(child)) kids.push(tagText(child.tagName))
        else if (ts.isJsxText(child)) hasText ||= !child.containsOnlyTriviaWhiteSpaces
        else if (ts.isJsxExpression(child) && child.expression !== undefined) hasText = true
      }
    }
    const record = {
      widget, file: path, line: line(node), tag, how, component: owner?.name ?? null, parent: parentTag,
      attrs: names, spread, role: role?.known ? role.text : role === undefined ? null : '(expression)',
      type: type?.known ? type.text : type === undefined ? null : '(expression)', kids: [...new Set(kids)], hasText,
    }
    elements.push(record)
    if (owner !== undefined) {
      owner.elements += 1
      if (outer && how === 'jsx') owner.roots.add(tag)
    }
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause
      if (clause?.name !== undefined) imports.set(clause.name.text, node.moduleSpecifier.text)
      const bindings = clause?.namedBindings
      if (bindings !== undefined && ts.isNamespaceImport(bindings)) imports.set(bindings.name.text, node.moduleSpecifier.text)
      if (bindings !== undefined && ts.isNamedImports(bindings)) for (const item of bindings.elements) imports.set(item.name.text, node.moduleSpecifier.text)
    }
    const named = definition(node)
    const inFrame = frame()
    const constantInside = named?.form === 'constant' && inFrame !== undefined
    let opened
    if (named !== undefined && !constantInside) {
      opened = { ...named, node, line: line(node), endLine: endLine(node), exported: exported(node), elements: 0, roots: new Set(), parameters: [] }
      if (isFunction(node) || ts.isMethodDeclaration(node)) {
        const first = node.parameters[0]
        if (first !== undefined && ts.isObjectBindingPattern(first.name)) {
          for (const item of first.name.elements) {
            const name = item.propertyName ?? item.name
            if (ts.isIdentifier(name)) opened.parameters.push(name.text)
          }
        }
      }
      frames.push(opened)
    }
    if (ts.isJsxElement(node)) element(tagText(node.openingElement.tagName), 'jsx', node, node.openingElement.attributes)
    else if (ts.isJsxSelfClosingElement(node)) element(tagText(node.tagName), 'jsx', node, node.attributes)
    else if (ts.isCallExpression(node)) {
      const callee = ts.isIdentifier(node.expression) ? node.expression.text : ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ''
      const first = node.arguments[0]
      if (CREATORS.has(callee) && first !== undefined) {
        if (ts.isStringLiteralLike(first)) element(first.text, 'call', node, undefined)
        else if (ts.isIdentifier(first) && capital(first.text)) element(first.text, 'call', node, undefined)
      }
      if (OPAQUE.has(callee)) opaque.push({ widget, file: path, line: line(node), what: callee })
    } else if ((ts.isPropertyAccessExpression(node) && OPAQUE.has(node.name.text) && ts.isBinaryExpression(node.parent) && node.parent.left === node)
      || (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && OPAQUE.has(node.name.text))) {
      opaque.push({ widget, file: path, line: line(node), what: ts.isJsxAttribute(node) ? node.name.text : node.name.text })
    }
    ts.forEachChild(node, visit)
    if (opened !== undefined) {
      frames.pop()
      {
        definitions.push({
          widget, file: path, line: opened.line, endLine: opened.endLine, name: opened.name,
          kind: capital(opened.name) ? 'component' : opened.form === 'constant' ? 'constant' : 'helper',
          form: opened.form, exported: opened.exported, elements: opened.elements, roots: [...opened.roots], props: opened.parameters,
        })
      }
    }
  }
  visit(source)
  return { path, imports, elements, definitions, opaque, lines: source.getLineStarts().length }
}

const allElements = []
const allDefinitions = []
const allOpaque = []
const summary = []
for (const entry of readdirSync(root, { withFileTypes: true }).filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
  const widget = entry.name
  const widgetDir = join(root, widget)
  const scans = sourceFiles(widgetDir).map((file) => scanFile(widget, widgetDir, file))
  const tags = new Set(scans.flatMap((scan) => scan.elements.map((item) => item.tag)))
  // A definition is kept when it draws an element, or when it has a component name and a page uses it as a tag.
  for (const scan of scans) scan.definitions = scan.definitions.filter((item) => item.elements > 0 || (item.kind === 'component' && tags.has(item.name)))
  const defined = new Set(scans.flatMap((scan) => scan.definitions.map((item) => item.name)))
  const used = new Map()
  for (const scan of scans) {
    for (const item of scan.elements) {
      const head = item.tag.split('.')[0] ?? item.tag
      const from = scan.imports.get(head)
      if (!item.tag.includes('.') && !capital(item.tag)) {
        item.kind = 'tag'
        item.part = partOf(item.tag, item.role === null ? undefined : { known: item.role !== '(expression)', text: item.role }, item.type === null ? undefined : { known: item.type !== '(expression)', text: item.type })
        const handlers = item.attrs.filter((name) => name.length > 2 && name.startsWith('on') && capital(name.slice(2)))
        item.class = item.part !== null ? 'has-kit-part' : CONTROL_TAGS.has(item.tag) || item.role !== null ? 'control-no-part' : handlers.length > 0 ? 'clickable' : 'plain'
      } else {
        item.part = null
        item.kind = from !== undefined && from.startsWith(KIT) ? 'kit' : item.tag.includes('.') ? 'member' : from !== undefined && !from.startsWith('.') ? 'imported' : defined.has(item.tag) || from !== undefined ? 'local' : 'dynamic'
        item.class = item.kind
        if (item.kind === 'local') used.set(item.tag, (used.get(item.tag) ?? 0) + 1)
      }
      item.from = from ?? null
    }
  }
  for (const scan of scans) for (const item of scan.definitions) item.used = used.get(item.name) ?? 0
  const elements = scans.flatMap((scan) => scan.elements)
  const definitions = scans.flatMap((scan) => scan.definitions)
  const count = (list, key) => {
    const counts = {}
    for (const item of list) counts[item[key]] = (counts[item[key]] ?? 0) + 1
    return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])))
  }
  summary.push({
    widget, files: scans.length, filesWithElements: scans.filter((scan) => scan.elements.length > 0).length,
    lines: scans.reduce((sum, scan) => sum + scan.lines, 0), elements: elements.length, byClass: count(elements, 'class'),
    htmlTags: count(elements.filter((item) => item.kind === 'tag'), 'tag'),
    parts: count(elements.filter((item) => item.part !== null), 'part'),
    components: definitions.filter((item) => item.kind === 'component').length,
    helpers: definitions.filter((item) => item.kind === 'helper').length,
    constants: definitions.filter((item) => item.kind === 'constant').length,
    opaque: scans.reduce((sum, scan) => sum + scan.opaque.length, 0),
  })
  allElements.push(...elements)
  allDefinitions.push(...definitions)
  allOpaque.push(...scans.flatMap((scan) => scan.opaque))
}

mkdirSync(outDir, { recursive: true })
const lines = (list) => list.map((item) => JSON.stringify(item)).join('\n') + '\n'
writeFileSync(join(outDir, 'elements.jsonl'), lines(allElements))
writeFileSync(join(outDir, 'components.jsonl'), lines(allDefinitions))
if (allOpaque.length > 0) writeFileSync(join(outDir, 'opaque.jsonl'), lines(allOpaque))
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 1) + '\n')
for (const row of summary) {
  console.log(`${row.widget}: ${row.elements} elements in ${row.filesWithElements} of ${row.files} files, ${row.components} components, ${row.helpers} helpers, ${row.constants} constants, ${JSON.stringify(row.byClass)}`)
}
