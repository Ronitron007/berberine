/**
 * The guide of the mode `create` (spec `agent_library.guide.one_way`): one guide for the host half and the page of a
 * widget. It has no OpenUI guide: the cut section about the program is in `berberine/mcp/widget/openui-intro.md`, and no
 * tool gives it. Version B of `kit_matching` leaves out each text about parts, a brief, and needs.
 * @module @berberine/mcp/create-guide
 */
import { ALLOWED_TEXT } from './page-gate.ts'

const STEP1 = '1. Call widget_template with a slug, a title, and a brief: { summary, needs }. summary says what the widget is. needs has one non-empty line for each component. The answer has src/index.ts, the five files of page/, the parts that fit, and the props of the best part for each need that has a match. Without a brief, you get no files.'
const STEP1_B = '1. Call widget_template with a slug and a title. The answer has src/index.ts and the five files of page/.'
const STEP4 = '4. Build your component in page/library.tsx from the parts of the widget kit. Then change PROGRAM in src/index.ts to match its name, props, and query.'
const STEP4_B = '4. Build your component in page/library.tsx. Then change PROGRAM in src/index.ts to match its name, props, and query.'

/** The text about the parts of the widget kit. Version B has none of it. */
const KIT = `## Build from the widget kit

Reuse these controls for consistent behaviour. Write your own only when none fits.

@@NAMES@@

- Import a part by its file: import { Stat } from '@berberine/shell/ui/stat.tsx'.
- The answer to your brief gives the props of the parts that match. For another part, call widget_guide with mode "create" and parts, for example ["stat", "list"].
- Your component owns each value. A part shows the value that you give it, and calls back when a person changes it, for example onValueChange.
- The parts have their own look in light and dark. Use className for layout only, for example a width. A view has one Button of the variant "default". The other ones are "outline" or "ghost".

`

const GUIDE = `# Making a widget

A widget is one folder with two halves:
- src/index.ts, the host half: the state and the actions. It runs in the Node host.
- page/, the page: React components that show the state and call the actions.

An action is a query (reads the state) or a mutation (writes with w.update). The window and the agent run the same actions.

Follow the rules of design in this answer for what the window shows. A page can have a Slot, where an agent draws controls at run time. design says when and how to use it.

## Steps

@@STEP1@@
2. Write all files into one empty folder.
3. In src/index.ts, change the state and the actions. catalog is already the CATALOG_ID of page/child.tsx.
@@STEP4@@
5. Call widget_install with the absolute folder path. It runs the gates below. Code that fails a gate is not installed.
6. Check the widget: widget_describe, widget_call for each action, and widget_screenshot after each install.
7. To change the code, edit the files in source, the folder that widget_describe gives, and call widget_reload with the slug. The state stays.
8. widget_remove removes the bundle. The state stays.

# The host half: src/index.ts

It exports name, inject = ['widgets', 'timer'], and apply(ctx). apply calls ctx.widgets.register once:

\`\`\`ts
ctx.widgets.register({ slug: SLUG, title: 'My widget', about: 'What the widget is for, and when to use it.', catalog: 'my-widget@1', program: PROGRAM, initialState, actions })
\`\`\`

An agent that never saw the widget reads about and the description of each action before it uses the widget. Write one line of 1 to 300 characters for each. about says what the widget is for and when to use it. description says what the action does. When two actions look alike, say what makes each one different. The install refuses a widget without them:

\`\`\`ts
{ name: 'add', kind: 'mutation', description: 'Add by to the count.', args, handler }
\`\`\`

A mutation stores its state one time, when its handler ends. In a mutation, w.update changes the state of the call, and w.state reads it. If the handler throws or runs past its limit, the call stores nothing. For slow work, commit a status in the action. Then do the work in ctx.timeout. Use a synchronous callback that ends its promise with .catch(), and write the result with ctx.widgets.update:

\`\`\`ts
ctx.timeout(() => {
  work().then((result) => ctx.widgets.update<State>(SLUG, (state) => ({ ...state, result }))).catch((error: unknown) => { ctx.logger.error(error) })
}, 0)
\`\`\`


## Link to another widget

To follow a value of another widget, add subscriptions: { source, query, mutation }. source is its slug, and query is its query with shared: true. The host calls the mutation with { value } at the start, after each source change, and after a reconnect. Write a setter, and check value with zod. To share a value, set shared: true on a query that takes {} and gives small JSON. Share only what each widget may read.

## The program of the widget

The program puts your component in the window and gives it the state. Two lines are enough:

\`\`\`
root = Card([Steps(s.count)])
s = Query("get", {}, {count: null})
\`\`\`

"get" is a query action of src/index.ts. At first, each field of the Query is null, also with a default, and a component that reads into null throws. Make the prop nullable, and show a Skeleton or a dash for null. After a change, the queries run again.

The order of the keys in props of the component is the order of the arguments in the program. Put the optional ones last.

## Rules that the gates check

- No raw setTimeout, setInterval, setImmediate, or queueMicrotask, also not through globalThis, window, or self. Use ctx.timeout and ctx.interval: they stop with the widget.
- Await each promise, or end it with .catch(). An unhandled rejection ends the host.
- No loop without an exit, such as while (true) with no break. A loop that blocks stops every widget.
- apply must not throw. Each action is called once with {} (an action whose args schema refuses {} is not called), then timers run for 1.5 s. The heap limit is 256 MB.
- From packages, only zod and the types of berberine:widget can be imported. Node built-in modules are not in the types. Files in src/ can import each other.
- The web globals are typed and work: fetch, Request, Response, Headers, URL, AbortController, TextEncoder, TextDecoder, and console. The code runs in the Node host, so window, document, and self do not exist at run time.

## The types

import type { WidgetContext } from 'berberine:widget'

\`\`\`ts
@@TYPES@@
\`\`\`

# The page: page/

| File | Rule |
|---|---|
| page/index.html | Fixed. Do not change it. |
| page/main.tsx | Fixed. It mounts your child, and imports styles.css. |
| page/styles.css | The block from brne-core:begin to brne-core:end is fixed. Write your styles below it. |
| page/child.tsx | Yours: the child and its catalog id. |
| page/library.tsx | Yours: the component library. |

You can add more files in page/. For colours use only the skin tokens, such as bg-card and text-muted-foreground. page/styles.css lists them.

child.tsx exports two names:
- Child: a React component with the props ChildProps of @berberine/widget-kit. It renders <Renderer.Root {...root} library={library}>{children}</Renderer.Root>. The core makes root and children. Keep both.
- CATALOG_ID: the id of your component set. The template gives <slug>@1. The page refuses a widget with another catalog. When you remove a component, or change its props so that an old program breaks, give a new id, for example my-widget@2, here and in src/index.ts.

@@KIT@@
## Example: page/library.tsx

\`\`\`tsx
import { useState } from 'react'
import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Stat } from '@berberine/shell/ui/stat.tsx'
import { useCall } from '@berberine/widget-kit'

const Steps = defineComponent({
  name: 'Steps',
  description: 'The steps of today, and a button that adds some.',
  props: z.object({ count: z.number().nullable() }),
  component: function Steps({ props }) {
    const call = useCall()
    const [refusal, setRefusal] = useState('')
    const add = async () => {
      const answer = await call('add', { by: 100 })
      setRefusal(answer.ok ? '' : answer.message)
    }
    return (
      <div className="flex flex-col items-start gap-2">
        <Stat label="Steps" value={props.count?.toLocaleString() ?? '–'} note={refusal} />
        <Button size="sm" onClick={() => { void add() }}>Add 100</Button>
      </div>
    )
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Steps, slots: ['Card.children', 'List.children'] }] },
})
\`\`\`

- One component of your own for the whole widget is fine. Page keeps a top and a bottom in place, and Empty shows that there is nothing.
- Keep what the agent must see in the host state, and only the state of the view in React.
- useCall() gives call(action, args), which runs an action of src/index.ts. It never throws. The answer is { ok: true, result } or { ok: false, message }: show the message.
- The page gets nothing from another address, also no image, font, or sound. The host half can fetch, and give an image as a data: URL.

## Allowed imports in page/

@@IMPORTS@@

## The page gates

They run after the host gates. The first gate that fails stops the install, and the old bundle and its page stay. The answer has the gate, diagnostics, and nextStep.

| Gate | Refuses | Warns |
|---|---|---|
| page-files | a fixed file that is missing or changed, a changed brne-core block, a symbolic link | |
| page-types | a type error in page/, an import that does not resolve | |
| page-build | a build error, a PostCSS or Tailwind config file, @plugin, @config | an import that is not on the list, a file outside page/ that the page reads |
| page-render | the codes below | the codes below |

In the desktop app, the render check loads the built page in a hidden window of 320 by 300 px, with the query answers of the test run. A CLI host skips it. Each diagnostic starts with its code:
- render-error: a component threw. not-ready: the page did not reach ready in time.
- lost-core-styles: a style overrides a brne-core style of a page state.
- wrong-catalog: CATALOG_ID of page/child.tsx is not the catalog of the widget.
- load-failed: the check did not run.
Its warnings: the body has no height, the content is wider than the window, and the page reported program errors.

When an installed page fails two times in 60 s, its window shows the shared page with a notice. Fix it and install again.
`

/**
 * The guide text.
 * @param types The text of `widget.d.ts`.
 * @param names The file names of the parts of the widget kit, without `.tsx`.
 * @param askFirst The switch Ask first of `kit_matching`. `false` is version B.
 */
export function createGuideText(types: string, names: readonly string[], askFirst: boolean | undefined): string {
  const versionB = askFirst === false
  const kit = versionB ? '' : KIT.replace('@@NAMES@@', () => [...names].sort().join(', '))
  return GUIDE
    .replace('@@STEP1@@', versionB ? STEP1_B : STEP1)
    .replace('@@STEP4@@', versionB ? STEP4_B : STEP4)
    .replace('@@KIT@@\n', () => kit)
    .replace('@@IMPORTS@@', () => `${ALLOWED_TEXT}, and files in page/.`)
    .replace('@@TYPES@@', () => types.trim())
}
