import ts from 'typescript'

const isJsDoc = (node) => node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode
const isCatchCallback = (node) =>
  (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
  ts.isCallExpression(node.parent) &&
  node.parent.arguments.includes(node) &&
  ts.isPropertyAccessExpression(node.parent.expression) &&
  node.parent.expression.name.text === 'catch'
const isEmptyCatchBlock = (node) =>
  ts.isBlock(node) && node.statements.length === 0 && (ts.isCatchClause(node.parent) || isCatchCallback(node.parent))
const isEmptyJsxExpression = (node) => ts.isJsxExpression(node) && node.expression === undefined

export function tsComments(source, fileName) {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true)
  const found = new Map()
  const emptyCatches = []

  const collect = (token, emptyJsx) => {
    const ranges = [
      ...(ts.getTrailingCommentRanges(source, token.pos) ?? []),
      ...(ts.getLeadingCommentRanges(source, token.pos) ?? []),
    ]
    for (const range of ranges) {
      if (found.has(range.pos)) continue
      const jsx = emptyJsx !== undefined && range.pos >= emptyJsx.getStart(sourceFile) ? emptyJsx : undefined
      found.set(range.pos, {
        line: sourceFile.getLineAndCharacterOfPosition(range.pos).line + 1,
        text: source.slice(range.pos, range.end),
        start: range.pos,
        end: range.end,
        removeStart: jsx === undefined ? range.pos : jsx.getStart(sourceFile),
        removeEnd: jsx === undefined ? range.end : jsx.end,
        ownLine: source.slice(source.lastIndexOf('\n', range.pos - 1) + 1, range.pos).trim() === '',
        inEmptyCatch: false,
      })
    }
  }

  const visit = (node, emptyJsx) => {
    if (isJsDoc(node) || node.kind === ts.SyntaxKind.JsxText) return
    if (isEmptyCatchBlock(node)) emptyCatches.push(node)
    const jsx = isEmptyJsxExpression(node) ? node : emptyJsx
    const children = node.getChildren(sourceFile)
    if (children.length === 0 || node.kind === ts.SyntaxKind.EndOfFileToken) {
      collect(node, jsx)
      return
    }
    for (const child of children) visit(child, jsx)
  }

  visit(sourceFile, undefined)
  for (const comment of found.values()) {
    comment.inEmptyCatch = emptyCatches.some((block) => comment.start > block.getStart(sourceFile) && comment.end < block.end)
  }
  return [...found.values()].sort((a, b) => a.start - b.start)
}
