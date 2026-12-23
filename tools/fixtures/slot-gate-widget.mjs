export const GOOD_FIRST = 'root = Card([Row([Knob("cutoff", "Cutoff"), OnOff("arrows", "Arrows")]), Compare()])'
export const BAD_FIRST = 'root = Card([Knob("nowhere")])'

export function slotGateSource(slug, first = GOOD_FIRST) {
  return `import type { Port, WidgetContext } from 'berberine:widget'

const PORTS: Port[] = [
  { id: 'cutoff', kind: 'number', label: 'Cutoff', min: 0, max: 1, start: 0.5 },
  { id: 'arrows', kind: 'switch', label: 'Arrows', start: false },
]

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Slot gate',
    about: 'A widget for a check of berberine.',
    program: 'root = Card([])',
    initialState: ctx.slot.start(PORTS, { first: { name: 'First', text: ${JSON.stringify(first)} } }),
    actions: [
      ...ctx.slot.actions(PORTS, 'A widget of the test run gate with a slot.'),
      {
        name: 'probe',
        kind: 'query',
        description: 'Check a program with an unknown port.',
        handler: () => {
          const unknown = ctx.slot.check('root = Card([Knob("nope")])')
          if (unknown.ok || !unknown.errors.some((error) => error.includes('there is no port "nope"'))) {
            throw new Error(\`ctx.slot.check took an unknown port: \${JSON.stringify(unknown)}\`)
          }
          const known = ctx.slot.check('root = Card([Knob("cutoff"), OnOff("arrows")])')
          if (!known.ok) throw new Error(\`ctx.slot.check refused a good program: \${JSON.stringify(known)}\`)
          return unknown.errors
        },
      },
    ],
  })
}
`
}
