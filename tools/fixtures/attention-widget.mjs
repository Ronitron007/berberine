export const ATTENTION_THROW_TEXT = 'askThenThrow throws after w.attention()'
export const ASK_LATER_MS = 200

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
