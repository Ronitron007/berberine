import ts from 'typescript'

const SCRIPT_KIND = { tsx: ts.ScriptKind.TSX, ts: ts.ScriptKind.TS, mjs: ts.ScriptKind.JS, js: ts.ScriptKind.JS }
const LABEL_CHARS = 60

const isFunctionValue = (node) => node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node))

const nameOf = (node) => {
  const isNamed = ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isMethodDeclaration(node)
    || ((ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node)) && isFunctionValue(node.initializer))
  return isNamed ? node.name?.getText() : undefined
}

const declarationsOf = (statement) => (ts.isVariableStatement(statement) ? statement.declarationList.declarations : [])

const onlyDeclarationOr = (statement) => (declarationsOf(statement).length === 1 ? declarationsOf(statement)[0] : statement)

const labelOf = (statement) => statement.getText().split('\n')[0].trim().slice(0, LABEL_CHARS)

export function unitsOf(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, SCRIPT_KIND[path.split('.').pop()])
  const units = []
  const visit = (node, prefix) => {
    const name = nameOf(node)
    if (name === undefined) ts.forEachChild(node, (child) => visit(child, prefix))
    else add(node, `${prefix}.${name}`)
  }
  const add = (node, symbol) => {
    units.push({ symbol, start: node.getStart(), end: node.end })
    ts.forEachChild(onlyDeclarationOr(node), (child) => visit(child, symbol))
  }
  for (const statement of file.statements) add(statement, nameOf(statement) ?? declarationsOf(statement)[0]?.name.getText() ?? labelOf(statement))
  const lineStarts = file.getLineStarts()
  return {
    units,
    offsetOf: ({ line, column }) => lineStarts[line - 1] + column,
    lineOf: (offset) => file.getLineAndCharacterOfPosition(offset).line + 1,
  }
}

export function piecesOf({ units, offsetOf, lineOf }, { from, to }) {
  const start = offsetOf(from)
  const end = offsetOf(to)
  const pieces = units.filter((unit) => unit.start < end && unit.end > start).map((unit) => ({
    symbol: unit.symbol,
    start: lineOf(Math.max(unit.start, start)),
    end: lineOf(Math.min(unit.end, end)),
    ownLines: 0,
  }))
  for (let line = lineOf(start); line <= lineOf(end); line += 1) {
    const innermost = pieces.findLast((piece) => piece.start <= line && line <= piece.end)
    if (innermost !== undefined) innermost.ownLines += 1
  }
  return pieces
}
