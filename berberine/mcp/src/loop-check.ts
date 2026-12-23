import ts from 'typescript'

function hasExit(node: ts.Node, depth = 0, inner: ReadonlySet<string> = new Set()): boolean {
  if (ts.isBreakStatement(node)) return node.label === undefined ? depth === 0 : !inner.has(node.label.text)
  if (ts.isReturnStatement(node) || ts.isThrowStatement(node)) return true
  if (ts.isFunctionLike(node) || ts.isClassLike(node)) return false
  const nextDepth = ts.isIterationStatement(node, false) || ts.isSwitchStatement(node) ? depth + 1 : depth
  const nextInner = ts.isLabeledStatement(node) ? new Set([...inner, node.label.text]) : inner
  return ts.forEachChild(node, (child) => hasExit(child, nextDepth, nextInner) ? true : undefined) === true
}

function endless(test: ts.Expression | undefined): boolean {
  if (test === undefined) return true
  const inner = ts.isParenthesizedExpression(test) ? test.expression : test
  if (inner.kind === ts.SyntaxKind.TrueKeyword) return true
  return ts.isNumericLiteral(inner) && Number(inner.text) !== 0
}

export function endlessLoops(fileName: string, text: string): string[] {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isWhileStatement(node) || ts.isDoStatement(node) || ts.isForStatement(node)) && endless(ts.isForStatement(node) ? node.condition : node.expression) && !hasExit(node.statement)) {
      const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source))
      found.push(`${fileName}:${String(line + 1)}:${String(character + 1)}: endless loop: this loop has no exit and blocks the host. Use ctx.interval for repeated work. [Error/berberine(no-endless-loop)]`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}
