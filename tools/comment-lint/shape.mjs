import { createRequire } from 'node:module'
import ts from 'typescript'

const requireOfVite = createRequire(createRequire(import.meta.url).resolve('vite'))
const postcss = requireOfVite('postcss')
const tokenize = requireOfVite('postcss/lib/tokenize')

const isJsDoc = (node) => node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode

const jsxText = (text) => {
  const lines = text.split(/\r?\n/u)
  return lines
    .map((line, index) => (index === 0 ? line : line.trimStart()))
    .map((line, index) => (index === lines.length - 1 ? line : line.trimEnd()))
    .filter((line) => line !== '')
    .join(' ')
}

export function tsShape(source, fileName) {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true)
  if (sourceFile.parseDiagnostics.length > 0) {
    throw new Error(`${fileName}: ${ts.flattenDiagnosticMessageText(sourceFile.parseDiagnostics[0].messageText, ' ')}`)
  }
  const shape = [ts.getShebang(source) ?? '']
  const visit = (node, depth) => {
    if (isJsDoc(node) || (ts.isJsxExpression(node) && node.expression === undefined && !ts.isJsxAttribute(node.parent))) return
    if (ts.isJsxText(node)) {
      const text = jsxText(node.text)
      if (text !== '') shape.push(`${depth} JsxText ${text}`)
      return
    }
    const children = node.getChildren(sourceFile)
    const name = ts.SyntaxKind[node.kind]
    shape.push(children.length === 0 ? `${depth} ${name} ${node.getText(sourceFile)}` : `${depth} ${name}`)
    for (const child of children) visit(child, depth + 1)
  }
  visit(sourceFile, 0)
  return shape
}

const CSS_PUNCTUATION = new Set(['{', '}', ';'])

export function cssShape(source, fileName) {
  postcss.parse(source, { from: fileName })
  const tokenizer = tokenize(new postcss.Input(source, { from: fileName }))
  const shape = []
  let space = false
  while (!tokenizer.endOfFile()) {
    const [type, text] = tokenizer.nextToken()
    if (type === 'comment') continue
    if (type === 'space') {
      space = true
      continue
    }
    const tight = CSS_PUNCTUATION.has(type) || shape.length === 0 || CSS_PUNCTUATION.has(shape.at(-1))
    if (space && !tight) shape.push(' ')
    space = false
    shape.push(CSS_PUNCTUATION.has(type) ? type : `${type} ${text}`)
  }
  return shape
}
