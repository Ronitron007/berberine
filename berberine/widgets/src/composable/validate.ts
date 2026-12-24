import { walkAST, type ASTNode, type ElementNode, type ParseResult } from '@openuidev/lang-core'
import type { PortRef, ReadyCatalog } from './catalog.ts'
import type { ActionKind, ActionKinds, Check } from './types.ts'

export interface Rules {
  readonly ports: readonly string[]
  readonly actions: ActionKinds
}

const AST_KINDS: readonly string[] = ['Comp', 'Str', 'Num', 'Bool', 'Null', 'Arr', 'Obj', 'Ref', 'Ph', 'StateRef', 'RuntimeRef', 'BinOp', 'UnaryOp', 'Ternary', 'Member', 'Index', 'Assign']
const NOT_LITERAL = 'must be written out, a port id in quotes, not an expression or a variable'

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isElement = (value: unknown): value is ElementNode => isRecord(value) && value.type === 'element' && typeof value.typeName === 'string'
const isAst = (value: unknown): value is ASTNode => isRecord(value) && typeof value.k === 'string' && AST_KINDS.includes(value.k)

export function validate(catalog: ReadyCatalog, text: string, rules: Rules): Check {
  const result = catalog.parser.parse(text)
  const errors = [...parserErrors(result), ...portErrors(catalog, result, rules.ports), ...toolErrors(result, rules.actions)]
  return { ok: errors.length === 0, errors }
}

function parserErrors(result: ParseResult): string[] {
  const errors: string[] = []
  for (const error of result.meta.errors) {
    if (error.code === 'no-root') errors.push('the text has no root statement. Start with: root = Card([...])')
    else if (error.severity !== 'warning') errors.push(`${error.code}: ${error.message}`)
  }
  if (result.meta.incomplete) errors.push('the text is not complete: a bracket, a quote, or a call is not closed')
  if (result.meta.unresolved.length > 0) errors.push(`these names are used but never defined: ${result.meta.unresolved.join(', ')}`)
  if (result.root === null && !result.meta.errors.some((error) => error.code === 'no-root')) errors.push('the text has no root statement. Start with: root = Card([...])')
  return errors
}

function portErrors(catalog: ReadyCatalog, result: ParseResult, ports: readonly string[]): string[] {
  const known = new Set(ports)
  const errors: string[] = []
  const id = (value: unknown, where: string): void => {
    if (typeof value === 'string') {
      if (!known.has(value)) errors.push(`${where}: there is no port "${value}". The ports are: ${ports.join(', ')}`)
    } else if (value !== undefined && value !== null) errors.push(`${where} ${NOT_LITERAL}`)
  }
  const element = (node: ElementNode, dynamic: boolean): void => {
    for (const ref of catalog.ports[node.typeName] ?? []) refErrors(node, ref, dynamic, id, errors)
  }
  const expression = (ast: ASTNode): void => {
    walkAST(ast, (node) => {
      if (node.k === 'Comp' && (catalog.ports[node.name]?.length ?? 0) > 0) errors.push(`${node.name}: a slot part inside an expression can not be checked. Write it out as a child`)
    })
  }
  walk(result.root, false, element, expression)
  if (result.rootExpression !== undefined) expression(result.rootExpression)
  return errors
}

function refErrors(node: ElementNode, ref: PortRef, dynamic: boolean, id: (value: unknown, where: string) => void, errors: string[]): void {
  const value = node.props[ref.key]
  const where = `${node.typeName} ${ref.key}`
  if (ref.kind === 'prop') {
    id(value, where)
    return
  }
  if (value === undefined || value === null) return
  if (ref.kind === 'arrayField') {
    if (!Array.isArray(value)) {
      errors.push(`${where} ${NOT_LITERAL}`)
      return
    }
    value.forEach((item, index) => {
      if (isRecord(item) && !(dynamic && isAst(item))) id(item[ref.field], `${where}[${String(index)}].${ref.field}`)
      else errors.push(`${where}[${String(index)}] ${NOT_LITERAL}`)
    })
    return
  }
  if (!isRecord(value) || (dynamic && isAst(value))) {
    errors.push(`${where} ${NOT_LITERAL}`)
    return
  }
  for (const key of Object.keys(value)) id(key, where)
}

function walk(value: unknown, dynamic: boolean, element: (node: ElementNode, dynamic: boolean) => void, expression: (ast: ASTNode) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, dynamic, element, expression)
  } else if (isElement(value)) {
    const inner = value.hasDynamicProps !== false
    element(value, inner)
    walk(Object.values(value.props), inner, element, expression)
  } else if (dynamic && isAst(value)) {
    expression(value)
  } else if (isRecord(value)) {
    for (const item of Object.values(value)) walk(item, dynamic, element, expression)
  }
}

function toolErrors(result: ParseResult, actions: ActionKinds): string[] {
  const one = (call: 'Query' | 'Mutation', want: ActionKind, tool: ASTNode | null, statement: string): string[] => {
    if (tool?.k !== 'Str') return [`${statement}: the action name of ${call} must be plain text in quotes`]
    const action = actions.get(tool.v)
    if (action === undefined) return [`${statement}: ${call}("${tool.v}") names no action of this widget. The actions are: ${[...actions.keys()].join(', ')}`]
    if (action.kind !== want) {
      const why = call === 'Query' ? 'A Query runs each time that the drawing shows, so it can only read' : 'A Mutation changes the state, so it names a mutation'
      return [`${statement}: ${call}("${tool.v}") names a ${action.kind}, and ${call} takes only a ${want}. ${why}.`]
    }
    return []
  }
  return [
    ...result.queryStatements.flatMap((query) => one('Query', 'query', query.toolAST, query.statementId)),
    ...result.mutationStatements.flatMap((mutation) => one('Mutation', 'mutation', mutation.toolAST, mutation.statementId)),
  ]
}
