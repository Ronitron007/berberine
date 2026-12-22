/**
 * The output types of the actions of a widget (`contract.returns`): the JSON Schema of what each action gives back, read
 * from the TypeScript return type of its handler. The author writes no output schema.
 *
 * The declared `WidgetAction.handler` gives `unknown`, so the reader takes the type of each handler expression in the
 * `ctx.widgets.register({ actions: [...] })` call. An action that is not an object literal there, such as one from
 * `ctx.slot.actions()`, gives the result type of its `WidgetAction<S, A, R>`.
 *
 * It makes a whole TypeScript program, about 0.6 s of synchronous work, so the host runs it in `output-child.ts`.
 * @module @berberine/mcp/output-schema
 */
import { dirname } from 'node:path'
import ts from 'typescript'

/** A JSON Schema of draft 2020-12, the draft that `z.toJSONSchema` gives for `args`. */
export type JsonSchema = Record<string, unknown>

/**
 * The output types of one widget. The schemas share `$defs`, so a type that many actions give, such as the state, is
 * there one time. A `$ref` is `#/$defs/<name>`, and it resolves against this object and against the answer of
 * `widget_describe`.
 */
export interface WidgetReturns {
  returns: Record<string, JsonSchema>
  $defs: Record<string, JsonSchema>
}

/** What the reader found. */
export interface OutputTypes extends WidgetReturns {
  /**
   * What an action gives whose type does not give its name, such as `name: 'sync' + i`. An action of the running widget
   * that is not in `returns` is one of these.
   */
  rest: JsonSchema | undefined
  /** The actions with no output type: their type is or holds a refused part. They are not in `returns`. */
  refused: string[]
  /** `file:line:column: text` for each refusal. Empty when each action has a schema. */
  diagnostics: string[]
}

/** Whether `register` of this type registers a widget: the interface of `widget.d.ts`, and the class of the runtime. */
const isRegistrar = (name: string): boolean => name === 'Widgets' || name === 'WidgetsService'
/** A generic type can contain a new type at each level. The reader stops there. */
const MAX_DEPTH = 40

/** Makes the JSON Schema of each result type of one widget. */
class Converter {
  /** The named types, for the `$ref` of each schema. */
  readonly defs: Record<string, JsonSchema> = {}
  private refusals: string[] = []
  /** The definitions that hold a refused part, and whether the type that is read now uses one. */
  private readonly holed = new Set<string>()
  private usesHoled = false
  /** The definition of each named type, and of each type that is open now. */
  private readonly refs = new Map<ts.Type, { name: string, used: boolean }>()
  private readonly names = new Set<string>()

  private readonly checker: ts.TypeChecker

  constructor(checker: ts.TypeChecker) {
    this.checker = checker
  }

  /**
   * The schema of `type`. `refusals` are the paths that have no schema, each with the reason. `whole` is false also
   * when the type uses a definition with such a path, which an earlier type reported.
   */
  convert(type: ts.Type): { schema: JsonSchema, refusals: string[], whole: boolean } {
    this.refusals = []
    this.usesHoled = false
    const schema = this.visit(type, 'result', 0)
    return { schema, refusals: this.refusals, whole: this.refusals.length === 0 && !this.usesHoled }
  }

  /** Put `schema` in `$defs` under a free name. Gives its `$ref`. */
  define(base: string, schema: JsonSchema): JsonSchema {
    const name = this.freeName(base)
    this.defs[name] = schema
    return { $ref: `#/$defs/${name}` }
  }

  private freeName(base: string): string {
    let name = base
    for (let count = 2; this.names.has(name); count += 1) name = `${base}${String(count)}`
    this.names.add(name)
    return name
  }

  private refuse(path: string, reason: string): JsonSchema {
    this.refusals.push(`${path} is ${reason}`)
    return {}
  }

  private visit(type: ts.Type, path: string, depth: number): JsonSchema {
    const F = ts.TypeFlags
    const { flags } = type
    if (depth > MAX_DEPTH) return this.refuse(path, 'a type that contains itself with no end')
    if ((flags & F.Any) !== 0) return this.refuse(path, 'any')
    if ((flags & F.Unknown) !== 0) return this.refuse(path, 'unknown')
    if ((flags & F.Never) !== 0) return { not: {} }
    // JSON has no undefined: an action that gives nothing gives null.
    if ((flags & (F.VoidLike | F.Null)) !== 0) return { type: 'null' }
    if (type.isStringLiteral() || type.isNumberLiteral()) return { const: type.value }
    if ((flags & F.BooleanLiteral) !== 0) return { const: this.checker.typeToString(type) === 'true' }
    if ((flags & F.StringLike) !== 0) return { type: 'string' }
    if ((flags & F.NumberLike) !== 0) return { type: 'number' }
    if ((flags & F.BigIntLike) !== 0) return this.refuse(path, 'a bigint, which JSON does not have')
    if ((flags & F.ESSymbolLike) !== 0) return this.refuse(path, 'a symbol, which JSON does not have')
    if (type.isUnion()) return this.named(type, () => this.union(type.types, path, depth))
    if ((flags & (F.Object | F.Intersection)) !== 0) return this.objectLike(type, path, depth)
    const bound = this.checker.getBaseConstraintOfType(type)
    if (bound !== undefined && bound !== type) return this.visit(bound, path, depth + 1)
    if ((flags & F.NonPrimitive) !== 0) return { type: ['object', 'array'] }
    return this.refuse(path, 'unknown')
  }

  private union(types: readonly ts.Type[], path: string, depth: number): JsonSchema {
    const isBoolean = (type: ts.Type): boolean => (type.flags & ts.TypeFlags.BooleanLiteral) !== 0
    const both = types.filter(isBoolean).length === 2
    const parts = types.filter((type) => !both || !isBoolean(type)).map((type) => this.visit(type, path, depth + 1))
    if (both) parts.push({ type: 'boolean' })
    if (parts.length > 1 && parts.every((part) => 'const' in part)) return { enum: parts.map((part) => part.const) }
    return parts.length === 1 && parts[0] !== undefined ? parts[0] : { anyOf: parts }
  }

  private objectLike(type: ts.Type, path: string, depth: number): JsonSchema {
    const { checker } = this
    // A branded primitive, such as `string & { __brand: 'Id' }`, is its primitive in JSON.
    const primitive = type.isIntersection() ? type.types.find((part) => (part.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike)) !== 0) : undefined
    if (primitive !== undefined) return this.visit(primitive, path, depth + 1)
    if (type.getCallSignatures().length > 0) return this.refuse(path, 'a function, which JSON does not have')
    // JSON.stringify writes what toJSON gives, for example the text of a Date.
    const toJson = type.getProperty('toJSON')
    const writer = toJson === undefined ? undefined : checker.getTypeOfSymbol(toJson).getCallSignatures()[0]
    if (writer !== undefined) return this.visit(checker.getReturnTypeOfSignature(writer), path, depth + 1)
    return this.named(type, () => {
      if (checker.isTupleType(type)) return this.tuple(type as ts.TupleTypeReference, path, depth)
      if (checker.isArrayType(type)) {
        const item = checker.getTypeArguments(type as ts.TypeReference)[0]
        return { type: 'array', items: item === undefined ? {} : this.visit(item, `${path}[]`, depth + 1) }
      }
      return this.object(type, path, depth)
    })
  }

  private tuple(type: ts.TupleTypeReference, path: string, depth: number): JsonSchema {
    const items = this.checker.getTypeArguments(type)
    if (type.target.elementFlags.some((flag) => (flag & ts.ElementFlags.Variable) !== 0)) {
      return { type: 'array', items: this.union(items, `${path}[]`, depth + 1), minItems: type.target.minLength }
    }
    return { type: 'array', prefixItems: items.map((item, index) => this.visit(item, `${path}[${String(index)}]`, depth + 1)), minItems: type.target.minLength, maxItems: items.length }
  }

  /**
   * An object stays open: a value can have more keys than its type says, for example state that an older version of the
   * widget stored.
   */
  private object(type: ts.Type, path: string, depth: number): JsonSchema {
    const { checker } = this
    const properties: Record<string, JsonSchema> = {}
    const required: string[] = []
    for (const property of checker.getPropertiesOfType(type)) {
      const name = property.getName()
      // JSON.stringify leaves out a symbol key.
      if (name.startsWith('__@')) continue
      const declared = checker.getTypeOfSymbol(property)
      const all = declared.isUnion() ? declared.types : [declared]
      const present = all.filter((part) => (part.flags & ts.TypeFlags.VoidLike) === 0)
      const optional = (property.flags & ts.SymbolFlags.Optional) !== 0 || present.length < all.length
      if (!optional) required.push(name)
      // An optional key whose type is only undefined, as a union of object literals gives it, is never there.
      const [only] = present
      if (only === undefined || (optional && (only.flags & ts.TypeFlags.Never) !== 0)) continue
      const at = /^[A-Za-z_$][\w$]*$/.test(name) ? `${path}.${name}` : `${path}[${JSON.stringify(name)}]`
      properties[name] = present.length === all.length ? this.visit(declared, at, depth + 1) : this.union(present, at, depth + 1)
    }
    const index = checker.getIndexInfosOfType(type)[0]
    return {
      type: 'object',
      ...(Object.keys(properties).length === 0 ? {} : { properties }),
      ...(required.length === 0 ? {} : { required }),
      ...(index === undefined ? {} : { additionalProperties: this.visit(index.type, `${path}[key]`, depth + 1) }),
    }
  }

  /**
   * A type that the author named goes to `$defs` under its name. A type with no name goes there only when it contains
   * itself. Two types can have one name, so the key is the type.
   */
  private named(type: ts.Type, make: () => JsonSchema): JsonSchema {
    const known = this.refs.get(type)
    if (known !== undefined) {
      known.used = true
      if (this.holed.has(known.name)) this.usesHoled = true
      return { $ref: `#/$defs/${known.name}` }
    }
    const given = this.givenName(type)
    const name = this.freeName(given ?? 'Type')
    const ref = { name, used: given !== undefined }
    this.refs.set(type, ref)
    const before = this.refusals.length
    const schema = make()
    if (ref.used) {
      if (this.refusals.length > before || this.usesHoled) this.holed.add(name)
      this.defs[name] = schema
      return { $ref: `#/$defs/${name}` }
    }
    this.refs.delete(type)
    this.names.delete(name)
    return schema
  }

  /** The name of an interface, a class, or an alias of the author. A generic of the library, such as Partial<X>, has none. */
  private givenName(type: ts.Type): string | undefined {
    if (type.aliasSymbol !== undefined) return type.aliasTypeArguments === undefined ? type.aliasSymbol.getName() : undefined
    if (this.checker.isArrayType(type) || this.checker.isTupleType(type)) return undefined
    const symbol = type.getSymbol()
    return symbol !== undefined && (symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.Class)) !== 0 && this.checker.getTypeArguments(type as ts.TypeReference).length === 0 ? symbol.getName() : undefined
  }
}

/** One action of the `actions` value: where it is, each name that its type gives, and the type of its handler. */
interface FoundAction {
  node: ts.Node
  /** Empty for a name whose type is `string`. */
  names: string[]
  handler: ts.Type | undefined
}

/** The expression with no `as const`, `satisfies`, `!`, or parentheses around it. An `as T` stays: it sets the type. */
function plain(node: ts.Expression): ts.Expression {
  if (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) return plain(node.expression)
  if (ts.isAsExpression(node) && ts.isConstTypeReference(node.type)) return plain(node.expression)
  return node
}

/** Finds the actions of a definition. */
class ActionReader {
  private readonly checker: ts.TypeChecker

  constructor(checker: ts.TypeChecker) {
    this.checker = checker
  }

  /** The literal behind `node`: a `const` with no type annotation gives its initializer, so its handlers keep their types. */
  private source(node: ts.Expression): ts.Expression {
    const inner = plain(node)
    if (!ts.isIdentifier(inner)) return inner
    let symbol = this.checker.getSymbolAtLocation(inner)
    if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) symbol = this.checker.getAliasedSymbol(symbol)
    const declaration = symbol?.valueDeclaration
    if (declaration === undefined || !ts.isVariableDeclaration(declaration) || declaration.initializer === undefined || declaration.type !== undefined) return inner
    return (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) === 0 ? inner : this.source(declaration.initializer)
  }

  /** The expression of the property `key` of an object literal, or its method. */
  private property(literal: ts.ObjectLiteralExpression, key: string): ts.Expression | ts.MethodDeclaration | undefined {
    for (const item of literal.properties) {
      if (item.name === undefined || !(ts.isIdentifier(item.name) || ts.isStringLiteral(item.name)) || item.name.text !== key) continue
      if (ts.isPropertyAssignment(item)) return item.initializer
      if (ts.isShorthandPropertyAssignment(item)) return item.name
      if (ts.isMethodDeclaration(item)) return item
    }
    return undefined
  }

  /** The type of `node`. The name of a shorthand property gives the type of the value that it names. */
  private typeOf(node: ts.Node): ts.Type {
    const value = ts.isShorthandPropertyAssignment(node.parent) ? this.checker.getShorthandAssignmentValueSymbol(node.parent) : undefined
    return value === undefined ? this.checker.getTypeAtLocation(node) : this.checker.getTypeOfSymbolAtLocation(value, node)
  }

  private literalNames(type: ts.Type): string[] {
    const names = (type.isUnion() ? type.types : [type]).map((part) => part.isStringLiteral() ? part.value : undefined)
    return names.every((name) => name !== undefined) ? names : []
  }

  /** The actions of a value that is not a literal here, from its type. */
  private fromType(type: ts.Type, node: ts.Node): FoundAction[] {
    // The items of an empty list, such as the other side of `condition ? [action] : []`.
    if ((type.flags & ts.TypeFlags.Never) !== 0) return []
    if (type.isUnion()) return type.types.flatMap((part) => this.fromType(part, node))
    if (this.checker.isTupleType(type) || this.checker.isArrayType(type)) {
      return this.checker.getTypeArguments(type as ts.TypeReference).flatMap((part) => this.fromType(part, node))
    }
    const name = type.getProperty('name')
    const handler = type.getProperty('handler')
    return [{
      node,
      names: name === undefined ? [] : this.literalNames(this.checker.getTypeOfSymbolAtLocation(name, node)),
      handler: handler === undefined ? undefined : this.checker.getTypeOfSymbolAtLocation(handler, node),
    }]
  }

  private action(node: ts.Expression): FoundAction[] {
    const literal = this.source(node)
    if (!ts.isObjectLiteralExpression(literal)) return this.fromType(this.checker.getTypeAtLocation(literal), node)
    const name = this.property(literal, 'name')
    const handler = this.property(literal, 'handler')
    if (name === undefined || handler === undefined) return this.fromType(this.checker.getTypeAtLocation(literal), node)
    return [{ node: handler, names: this.literalNames(this.typeOf(name)), handler: this.typeOf(handler) }]
  }

  private list(node: ts.Expression): FoundAction[] {
    const literal = this.source(node)
    if (!ts.isArrayLiteralExpression(literal)) return this.fromType(this.checker.getTypeAtLocation(literal), node)
    return literal.elements.flatMap((element) => ts.isSpreadElement(element) ? this.list(element.expression) : this.action(element))
  }

  /** The actions of the definition `node`, the argument of `register`. */
  definition(node: ts.Expression): FoundAction[] {
    const literal = this.source(node)
    const actions = ts.isObjectLiteralExpression(literal) ? this.property(literal, 'actions') : undefined
    if (actions !== undefined && !ts.isMethodDeclaration(actions)) {
      if (!ts.isShorthandPropertyAssignment(actions.parent)) return this.list(actions)
      const value = this.checker.getShorthandAssignmentValueSymbol(actions.parent)?.valueDeclaration
      if (value !== undefined && ts.isVariableDeclaration(value) && value.type === undefined && value.initializer !== undefined) return this.list(value.initializer)
      return this.fromType(this.typeOf(actions), node)
    }
    const type = this.checker.getTypeAtLocation(literal).getProperty('actions')
    return type === undefined ? [] : this.fromType(this.checker.getTypeOfSymbolAtLocation(type, node), node)
  }
}

/** The calls of `ctx.widgets.register` in `node`. */
function registerCalls(checker: ts.TypeChecker, node: ts.Node, found: ts.CallExpression[] = []): ts.CallExpression[] {
  if (ts.isCallExpression(node)) {
    const owner = checker.getResolvedSignature(node)?.declaration?.parent
    if (owner !== undefined && (ts.isInterfaceDeclaration(owner) || ts.isClassDeclaration(owner)) && owner.name !== undefined && isRegistrar(owner.name.text)
      && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'register') found.push(node)
  }
  ts.forEachChild(node, (child) => { registerCalls(checker, child, found) })
  return found
}

/**
 * Read the output type of each action that the sources of a TypeScript project register.
 * @param tsconfig - the tsconfig of the project.
 * @param sourceDir - only the files in this folder are searched for `register`.
 */
export function outputTypes(tsconfig: string, sourceDir: string): OutputTypes {
  const parsed = ts.getParsedCommandLineOfConfigFile(tsconfig, { noEmit: true, composite: false, incremental: false }, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => { throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')) },
  })
  if (parsed === undefined) throw new Error(`no tsconfig at ${tsconfig}`)
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options, projectReferences: parsed.projectReferences ?? [] })
  const checker = program.getTypeChecker()
  const reader = new ActionReader(checker)
  const converter = new Converter(checker)
  const found = new Map<string | undefined, JsonSchema[]>()
  const refused = new Set<string | undefined>()
  const diagnostics = new Set<string>()
  const report = (node: ts.Node, text: string): void => {
    const file = node.getSourceFile()
    const { line, character } = file.getLineAndCharacterOfPosition(node.getStart(file))
    diagnostics.add(`${file.fileName}:${String(line + 1)}:${String(character + 1)}: ${text}`)
  }
  const read = ({ node, names, handler }: FoundAction): void => {
    const signature = handler?.getCallSignatures()[0]
    const type = signature === undefined ? undefined : checker.getReturnTypeOfSignature(signature)
    const { schema, refusals, whole } = type === undefined ? { schema: {}, refusals: ['result is unknown'], whole: false } : converter.convert(checker.getAwaitedType(type) ?? type)
    const label = names.length === 0 ? 'an action of this list' : `action ${names.join(', ')}`
    for (const refusal of refusals) report(node, `${label}: ${refusal}`)
    for (const name of names.length === 0 ? [undefined] : names) {
      if (!whole) refused.add(name)
      const schemas = found.get(name) ?? []
      if (!schemas.some((one) => JSON.stringify(one) === JSON.stringify(schema))) schemas.push(schema)
      found.set(name, schemas)
    }
  }
  let calls = 0
  for (const file of program.getSourceFiles()) {
    if (file.isDeclarationFile || !`${dirname(file.fileName)}/`.startsWith(`${sourceDir}/`)) continue
    for (const call of registerCalls(checker, file)) {
      calls += 1
      const [definition] = call.arguments
      if (definition !== undefined) for (const action of reader.definition(definition)) read(action)
    }
  }
  if (calls === 0) diagnostics.add('no call of ctx.widgets.register in the sources, so no action has a return type')
  // Two actions can have one name in the types, for example when a filter takes one of them away at run time.
  const either = (schemas: JsonSchema[] | undefined): JsonSchema | undefined => schemas === undefined || schemas.length < 2 ? schemas?.[0] : { anyOf: schemas }
  for (const name of refused) found.delete(name)
  const others = either(found.get(undefined))
  const rest = others === undefined || '$ref' in others ? others : converter.define('OtherResult', others)
  found.delete(undefined)
  return { returns: Object.fromEntries([...found].map(([name, schemas]) => [name, either(schemas) ?? {}])) as Record<string, JsonSchema>, $defs: converter.defs, rest, refused: [...refused].filter((name) => name !== undefined), diagnostics: [...diagnostics] }
}
