/**
 * The fixture widget of the unit `dock.attention` (spec `dock`, part `dock.attention`), for tools/widgets-test-gate.mjs,
 * tools/widgets-dock-attention.mjs, and tools/smoke-dock-attention.mjs. The test run gate calls its actions in order:
 * - `ask` is a mutation that calls `w.attention()`. The commit of the call stores the attention.
 * - `askThenThrow` is a mutation that calls `w.attention()` and then throws. The call stores no attention.
 * - `askInQuery` is a query that calls `w.attention()`. It throws the refusal of a write.
 * - `askLater` is a mutation that starts a timer. After {@link ASK_LATER_MS}, the timer calls `ctx.widgets.attention`
 *   of its own slug, which stores at once.
 * Thus the test run gate stores two attentions: one of `ask`, and one of the timer of `askLater`.
 */

/** The text that `askThenThrow` throws. */
export const ATTENTION_THROW_TEXT = 'askThenThrow throws after w.attention()'
/** The milliseconds after which the timer of `askLater` asks. */
export const ASK_LATER_MS = 200

/** The widget source. */
export function attentionSource(slug) {
  return `import type { WidgetContext } from 'berberine:widget'

interface State { asks: number }

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Attention Check',
    about: 'A widget for a check of berberine.',
    program: 'root = Card([CardHeader("Attention Check", "Asks for the eye of the user")])',
    initialState: { asks: 0 } as State,
    actions: [
      {
        name: 'ask',
        kind: 'mutation',
        description: 'Ask for attention.',
        handler: (_args, w) => {
          w.attention()
          return 'asked'
        },
      },
      {
        name: 'askThenThrow',
        kind: 'mutation',
        description: 'Ask for attention, and then throw.',
        handler: (_args, w) => {
          w.attention()
          throw new Error('${ATTENTION_THROW_TEXT}')
        },
      },
      {
        name: 'askInQuery',
        kind: 'query',
        description: 'Ask for attention in a query.',
        handler: (_args, w) => {
          w.attention()
          return 'asked'
        },
      },
      {
        name: 'askLater',
        kind: 'mutation',
        description: 'Ask for attention from a timer.',
        handler: () => {
          ctx.timeout(() => {
            ctx.widgets.attention('${slug}').catch((error: unknown) => { ctx.logger.warn('attention-check: the attention failed', error) })
          }, ${String(ASK_LATER_MS)})
          return 'scheduled'
        },
      },
    ],
  })
}
`
}
