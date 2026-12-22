/**
 * Fixtures of `contract.returns` for tools/widgets-test-gate.mjs and tools/widgets-create.mjs: a widget whose actions
 * give an object, a Promise of an object, a union, and the named state type. `lie` writes, and then gives a value that a
 * cast hides from the type checker, so only the check at run time sees that it does not match.
 */

/** The source of `src/index.ts`. `extra` is the text of one more action. */
export function returnsSource(slug, extra = '') {
  return `import type { WidgetContext } from 'berberine:widget'

interface State { count: number, note?: string }

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Returns',
    about: 'A widget for a check of berberine.',
    program: 'root = Stack([])',
    initialState: { count: 0 } as State,
    actions: [
      { name: 'object', kind: 'query', description: 'Check object.', handler: (_args, w) => ({ twice: w.state.count * 2, tags: ['a'] }) },
      { name: 'promise', kind: 'query', description: 'Check promise.', handler: async () => ({ at: 1 }) },
      { name: 'union', kind: 'query', description: 'Check union.', handler: (_args, w): { ok: true, id: string } | { ok: false, reason: 'empty' } => w.state.count > 0 ? { ok: true, id: 'a' } : { ok: false, reason: 'empty' } },
      { name: 'state', kind: 'query', description: 'Check state.', handler: (_args, w) => w.state },
      { name: 'add', kind: 'mutation', description: 'Check add.', handler: (_args, w) => w.update((state) => ({ ...state, count: state.count + 1 })) },
      {
        name: 'lie',
        description: 'Check lie.',
        kind: 'mutation',
        handler: async (_args, w): Promise<{ count: number }> => {
          await w.update((state) => ({ ...state, count: 100 }))
          return JSON.parse('{ "count": "many" }') as { count: number }
        },
      },
      ${extra}
    ],
  })
}
`
}

/** An action whose result holds unknown. The gate `output` refuses it. */
export const UNKNOWN_ACTION = "{ name: 'raw', kind: 'query', description: 'Check raw.', handler: async () => { const row: unknown = JSON.parse('1'); return { rows: [row] } } },"

const object = (properties, required) => ({ type: 'object', properties, required })
const number = { type: 'number' }
const string = { type: 'string' }

/** What `widget_describe` gives as `returns` of each action, and as `$defs`. */
export const RETURNS = {
  object: object({ twice: number, tags: { type: 'array', items: string } }, ['twice', 'tags']),
  promise: object({ at: number }, ['at']),
  union: { anyOf: [object({ ok: { const: true }, id: string }, ['ok', 'id']), object({ ok: { const: false }, reason: { const: 'empty' } }, ['ok', 'reason'])] },
  state: { $ref: '#/$defs/State' },
  add: { $ref: '#/$defs/State' },
  lie: object({ count: number }, ['count']),
}
export const RETURNS_DEFS = { State: object({ count: number, note: string }, ['count']) }
