/**
 * The fixture widget of the unit `gate.query_write` (spec `commit_at_end.gate`), for tools/widgets-test-gate.mjs.
 * Each action is a query. The test run gate calls them in order, and the host refuses or takes each write the same way:
 * - `writeCtx` awaits a `ctx.widgets.update` of its own slug. The host refuses it: the query cannot write.
 * - `writeScope` awaits a `w.update`. The host refuses it.
 * - `writeLater` starts a timer that writes its own slug after the query answered. The host takes it as a new write.
 * - `readTwice` reads `w.state`, waits while the timer of `writeLater` writes, and reads `w.state` again. The host gives
 *   a query the stored state at each read, so the second read shows the write.
 * - `writeAfterTimeout` waits past its timeout, and then writes its own slug. The host refuses the write.
 * - `readCount` gives the state and the notes of the two writes outside a handler. A timer then checks them. A failure
 *   of the timer is an unhandled rejection, a fault of the report.
 */

/** The milliseconds that `writeAfterTimeout` waits: more than its own `timeoutMs` and the limit of the test run. */
const LATE_MS = 1_100
/** The delay of the timer of `writeLater`: it lands after `readTwice` read once. */
const LATER_MS = 300
/** The milliseconds that `readTwice` waits: past the timer of `writeLater`, and under the limit of the test run. */
const READ_WAIT_MS = 700

/** The widget source. */
export function queryWriteSource(slug) {
  return `import type { WidgetContext } from 'berberine:widget'

interface State { n: number, later: number }

/** The outcome of each write outside a handler: 'stored' or 'refused: <text>'. */
const notes: { later?: string, late?: string } = {}
const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const bump = (key: 'n' | 'later'): Promise<State> => ctx.widgets.update<State>('${slug}', (state) => ({ ...state, [key]: state[key] + 1 }))
  const note = (key: 'later' | 'late', write: Promise<unknown>): void => {
    void write.then(() => { notes[key] = 'stored' }, (error: unknown) => { notes[key] = \`refused: \${textOf(error)}\` })
  }
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Query write', about: 'A widget for a check of berberine.',
    program: 'root = Stack([])',
    initialState: { n: 0, later: 0 } as State,
    actions: [
      {
        name: 'writeCtx',
        kind: 'query', description: 'Write with ctx.widgets.update in a query.',
        handler: async () => {
          await bump('n')
          return 'stored'
        },
      },
      {
        name: 'writeScope',
        kind: 'query', description: 'Write with w.update in a query.',
        handler: async (_args, w) => {
          await w.update((state) => ({ ...state, n: state.n + 1 }))
          return 'stored'
        },
      },
      {
        name: 'writeLater',
        kind: 'query', description: 'Write from a timer after the query.',
        handler: () => {
          ctx.timeout(() => { note('later', bump('later')) }, ${String(LATER_MS)})
          return 'scheduled'
        },
      },
      {
        name: 'readTwice',
        kind: 'query', description: 'Read the state two times.',
        handler: async (_args, w) => {
          const before = w.state.later
          await new Promise<void>((resolve) => { ctx.timeout(resolve, ${String(READ_WAIT_MS)}) })
          return { before, after: w.state.later }
        },
      },
      {
        name: 'writeAfterTimeout',
        kind: 'query', description: 'Write after the limit of the call.',
        timeoutMs: 500,
        handler: async () => {
          await new Promise<void>((resolve) => { ctx.timeout(resolve, ${String(LATE_MS)}) })
          note('late', bump('later'))
          return 'late'
        },
      },
      {
        name: 'readCount',
        kind: 'query', description: 'Give the count.',
        handler: (_args, w) => {
          ctx.timeout(() => {
            // A failure here rejects with no handler: an unhandled rejection, a fault of the report.
            void ctx.widgets.update<State>('${slug}', (state) => {
              if (state.n !== 0 || state.later !== 1 || notes.later !== 'stored' || notes.late?.startsWith('refused') !== true) {
                throw new Error(\`query writes: \${JSON.stringify({ state, notes })}\`)
              }
              return state
            })
          }, 400)
          return { state: w.state, notes: { ...notes } }
        },
      },
    ],
  })
}
`
}
