# Making a widget

A widget is one folder with two halves:
- src/index.ts, the host half: the state and the actions. It runs in the Node host.
- page/, the page: React components that show the state and call the actions.

An action is a query (reads the state) or a mutation (writes with w.update). The window and the agent run the same actions.

## Steps

1. Call widget_template with a slug, a title, and a brief: { summary, needs }. summary says what the widget is. needs has one non-empty line for each component. The answer has src/index.ts, the five files of page/, the parts that fit, and the props of the best part for each need. Without a brief, you get no files.
2. Write all files into one empty folder.
3. In src/index.ts, change the state and the actions. catalog is already the CATALOG_ID of page/child.tsx.
4. Build your component in page/library.tsx from the parts of the widget kit.
5. Call widget_install with the absolute folder path. The gates compile, lint, type-check, and test-run the code, and then check the page. Code that fails a gate is not installed.
6. Check the widget: widget_describe, widget_call for each action, and widget_screenshot for the window. Look at the image after each install.
7. To change the code, edit the files and call widget_reload with the slug. widget_install of the same slug replaces it too. The state stays. widget_describe gives source, the folder of the files.
8. widget_remove removes the bundle. The state stays.

# The host half: src/index.ts

It exports name, inject = ['widgets', 'timer'], and apply(ctx). apply calls ctx.widgets.register once:

```ts
ctx.widgets.register({ slug: SLUG, title: 'My widget', catalog: 'my-widget@1', program: PROGRAM, initialState, actions })
```

A mutation stores its state one time, when its handler ends. In a mutation, w.update changes the state of the call, and w.state reads it. If the handler throws or runs past its limit, the call stores nothing. For slow work, commit a status in the action. Then do the work in ctx.timeout, and write the result with ctx.widgets.update.

## The program of the widget

The program puts your component in the window and gives it the state. Two lines are enough:

```
root = Card([Steps(s.count)])
s = Query("get", {}, {count: null})
```

"get" is a query action of src/index.ts. At first, each field of the Query is null, also with a default, and a component that reads into null throws. Make the prop nullable, and show a Skeleton or a dash for null. After a change, the queries run again.

The order of the keys in props of the component is the order of the arguments in the program. Put the optional ones last.

## Rules that the gates check

- No raw setTimeout, setInterval, setImmediate, or queueMicrotask, also not as globalThis.setTimeout, window.setTimeout, or self.setTimeout. Use ctx.timeout and ctx.interval: they stop with the widget.
- Await each promise, or end it with .catch(). An unhandled rejection ends the host.
- No loop without an exit, such as while (true) with no break. A loop that blocks stops every widget.
- apply must not throw. Each action is called once with {} (an action whose args schema refuses {} is not called), then timers run for 1.5 s. The heap limit is 256 MB.
- Only zod and the types of berberine:widget can be imported. Node built-in modules are not in the types.
- The web globals are typed and work: fetch, Request, Response, Headers, URL, AbortController, TextEncoder, TextDecoder, and console. The code runs in the Node host, so window, document, and self do not exist at run time.

## The types

import type { WidgetContext } from 'berberine:widget'

```ts
/**
 * The widget type file (`widget_phase2.creation.gates`): the API that a widget bundle sees.
 * A widget imports it with `import type { WidgetContext } from 'berberine:widget'`.
 * The types follow `@berberine/widgets` (the runtime) and the Cordis timer service.
 */
declare module 'berberine:widget' {
  import type { z } from 'zod'

  /** What a handler gets as `w`. */
  export interface WidgetScope<S> {
    /** The state of this call: the stored state with the changes of this call. */
    readonly state: S
    /**
     * Change the state of this call with a synchronous transform. Only a mutation can write. The runtime stores the
     * changes in one write when the handler ends with success. A throw or a timeout stores nothing.
     */
    update(fn: (state: S) => S): Promise<S>
    /** Aborted at the timeout of the call. */
    readonly signal: AbortSignal
    /**
     * Ask for the eye of the user. Only a mutation can ask: in a query it throws, as a write does. The runtime stores the
     * request with the changes of the call when the handler ends with success. A throw or a timeout stores nothing. The
     * request acts only while the window is minimised: its item in the dock jiggles one time and keeps a dot until the
     * window opens. While the dot shows, a request within 10 s of the last one does nothing. A window on screen
     * shows nothing. Ask for an event that needs the user, not for each state change.
     */
    attention(): void
  }

  /** One action. A user click and an agent call run the same action. */
  export interface WidgetAction<S, A = unknown> {
    /** Letters, digits, and `_`. It starts with a letter. */
    name: string
    kind: 'query' | 'mutation'
    /** The zod schema of the args. The runtime checks the args before the call. */
    args?: z.ZodType<A>
    /** The call limit in ms. The default is 5000. */
    timeoutMs?: number
    handler(args: A, w: WidgetScope<S>): unknown
  }

  /**
   * The first window data of a new widget. The operator can change the layer, the lock, the place, and a size of a
   * resizable window. A reinstall, a reload, or a Turn on keeps the window as it is: a change here applies only to a
   * slug that has no window yet. In the app, a header of 28 points with the title and the controls of the operator is
   * on top of the window. The page starts under the header, and the header never covers the page. `width` and `height`
   * are the size of the page. The header shows the title, so the page does not show the title again. The menu of the
   * header opens over the top-right corner of the page, 184 by 106 points. Its Minimise puts the window in the dock at
   * the right edge of the screen: on hover, its item shows the title and the value of the state key that `chip` names.
   */
  export interface WidgetWindow {
    /** 'top': above each app window, on each desktop. 'normal': on one desktop, and app windows can cover it. Default 'top'. */
    layer?: 'top' | 'normal'
    /** The width in points, a whole number from 80 to 4096. Default 320. */
    width?: number
    /** The height in points, a whole number from 80 to 4096. Default 300. */
    height?: number
    /** true: the operator can resize the window at its edges. Default false. */
    resizable?: boolean
    /**
     * The name of one key of the state, for example 'count'. While the window is minimised, its item in the dock
     * shows the live value of this key next to the title on hover. Without it, the item shows only the title. A
     * reinstall can change it.
     */
    chip?: string
    /**
     * The icon of the widget on its tile and in the dock: `{ lucide: 'bell' }` with the name of a Lucide icon (see
     * lucide.dev/icons), or `{ glyph: 'Q' }` with one or two characters of letters, digits, or marks, at most 8 code
     * points in all. An emoji is not a glyph. Default: a glyph of the first letter or digit of the title. A reinstall can
     * change it. The choice of the operator in the Settings tab wins over it.
     */
    icon?: { lucide: string } | { glyph: string }
    /**
     * The colour of the square under the icon, a hex colour '#RRGGBB'. The icon is Ink or Flashbang, the one with the
     * higher contrast. Default: a colour from a hash of the slug. A reinstall can change it. The choice of the operator
     * wins over it.
     */
    color?: string
  }

  /** A widget definition. */
  export interface WidgetDef<S, T extends readonly unknown[] = readonly unknown[]> {
    /** Lowercase letters, digits, and `-`. At most 63 characters. */
    slug: string
    title: string
    /** The short text that puts the component of the page in the window. See "The program of the widget". */
    program: string
    /**
     * The id of the component set of the page. Set it to the `CATALOG_ID` of `page/child.tsx`.
     */
    catalog?: string
    /** The first window data of a new widget. A bad value fails the registration. */
    window?: WidgetWindow
    initialState: S
    timeoutMs?: number
    actions: { readonly [K in keyof T]: WidgetAction<S, T[K]> }
  }

  export interface Widgets {
    /** Register the one widget of this bundle. The registration ends when the widget stops. */
    register<S, const T extends readonly unknown[]>(def: WidgetDef<S, T>): () => Promise<void>
    /**
     * Write the state outside a call, for example from a timer. It waits behind the running mutations and stores at
     * once. In a handler, a write to the slug of the call changes the state of the call.
     */
    update<S>(slug: string, fn: (state: S) => S, options?: { by?: string }): Promise<S>
    /**
     * Ask for the eye of the user outside a call, for example from a timer. It stores at once. In a handler, a request
     * for the slug of the call is a part of the call, as w.attention() is. The limit of 10 s and the effect in the dock
     * are those of w.attention().
     */
    attention(slug: string): Promise<void>
  }

  export interface Logger {
    debug(...args: unknown[]): void
    info(...args: unknown[]): void
    warn(...args: unknown[]): void
    error(...args: unknown[]): void
  }

  /** The `ctx` of a widget bundle: inject `['widgets', 'timer']`. */
  export interface WidgetContext {
    readonly widgets: Widgets
    readonly logger: Logger
    /** Run `callback` once after `ms`. The timer stops with the widget. */
    timeout(callback: () => void, ms: number): () => void
    /** Run `callback` every `ms`. The timer stops with the widget. */
    interval(callback: () => void, ms: number): () => void
    /** Run `execute` now. Its disposer runs when the widget stops. */
    effect(execute: () => (() => void) | Promise<() => void>, label?: string): () => Promise<void>
  }
}
```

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

## Build from the widget kit

Build each control of the page from these parts. Then the widgets look and act the same, there are fewer bugs, and there is less code to write. Write a part of your own only for what is not here.

alert, avatar, badge, button, card, chart, checkbox, chip-group, clamped-text, closable-tabs, code-editor, collapsible, combobox, composer, confirm-button, copy-button, date-picker, dialog, empty, icons, input, key-value, list, message, number-input, page, player-bar, popover, prev-next, progress, segmented-control, select, separator, skeleton, slider, split-view, stage, stat, status-dot, status-line, switch, table, tabs, text, textarea, time-text, toggle, toolbar, tooltip

- Import a part by its file: import { Stat } from '@berberine/shell/ui/stat.tsx'.
- The answer to your brief gives the props of the best parts. For another part, call widget_guide with parts, for example ["stat", "list"].
- Your component owns each value. A part shows the value that you give it, and calls back when a person changes it, for example onValueChange.
- The parts have their own look in light and dark. Use className for layout only, for example a width. A view has one Button of the variant "default". The other ones are "outline" or "ghost".

## Example: page/library.tsx

```tsx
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
```

- One component of your own for the whole widget is fine. Page keeps a top and a bottom in place, and Empty shows that there is nothing. For a list that opens a detail, show the List or the detail in the same place.
- Keep what the agent must see in the host state, and only the state of the view in React.
- useCall() gives call(action, args), which runs an action of src/index.ts. It never throws. The answer is { ok: true, result } or { ok: false, message }: show the message.
- The page gets nothing from another address, also no image, font, or sound. The host half can fetch, and give an image as a data: URL.
- The page must work in a window of 320 px. The app puts a header of 28 px with the title above it, so the page does not show the title again.

## Allowed imports in page/

react, react/jsx-runtime, react/jsx-dev-runtime, react-dom, react-dom/client, @openuidev/react-lang, @berberine/widget-kit, @berberine/shell/library, @berberine/shell/ui/*, @berberine/shell/components/*, zod, @quickdrawjs/core, @quickdrawjs/react, @quickdrawjs/core/*, @quickdrawjs/react/*, each extra of the widget kit with its subpaths, and files in page/.

## The page gates

They run after the host gates. The first gate that fails stops the install, and the old bundle and its page stay. The answer has the gate, diagnostics, and nextStep.

| Gate | Refuses | Warns |
|---|---|---|
| page-files | a fixed file that is missing or changed, a changed brne-core block, a symbolic link | |
| page-types | a type error in page/, an import that does not resolve | |
| page-build | a build error, a PostCSS or Tailwind config file, @plugin, @config | an import that is not on the list, a file outside page/ that the page reads |
| page-render | the codes below | the codes below |

The render check loads the built page in a hidden window of 320 by 300 px, with the query answers of the test run. Each diagnostic starts with its code:
- render-error: a component threw. not-ready: the page did not reach ready in time.
- lost-core-styles: a style overrides a brne-core style of a page state.
- wrong-catalog: CATALOG_ID of page/child.tsx is not the catalog of the widget.
- load-failed: the check did not run.
Its warnings: the body has no height, the content is wider than the window, and the page reported program errors.

When an installed page fails two times in 60 s, its window shows the shared page with a notice. Fix it and install again.
