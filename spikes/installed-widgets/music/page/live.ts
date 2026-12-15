/**
 * A small evaluator of Strudel code that uses no `eval` and no `Function`. The page policy of a widget
 * (`script-src 'self'`) blocks both, and Strudel's own `evaluate` calls `Function(body)()`. This file walks the acorn
 * syntax tree of the code and calls the Strudel functions of `scope` itself. It knows the subset of JavaScript that
 * Strudel code uses: method chains, strings (each one is mini-notation, by `miniAllStrings`), numbers, arrays,
 * objects, arrow functions, arithmetic, `const` and `let`, and `$:` labels.
 * The host half and the page each have a copy of this file. Neither copy imports a package: the caller gives
 * the parser and the scope.
 */

/** One node of the acorn tree. */
export interface AstNode { type: string, start: number, end: number, [key: string]: unknown }

/** What the evaluator needs from its caller. */
export interface LiveLibs {
  parse: (code: string) => AstNode
  /** The Strudel names that the code can use, such as `note`, `s`, `stack`, and `sine`. */
  scope: Record<string, unknown>
  isPattern: (value: unknown) => boolean
  stack: (...patterns: unknown[]) => unknown
}

/** The result of one evaluation. */
export interface LiveResult {
  pattern: unknown
  /** Cycles per second, when the code calls `setcps` or `setcpm`. */
  cps?: number
  /** The labels of the `$:` blocks, in order. A label that starts with `_` is muted and not in the pattern. */
  blocks: string[]
}

/** An error with the place in the code. */
export class LiveError extends Error {
  readonly at: { line: number, column: number } | undefined
  constructor(message: string, at?: { line: number, column: number }) {
    super(at === undefined ? message : `line ${String(at.line)}, column ${String(at.column)}: ${message}`)
    this.at = at
  }
}

/** The property names that could reach the Function constructor or the prototypes. */
const BLOCKED = new Set(['constructor', '__proto__', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__', 'call', 'apply', 'bind'])
/** The most nodes one evaluation visits. A loop is not part of the subset, but recursion through arrow functions is. */
const MAX_STEPS = 200_000

type Env = Map<string, unknown>

export function createLive(libs: LiveLibs): (code: string) => LiveResult {
  return (code: string): LiveResult => {
    let tree: AstNode
    try {
      tree = libs.parse(code)
    } catch (error) {
      const loc = (error as { loc?: { line: number, column: number } }).loc
      throw new LiveError(`syntax: ${error instanceof Error ? error.message.replace(/ \(\d+:\d+\)$/, '') : String(error)}`, loc === undefined ? undefined : { line: loc.line, column: loc.column + 1 })
    }
    let steps = 0
    let cps: number | undefined
    const where = (node: AstNode): { line: number, column: number } => {
      const before = code.slice(0, node.start).split('\n')
      return { line: before.length, column: before.at(-1)!.length + 1 }
    }
    const fail = (node: AstNode, message: string): never => { throw new LiveError(message, where(node)) }
    const own = (scope: Record<string, unknown>, key: string): boolean => Object.prototype.hasOwnProperty.call(scope, key)
    const local: Record<string, unknown> = {
      setcps: (value: unknown) => { cps = Number(value); return undefined },
      setcpm: (value: unknown) => { cps = Number(value) / 60; return undefined },
      setCps: (value: unknown) => { cps = Number(value); return undefined },
      hush: () => undefined,
      samples: () => { throw new Error('samples() is not available: the page may not fetch from the network. Use the built-in synth sounds (see guide).') },
    }
    const lookup = (node: AstNode, name: string, env: Env): unknown => {
      for (let e: Env | undefined = env; e !== undefined; e = e.get('\u0000parent') as Env | undefined) if (e.has(name)) return e.get(name)
      if (own(local, name)) return local[name]
      if (own(libs.scope, name)) return libs.scope[name]
      if (name === 'Math') return Math
      if (name === 'undefined') return undefined
      return fail(node, `${name} is not a Strudel function or a name of this code. Call guide for the names`)
    }
    const key = (node: AstNode, computed: boolean, env: Env): string | number => {
      if (!computed) return (node as unknown as { name: string }).name
      const value = run(node, env)
      if (typeof value !== 'number' && typeof value !== 'string') return fail(node, 'a computed member needs a number or a string')
      return value
    }
    const member = (node: AstNode, env: Env): { object: unknown, value: unknown } => {
      const object = run(node.object as AstNode, env)
      const name = key(node.property as AstNode, node.computed === true, env)
      if (typeof name === 'string' && BLOCKED.has(name)) fail(node, `the property ${name} is not allowed`)
      if (object === null || object === undefined) fail(node, `cannot read ${String(name)} of ${String(object)}`)
      const value = (object as Record<string | number, unknown>)[name]
      if (value === Function || value === Object.getPrototypeOf(async () => undefined).constructor) fail(node, 'the Function constructor is not allowed')
      return { object, value }
    }
    const arrow = (node: AstNode, env: Env): ((...args: unknown[]) => unknown) => {
      const params = node.params as AstNode[]
      for (const p of params) if (p.type !== 'Identifier') fail(p, 'an arrow function takes plain names as parameters')
      return (...args: unknown[]) => {
        const inner: Env = new Map([['\u0000parent', env]])
        params.forEach((p, i) => inner.set((p as unknown as { name: string }).name, args[i]))
        const body = node.body as AstNode
        if (body.type !== 'BlockStatement') return run(body, inner)
        for (const statement of body.body as AstNode[]) {
          if (statement.type === 'ReturnStatement') return statement.argument === null ? undefined : run(statement.argument as AstNode, inner)
          declare(statement, inner)
        }
        return undefined
      }
    }
    const binary = (node: AstNode, op: string, a: unknown, b: unknown): unknown => {
      const x = a as number
      const y = b as number
      switch (op) {
        case '+': return (a as string) + (b as string)
        case '-': return x - y
        case '*': return x * y
        case '/': return x / y
        case '%': return x % y
        case '**': return x ** y
        case '<': return x < y
        case '>': return x > y
        case '<=': return x <= y
        case '>=': return x >= y
        case '===': case '==': return a === b
        case '!==': case '!=': return a !== b
        default: return fail(node, `the operator ${op} is not part of the Strudel subset`)
      }
    }
    function run(node: AstNode, env: Env): unknown {
      if (++steps > MAX_STEPS) fail(node, `the code took more than ${String(MAX_STEPS)} steps`)
      switch (node.type) {
        case 'Literal': {
          if (node.regex !== undefined) return fail(node, 'a regular expression is not part of the Strudel subset')
          return node.value
        }
        case 'TemplateLiteral': {
          const quasis = node.quasis as AstNode[]
          const exprs = node.expressions as AstNode[]
          let out = ''
          quasis.forEach((q, i) => {
            out += (q.value as { cooked: string }).cooked
            if (i < exprs.length) out += String(run(exprs[i]!, env))
          })
          return out
        }
        case 'Identifier': return lookup(node, node.name as string, env)
        case 'ArrayExpression': return (node.elements as (AstNode | null)[]).map((e) => (e === null ? undefined : e.type === 'SpreadElement' ? fail(e, 'spread is not part of the Strudel subset') : run(e, env)))
        case 'ObjectExpression': {
          const out: Record<string, unknown> = {}
          for (const p of node.properties as AstNode[]) {
            if (p.type !== 'Property' || p.computed === true || p.kind !== 'init') fail(p, 'an object takes plain keys')
            const k = p.key as AstNode
            const name = k.type === 'Identifier' ? k.name as string : String(k.value)
            if (BLOCKED.has(name)) fail(k, `the key ${name} is not allowed`)
            out[name] = run(p.value as AstNode, env)
          }
          return out
        }
        case 'MemberExpression': return member(node, env).value
        case 'ChainExpression': return run(node.expression as AstNode, env)
        case 'CallExpression': {
          const callee = node.callee as AstNode
          const args = (node.arguments as AstNode[]).map((a) => (a.type === 'SpreadElement' ? fail(a, 'spread is not part of the Strudel subset') : run(a, env)))
          let self: unknown
          let fn: unknown
          if (callee.type === 'MemberExpression') ({ object: self, value: fn } = member(callee, env))
          else fn = run(callee, env)
          if (typeof fn !== 'function') {
            const name = callee.type === 'MemberExpression' ? String(key(callee.property as AstNode, callee.computed === true, env)) : callee.type === 'Identifier' ? callee.name as string : 'this'
            return fail(callee, `${name} is not a function${callee.type === 'MemberExpression' ? ' of this value' : ''}`)
          }
          try {
            return (fn as (...a: unknown[]) => unknown).apply(self, args)
          } catch (error) {
            if (error instanceof LiveError) throw error
            return fail(node, error instanceof Error ? error.message : String(error))
          }
        }
        case 'ArrowFunctionExpression': return arrow(node, env)
        case 'UnaryExpression': {
          const v = run(node.argument as AstNode, env)
          switch (node.operator) {
            case '-': return -(v as number)
            case '+': return +(v as number)
            case '!': return !v
            default: return fail(node, `the operator ${String(node.operator)} is not part of the Strudel subset`)
          }
        }
        case 'BinaryExpression': return binary(node, node.operator as string, run(node.left as AstNode, env), run(node.right as AstNode, env))
        case 'LogicalExpression': {
          const a = run(node.left as AstNode, env)
          if (node.operator === '&&') return a ? run(node.right as AstNode, env) : a
          if (node.operator === '||') return a ? a : run(node.right as AstNode, env)
          return a ?? run(node.right as AstNode, env)
        }
        case 'ConditionalExpression': return run(node.test as AstNode, env) ? run(node.consequent as AstNode, env) : run(node.alternate as AstNode, env)
        case 'SequenceExpression': { let v: unknown; for (const e of node.expressions as AstNode[]) v = run(e, env); return v }
        default: return fail(node, `${node.type} is not part of the Strudel subset (chains, strings, numbers, arrays, arrow functions, const, and $: blocks)`)
      }
    }
    /** Run one statement that is not an expression. Gives true when it handled the statement. */
    function declare(node: AstNode, env: Env): boolean {
      if (node.type === 'EmptyStatement') return true
      if (node.type === 'VariableDeclaration') {
        for (const d of node.declarations as AstNode[]) {
          const id = d.id as AstNode
          if (id.type !== 'Identifier') fail(id, 'a declaration takes one plain name')
          env.set(id.name as string, d.init === null ? undefined : run(d.init as AstNode, env))
        }
        return true
      }
      if (node.type === 'ExpressionStatement') { run(node.expression as AstNode, env); return true }
      return fail(node, `${node.type} is not part of the Strudel subset`)
    }

    const env: Env = new Map()
    const blocks: string[] = []
    const labelled: unknown[] = []
    let last: unknown
    let lastNode: AstNode | undefined
    for (const statement of tree.body as AstNode[]) {
      if (statement.type === 'LabeledStatement') {
        const label = (statement.label as { name: string }).name
        const body = statement.body as AstNode
        if (body.type !== 'ExpressionStatement') fail(body, `the block ${label}: takes one pattern expression`)
        const value = run(body.expression as AstNode, env)
        blocks.push(label)
        if (label.startsWith('_')) continue
        if (!libs.isPattern(value)) fail(body, `the block ${label}: gives no pattern`)
        labelled.push(value)
      } else if (statement.type === 'ExpressionStatement') {
        last = run(statement.expression as AstNode, env)
        lastNode = statement
      } else declare(statement, env)
    }
    if (blocks.length > 0) return { pattern: labelled.length === 0 ? libs.stack() : libs.stack(...labelled), cps, blocks }
    if (lastNode === undefined) throw new LiveError('the code has no pattern. Write a pattern expression, such as note("c3 e3 g3").s("sawtooth")')
    if (!libs.isPattern(last)) fail(lastNode, 'the last expression is not a pattern')
    return { pattern: last, cps, blocks }
  }
}
