/**
 * The fixture widget of the unit `slot.host` (composable slot), for tools/widgets-test-gate.mjs. It goes through the real
 * creation path: the gates bundle it with esbuild, and the test run process loads the bundle with the stand-in `widgets`
 * service. Its state comes from `ctx.slot.start` with a first drawing, and its actions from `ctx.slot.actions`, so `apply`
 * fails when the stand-in has no `ctx.slot`. The test run calls each action with `{}` and skips each action whose args
 * schema refuses `{}`, such as `draw`. Thus the query `probe` takes `{}`: from inside the built bundle, it checks one
 * program with an unknown port and one good program with `ctx.slot.check`, and throws unless the first is refused with an
 * unknown-port error and the second passes. With `first` set to a bad drawing, `apply` must throw in the test run.
 */

/** The text of a first drawing that passes the check. */
export const GOOD_FIRST = 'root = Card([Row([Knob("cutoff", "Cutoff"), OnOff("arrows", "Arrows")]), Compare()])'
/** The text of a first drawing with a port that the widget does not have. */
export const BAD_FIRST = 'root = Card([Knob("nowhere")])'

/** The widget source. `first` is the text of the first drawing of `ctx.slot.start`. */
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
