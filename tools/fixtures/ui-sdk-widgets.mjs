/**
 * The test widgets of the Select of UI SDK (`ui_sdk.select`), for tools/ui-sdk-parts.mjs and tools/smoke-packaged-app.mjs.
 * Each widget has the host state `{tone, mode, changes}`, the query `get`, and the mutations `setTone` and `setMode`.
 * Each argument has a default, so the test gate calls each action and the install gives no warning.
 * - `SHELL_PROGRAM` renders in the shared shell (catalog `shadcn-widgets@1`) with three Selects:
 *   Tone has `value` from the Query (`s.tone`), `choice` `$tone`, and the action `setTone`: the host state is the truth
 *   (`ui_sdk.value`). Mode has `value` `$mode` and the action `setMode`: the store of the page is the truth. Size has
 *   `value` `$size` and no action: a filter of the page.
 * - `writeSelectPage(dir, slug, files)` writes a widget with a page from the files of `library_template`. Its library
 *   (`PAGE_LIBRARY`) extends the shell library, keeps the example `Note`, and adds `Picker`, which imports the part
 *   `@deepwidgets/shell/ui/select.tsx` directly. Its program (`PAGE_PROGRAM`) uses the Tone Select of the catalog,
 *   `Picker`, and `Note`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** The options of the Tone Select: [value, label]. */
export const TONES = [['neutral', 'Neutral'], ['warm', 'Warm'], ['formal', 'Formal'], ['playful', 'Playful'], ['terse', 'Terse'], ['detailed', 'Detailed']]
const tonesText = `[${TONES.map(([value, label]) => `{value: "${value}", label: "${label}"}`).join(', ')}]`

/** The first state of each test widget. */
export const INITIAL_STATE = { tone: 'neutral', mode: 'auto', changes: 0 }

/** The source `src/index.ts` of a test widget. `catalog` is the catalog id of its page, or undefined for the shell. */
export function widgetSource(slug, program, catalog) {
  return `import type { WidgetContext } from 'deepwidgets:widget'
import { z } from 'zod'

const PROGRAM = \`${program}\`

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'UI SDK ${slug}',${catalog === undefined ? '' : `\n    catalog: '${catalog}',`}
    program: PROGRAM,
    initialState: { tone: '${INITIAL_STATE.tone}', mode: '${INITIAL_STATE.mode}', changes: ${String(INITIAL_STATE.changes)} },
    actions: [
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
      {
        name: 'setTone',
        kind: 'mutation',
        args: z.object({ tone: z.enum([${TONES.map(([value]) => `'${value}'`).join(', ')}]).default('${INITIAL_STATE.tone}') }),
        handler: ({ tone }, w) => w.update((state) => ({ ...state, tone, changes: state.changes + 1 })),
      },
      {
        name: 'setMode',
        kind: 'mutation',
        args: z.object({ mode: z.enum(['auto', 'manual', 'off']).default('${INITIAL_STATE.mode}') }),
        handler: ({ mode }, w) => w.update((state) => ({ ...state, mode, changes: state.changes + 1 })),
      },
    ],
  })
}
`
}

/** The program of the widget in the shared shell: the Selects Tone, Mode, and Size, with the stats of the host state. */
export const SHELL_PROGRAM = `root = Card([CardHeader("UI SDK Select", "Tone, mode, size"), Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone), Row([Stat("Saved", s.tone), Stat("Mode", s.mode), Stat("Changes", s.changes)]), Select("Mode", ["auto", "manual", "off"], $mode, Action([@Run(setMode), @Run(s)])), Select("Size", ["XS", "S", "M", "L", "XL", "XXL"], $size), TextContent("Size " + $size)])
$tone = null
$mode = "auto"
$size = "M"
s = Query("get", {}, {tone: "neutral", mode: "auto", changes: 0})
setTone = Mutation("setTone", {tone: $tone})
setMode = Mutation("setMode", {mode: $mode})
tones = ${tonesText}
`

/** The program of the widget with a page: the Tone Select of the catalog, the agent component Picker, and Note. */
export const PAGE_PROGRAM = `root = Card([CardHeader("UI SDK page", "Agent library"), Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone), Stat("Saved", s.tone), Picker("Local", ["One", "Two", "Three"]), Note("note of the agent library")])
$tone = null
s = Query("get", {}, {tone: "neutral", mode: "auto", changes: 0})
setTone = Mutation("setTone", {tone: $tone})
tones = ${tonesText}
`

/** The agent library: the template example (Note) and a component that uses the Select part directly (Picker). */
export const PAGE_LIBRARY = `import { useState } from 'react'
import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@deepwidgets/shell/library'
import { Select } from '@deepwidgets/shell/ui/select.tsx'

const Note = defineComponent({
  name: 'Note',
  description: 'One short line of text. tone: "info" | "warn".',
  props: z.object({ text: z.string(), tone: z.enum(['info', 'warn']).optional() }),
  component: ({ props }) => (
    <p className={props.tone === 'warn' ? 'text-xs font-medium text-destructive' : 'text-xs text-muted-foreground'} data-dw="note">
      {props.text}
    </p>
  ),
})

const Picker = defineComponent({
  name: 'Picker',
  description: 'A local picker on the Select part of the shell. It shows its choice in the page only.',
  props: z.object({ label: z.string(), options: z.array(z.string()) }),
  component: ({ props }) => {
    const [value, setValue] = useState<string | null>(props.options[0] ?? null)
    return (
      <div className="flex flex-col gap-1">
        <Select label={props.label} options={props.options.map((option) => ({ value: option, label: option }))} value={value} onValueChange={setValue} />
        <p className="text-xs" data-dw="picked">picked {value}</p>
      </div>
    )
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Note, slots: ['Card.children', 'List.children'] }, { component: Picker, slots: ['Card.children', 'List.children'] }] },
})
`

/**
 * Write the widget `slug` with a page in `dir`: each file of `files`, the answer of `library_template` for `slug`, with
 * `PAGE_LIBRARY` in place of `page/library.tsx`, and `src/index.ts` with the catalog `<slug>@1` of `page/child.tsx`.
 */
export function writeSelectPage(dir, slug, files) {
  for (const file of files) {
    const path = join(dir, file.path)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, file.path === 'page/library.tsx' ? PAGE_LIBRARY : file.text)
  }
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'index.ts'), widgetSource(slug, PAGE_PROGRAM, `${slug}@1`))
  return dir
}

/** Write the widget `slug` for the shared shell in `dir`. */
export function writeSelectShell(dir, slug) {
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'index.ts'), widgetSource(slug, SHELL_PROGRAM))
  return dir
}
