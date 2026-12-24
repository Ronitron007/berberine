export const THROW_TEXT = 'writeThenThrow throws on purpose after its write'

export function commitGateSource(slug) {
  return `import type { WidgetContext } from 'berberine:widget'

interface State { touched: boolean, n: number }

/** The count of a state, read through a call, so the type check does not narrow it between two reads. */
const countOf = (state: State): number => state.n

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Commit gate',
    about: 'A widget for a check of berberine.',
    program: 'root = Stack([])',
    initialState: { touched: false, n: 0 } as State,
    actions: [
      {
        name: 'writeThenThrow',
        kind: 'mutation',
        description: 'Write, and then throw.',
        handler: async (_args, w) => {
          await w.update((state) => {
            state.touched = true
            return state
          })
          throw new Error('${THROW_TEXT}')
        },
      },
      {
        name: 'seeWrite',
        kind: 'mutation',
        description: 'Tell if the write of writeThenThrow is stored.',
        handler: (_args, w) => {
          if (w.state.touched) throw new Error('seeWrite sees the write of a call that threw')
          return 'clean'
        },
      },
      {
        name: 'draft',
        kind: 'mutation',
        description: 'Write two times and read the draft.',
        handler: async (_args, w) => {
          const next = await w.update((state) => ({ ...state, n: 1 }))
          if (next.n !== 1 || countOf(w.state) !== 1) throw new Error('w.state does not give the draft')
          await ctx.widgets.update<State>('${slug}', (state) => ({ ...state, n: state.n + 1 }))
          if (countOf(w.state) !== 2) throw new Error('ctx.widgets.update of the slug of the call did not change the draft')
          ctx.timeout(() => {
            // A failure here rejects with no handler: an unhandled rejection, a fault of the report.
            void w.update((state) => ({ ...state, n: 99 })).then(
              () => { throw new Error('a w.update after the handler ended was stored') },
              () => ctx.widgets.update<State>('${slug}', (state) => {
                if (state.n !== 2) throw new Error(\`the commit stored n = \${String(state.n)}, not 2\`)
                return state
              }),
            )
          }, 50)
          return 'drafted'
        },
      },
    ],
  })
}
`
}
