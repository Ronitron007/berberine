export const name = 'berberine-widget-built-in-name-test'
export const inject = ['widgets']

export function apply(ctx) {
  ctx.widgets.register({
    slug: 'built-in-name-test',
    title: 'Built-in name test',
    program: 'root = Card([CardHeader("Built-in name test", "Not built in")])\n',
    initialState: {},
    actions: [],
  })
}
