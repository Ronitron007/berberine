import ts from 'typescript'

const SCRIPT_KIND = { tsx: ts.ScriptKind.TSX, ts: ts.ScriptKind.TS, mjs: ts.ScriptKind.JS, js: ts.ScriptKind.JS }
const LABEL_CHARS = 60

const isFunctionValue = (node) => node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node))

const nameOf = (node) => {
  if (ts.isConstructorDeclaration(node)) return 'constructor'
  const isNamed = ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isMethodDeclaration(node) || ts.isAccessor(node)
    || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)
    || ((ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node)) && isFunctionValue(node.initializer))
  return isNamed ? node.name?.getText() : undefined
}

const declarationsOf = (statement) => (ts.isVariableStatement(statement) ? statement.declarationList.declarations : [])

const onlyDeclarationOr = (statement) => (declarationsOf(statement).length === 1 ? declarationsOf(statement)[0] : statement)

const labelOf = (statement) => statement.getText().split('\n')[0].trim().slice(0, LABEL_CHARS)

export function unitsOf(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, SCRIPT_KIND[path.split('.').pop()])
  const lineOf = (position) => file.getLineAndCharacterOfPosition(position).line + 1
  const unitOf = (node, symbol) => ({ symbol, start: lineOf(node.getStart()), end: lineOf(node.end), inner: innerUnits(onlyDeclarationOr(node), symbol) })
  const innerUnits = (parent, prefix) => {
    const found = []
    const visit = (node) => {
      const name = nameOf(node)
      if (name === undefined) ts.forEachChild(node, visit)
      else found.push(unitOf(node, `${prefix}.${name}`))
    }
    ts.forEachChild(parent, visit)
    return found
  }
  return file.statements.map((statement) => unitOf(statement, nameOf(statement) ?? declarationsOf(statement)[0]?.name.getText() ?? labelOf(statement)))
}

const sharedLines = (unit, start, end) => Math.min(unit.end, end) - Math.max(unit.start, start) + 1

export function symbolAt(units, start, end) {
  const [widest] = units.toSorted((a, b) => sharedLines(b, start, end) - sharedLines(a, start, end))
  const from = Math.max(widest.start, start)
  const to = Math.min(widest.end, end)
  const hasMostLines = widest.inner.some((unit) => sharedLines(unit, from, to) * 2 > to - from + 1)
  return hasMostLines ? symbolAt(widest.inner, from, to) : widest.symbol
}
