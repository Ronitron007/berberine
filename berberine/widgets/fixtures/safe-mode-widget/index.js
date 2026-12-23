export const name = 'berberine-widget-safe-mode-test'
export const inject = ['widgets']

export function apply(ctx) {
  ctx.widgets.register({
    slug: 'safe-mode-test',
    title: 'Safe mode test',
    program: 'root = Card([CardHeader("Safe mode test", "Not built in")])\n',
    initialState: {},
    actions: [],
  })
}
