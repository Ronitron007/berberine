/**
 * The widget with no page that `widget_template` gave before `agent_library.guide.one_way`: one file, `src/index.ts`, with
 * a program of the shared page. The tool now gives a widget with a page, but a widget with no page still installs.
 * The checks of the host, the installer, the windows, and the replays use this file as a quick widget, so they still
 * cover a widget with no page. `legacyTemplate` has the shape of the answer of a tool call: `body.files`.
 */
const SOURCE = `/**
 * A widget bundle: one widget, written in TypeScript. Change the slug, the title, the state,
 * the actions, and the program. Keep \`name\`, \`inject\`, and \`apply\`.
 * - A timer uses ctx.interval or ctx.timeout, never setTimeout or setInterval.
 * - Await each promise, or end it with .catch().
 * - The program is OpenUI Lang. Call widget_guide with mode "create" for the components.
 * - window gives the first layer and size of a new widget, for example
 *   window: { layer: 'normal', width: 400, height: 200, resizable: true, chip: 'count' }. A reinstall keeps the window
 *   as it is. chip names one key of the state: a minimised window is an item in the dock, which shows the title and
 *   the value of that key on hover.
 * - window.icon and window.color give the look of the widget, for example icon: { lucide: 'timer' } or { glyph: 'T' },
 *   and color: '#3A7BD5'. A glyph is one or two characters (at most 8 code points), never an emoji. Without them,
 *   the icon is the first letter of the title on a colour from the slug. A reinstall can change the look; a choice of
 *   the user wins.
 * - w.attention() in a mutation, or ctx.widgets.attention(SLUG) in a timer, asks for the eye of the user. It acts only
 *   while the window is minimised: its item in the dock jiggles one time and keeps a dot until the window opens.
 *   While the dot shows, a second request within 10 s does nothing. Ask for an event that needs the user, not for each write.
 * - In the app, a header of 28 points is on top of the window, and the page starts under it. The size in window is the
 *   size of the page. The header shows the title, so the program does not show the title again. The menu of the header
 *   opens over the top-right corner of the page: 184 by 106 points.
 */
import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const SLUG = '__SLUG__'

interface State {
  count: number
}

const PROGRAM = \`root = Card([Stat("Count", s.count), Row([Button("Add 1", Action([@Run(add), @Run(s)])), Button("Reset", Action([@Run(reset), @Run(s)]), "outline")])])
s = Query("get", {}, {count: 0})
add = Mutation("add", {by: 1})
reset = Mutation("reset", {})
\`

export const name = \`widget-\${SLUG}\`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: '__TITLE__',
    about: 'A widget for a check of berberine.',
    program: PROGRAM,
    initialState: { count: 0 } satisfies State as State,
    actions: [
      { name: 'get', kind: 'query', description: 'Give the count.', handler: (_args, w) => w.state },
      {
        name: 'add',
        kind: 'mutation',
        description: 'Add by to the count.',
        args: z.object({ by: z.number().int().default(1) }),
        handler: ({ by }, w) => w.update((state) => ({ count: state.count + by })),
      },
      { name: 'reset', kind: 'mutation', description: 'Set the count back to 0.', handler: (_args, w) => w.update(() => ({ count: 0 })) },
    ],
  })
}
`

/** The text of `src/index.ts` with the slug and the title filled in. */
export function legacyTemplateText(slug, title) {
  return SOURCE.replaceAll('__SLUG__', slug).replaceAll('__TITLE__', title)
}

/** The old answer of `widget_template`: `{ isError: false, body: { files: [{ path: 'src/index.ts', text }] } }`. */
export function legacyTemplate(slug, title) {
  return { isError: false, body: { files: [{ path: 'src/index.ts', text: legacyTemplateText(slug, title) }] } }
}
