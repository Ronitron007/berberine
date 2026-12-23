import ts from 'typescript'
import { cssTokens } from './css-tokens.mjs'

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
      const label = `${depth} JsxText `
      if (text !== '' && shape.at(-1).startsWith(label)) shape.push(shape.pop() + text)
      else if (text !== '') shape.push(label + text)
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

export function cssShape(source) {
  const shape = []
  let space = false
  for (const { type, text } of cssTokens(source)) {
    if (type === 'comment-token') continue
    if (type === 'whitespace-token') {
      space = true
      continue
    }
    const tight = CSS_PUNCTUATION.has(text) || shape.length === 0 || CSS_PUNCTUATION.has(shape.at(-1))
    if (space && !tight) shape.push(' ')
    space = false
    shape.push(CSS_PUNCTUATION.has(text) ? text : `${type} ${text}`)
  }
  return shape
}

export function shapeChange(file, before, after) {
  const shape = file.endsWith('.css') ? cssShape : tsShape
  const old = shape(before, file)
  const now = shape(after, file)
  const at = old.findIndex((token, position) => token !== now[position])
  if (at === -1 && old.length === now.length) return undefined
  const place = at === -1 ? old.length : at
  return `token ${place} was ${JSON.stringify(old[place])} and is ${JSON.stringify(now[place])}`
}
