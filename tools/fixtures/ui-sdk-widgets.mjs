/**
 * The test widgets of the controls of UI SDK (`ui_sdk.select`, `ui_sdk.controls`), for tools/ui-sdk-parts.mjs and
 * tools/smoke-packaged-app.mjs. Each widget has the host state `{tone, mode, level, bumps, changes}`, the query `get`,
 * and the mutations `setTone`, `setMode`, `setLevel`, and `bump`. Each argument has a default, so the test gate calls
 * each action and the install gives no warning.
 * - `SHELL_PROGRAM` renders in the shared shell (catalog `shadcn-widgets@1`) with three Selects:
 *   Tone has `value` from the Query (`s.tone`), `choice` `$tone`, and the action `setTone`: the host state is the truth
 *   (`ui_sdk.value`). Mode has `value` `$mode` and the action `setMode`: the store of the page is the truth. Size has
 *   `value` `$size` and no action: a filter of the page.
 * - `writeSelectPage(dir, slug, files)` writes a widget with a page from the files of `widget_template`. Its library
 *   (`PAGE_LIBRARY`) extends the shell library, keeps the example `Note`, and adds `Picker`, which imports the part
 *   `@berberine/shell/ui/select.tsx` directly. Its program (`PAGE_PROGRAM`) uses the Tone Select of the catalog,
 *   `Picker`, and `Note`.
 * - `CONTROLS_PROGRAM` uses the Combobox, the Slider, the Dialog, and the Popover of the catalog. Tone is a Combobox of
 *   host state (`s.tone`, choice `$tone`, action `setTone`). Level is a Slider of host state (`s.level`, choice `$level`,
 *   action `setLevel`). The Dialog Details holds the saved tone and a Button that runs `bump`. Size is a Combobox filter
 *   of the page (`$size`), and the Popover More holds the level and a Button. Size and More are at the end of the page,
 *   so after a scroll they are near the bottom of the window. `writeControlsShell(dir, slug)` writes the widget for the
 *   shared shell, and `writeControlsPage(dir, slug, files)` writes it with the page of `widget_template` as it is: its
 *   library extends the shell library and imports no part, so each control loads from its lazy chunk.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** The options of the Tone Select: [value, label]. */
export const TONES = [['neutral', 'Neutral'], ['warm', 'Warm'], ['formal', 'Formal'], ['playful', 'Playful'], ['terse', 'Terse'], ['detailed', 'Detailed']]
const tonesText = `[${TONES.map(([value, label]) => `{value: "${value}", label: "${label}"}`).join(', ')}]`

/** The first state of each test widget. */
export const INITIAL_STATE = { tone: 'neutral', mode: 'auto', level: 2, bumps: 0, changes: 0 }

/** The source `src/index.ts` of a test widget. `catalog` is the catalog id of its page, or undefined for the shell. */
export function widgetSource(slug, program, catalog) {
  return `import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const PROGRAM = \`${program}\`

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'UI SDK ${slug}',
    about: 'A widget for a check of the UI SDK controls.',${catalog === undefined ? '' : `\n    catalog: '${catalog}',`}
    program: PROGRAM,
    initialState: { tone: '${INITIAL_STATE.tone}', mode: '${INITIAL_STATE.mode}', level: ${String(INITIAL_STATE.level)}, bumps: ${String(INITIAL_STATE.bumps)}, changes: ${String(INITIAL_STATE.changes)} },
    actions: [
      { name: 'get', kind: 'query', description: 'Give the state.', handler: (_args, w) => w.state },
      {
        name: 'setTone',
        kind: 'mutation',
        description: 'Set the tone.',
        args: z.object({ tone: z.enum([${TONES.map(([value]) => `'${value}'`).join(', ')}]).default('${INITIAL_STATE.tone}') }),
        handler: ({ tone }, w) => w.update((state) => ({ ...state, tone, changes: state.changes + 1 })),
      },
      {
        name: 'setMode',
        kind: 'mutation',
        description: 'Set the mode.',
        args: z.object({ mode: z.enum(['auto', 'manual', 'off']).default('${INITIAL_STATE.mode}') }),
        handler: ({ mode }, w) => w.update((state) => ({ ...state, mode, changes: state.changes + 1 })),
      },
      {
        name: 'setLevel',
        kind: 'mutation',
        description: 'Set the level.',
        args: z.object({ level: z.number().int().min(0).max(10).default(${String(INITIAL_STATE.level)}) }),
        handler: ({ level }, w) => w.update((state) => ({ ...state, level, changes: state.changes + 1 })),
      },
      {
        name: 'bump',
        kind: 'mutation',
        description: 'Add 1 to the count.',
        args: z.object({}),
        handler: (_args, w) => w.update((state) => ({ ...state, bumps: state.bumps + 1 })),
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

/** The program of the controls widget: the Combobox, the Slider, the Dialog, and the Popover of the catalog. */
export const CONTROLS_PROGRAM = `root = Card([CardHeader("UI SDK controls", "Combobox, slider, dialog, popover"), Combobox("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone, "Search tones"), Slider("Level", 0, 10, 1, s.level, Action([@Run(setLevel), @Run(s)]), $level), Row([Stat("Saved", s.tone), Stat("Level", s.level), Stat("Changes", s.changes), Stat("Bumps", s.bumps)]), Dialog("Details", "Tone details", [TextContent("Saved tone " + s.tone), Button("Bump", Action([@Run(bump), @Run(s)]))]), Combobox("Size", ["XS", "S", "M", "L", "XL", "XXL"], $size), TextContent("Size " + $size), Popover("More", [TextContent("Level is " + s.level), Button("Bump here", Action([@Run(bump), @Run(s)]))])])
$tone = null
$level = null
$size = "M"
s = Query("get", {}, {tone: "neutral", mode: "auto", level: ${String(INITIAL_STATE.level)}, bumps: 0, changes: 0})
setTone = Mutation("setTone", {tone: $tone})
setLevel = Mutation("setLevel", {level: $level})
bump = Mutation("bump", {})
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
import { widgetLibrary } from '@berberine/shell/library'
import { Select } from '@berberine/shell/ui/select.tsx'

const Note = defineComponent({
  name: 'Note',
  description: 'One short line of text. tone: "info" | "warn".',
  props: z.object({ text: z.string(), tone: z.enum(['info', 'warn']).optional() }),
  component: ({ props }) => (
    <p className={props.tone === 'warn' ? 'text-xs font-medium text-destructive' : 'text-xs text-muted-foreground'} data-brne="note">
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
        <p className="text-xs" data-brne="picked">picked {value}</p>
      </div>
    )
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Note, slots: ['Card.children', 'List.children'] }, { component: Picker, slots: ['Card.children', 'List.children'] }] },
})
`

/**
 * Write the widget `slug` with a page in `dir`: each file of `files`, the answer of `widget_template` for `slug`, with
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

/** Write the controls widget `slug` for the shared shell in `dir`. */
export function writeControlsShell(dir, slug) {
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'index.ts'), widgetSource(slug, CONTROLS_PROGRAM))
  return dir
}

/**
 * Write the controls widget `slug` with a page in `dir`: each file of `files`, the answer of `widget_template` for
 * `slug`, as it is, and `src/index.ts` with the catalog `<slug>@1` of `page/child.tsx`.
 */
export function writeControlsPage(dir, slug, files) {
  for (const file of files) {
    const path = join(dir, file.path)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, file.text)
  }
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'index.ts'), widgetSource(slug, CONTROLS_PROGRAM, `${slug}@1`))
  return dir
}
