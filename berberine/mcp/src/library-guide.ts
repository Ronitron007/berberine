/**
 * The guide of the mode `library` (`agent_library.guide.text`): how an agent writes the page of a widget with its own
 * components. It does not repeat the guide of the program language: it sends the agent to the guide of the mode
 * `create` for that. It has at most 8,000 characters without the list of the parts (`kit_components.guide`), which
 * `berberine/shell/scripts/parts.ts` makes from the parts.
 * @module @berberine/mcp/library-guide
 */
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import type { PartMeta, PartsCatalog } from './kit-types.ts'
import { ALLOWED_TEXT } from './page-gate.ts'

/** The page guide. `widget_guide` puts the list of the parts in place of PARTS. */
export const LIBRARY_GUIDE = `# Writing the page of a widget

A widget can have its own page: React components that render its program. A widget with no page uses the shared page and its component set shadcn-widgets@1. For the program language (OpenUI Lang), the widget API, and the components of the shell, call widget_guide with mode "create".

Steps:
1. Call widget_template and library_template with the same slug. Write the files into one folder: src/index.ts, and the five files under page/.
2. In src/index.ts, set catalog in the widget definition to the CATALOG_ID of page/child.tsx.
3. Build your components in page/library.tsx from the parts of the widget kit, and use them in the program.
4. Call widget_install with the absolute folder path.

## The page folder

| File | Rule |
|---|---|
| page/index.html | Fixed. Do not change it. |
| page/main.tsx | Fixed. It mounts your child, and imports styles.css. |
| page/styles.css | The block from brne-core:begin to brne-core:end is fixed. Write your styles below it. |
| page/child.tsx | Yours: the child and its catalog id. |
| page/library.tsx | Yours: the component library. |

You can add more files in page/. Tailwind classes work in each one, with the tokens of the shell, for example bg-card, text-muted-foreground, and border-border.

## The child and its catalog

child.tsx exports two names:
- Child: a React component with the props ChildProps of @berberine/widget-kit. It renders <Renderer.Root {...root} library={library}>{children}</Renderer.Root>. The core makes root and children. Keep both.
- CATALOG_ID: the id of the component set of your library. The template gives <slug>@1.

Set the same id as catalog in the widget definition:

    ctx.widgets.register({ slug: SLUG, title: 'My widget', catalog: 'my-widget@1', program: PROGRAM, initialState, actions })

The page refuses a program with another catalog. A definition with no catalog has shadcn-widgets@1. When you remove a component, or change its props so that an old program breaks, give a new id, for example my-widget@2, in both places.

## Allowed imports

A file in page/ may import only: ${ALLOWED_TEXT}, and files in page/.
- @berberine/shell/library gives widgetLibrary, the set shadcn-widgets@1. Its root is Card. The create guide lists its components.
- @berberine/shell/ui/<file> gives a part of the widget kit, and @berberine/shell/components/<file> an OpenUI component of the shell.

## The parts of the widget kit

Build each control of the page from these parts. Then the widgets look and act the same, there are fewer bugs, and there is less code to write. Write a part of your own only for what is not here.
- Import a part by its file: import { Stat } from '@berberine/shell/ui/stat.tsx'.
- Before you use a part, call widget_guide with mode "library" and parts, for example ["stat", "list"]. It gives the props.
- Your component owns each value. A part shows the value that you give it, and calls back when a person changes it, for example onValueChange.
- The parts have their own look in light and dark. Use className for layout only, for example a width. A view has one Button of the variant "default". The other ones are "outline" or "ghost".

PARTS

## Define a component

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

The program reads the state with a Query and gives it to the component:

    root = Card([CardHeader("Today"), Steps(s.count)])
    s = Query("get", {}, {count: null})

- At first, each field of a Query is null, also with a default, and a component that reads into null throws. Make the prop nullable, and show a Skeleton or a dash for null.
- useCall() gives call(action, args), which runs an action of src/index.ts. It never throws. The answer is { ok: true, result } or { ok: false, message }: show the message. After a change, the queries run again.
- The page gets nothing from another address, also no image, font, or sound. The host half can fetch, and give an image as a data: URL.
- The order of the keys in props is the order of the arguments in the program. Put the optional ones last.
- description goes into the guide of the program. Keep it short.
- slots names each place where the program uses the component, as "Parent.prop".
- To hold components of the program, such as BarChart, take children: z.array(z.any()), and draw renderNode(props.children): component gets { props, renderNode }.

## Build a whole app on a page

One component of your own for the whole widget is fine, for example App(s.items). Build it from the parts: Page keeps a top and a bottom in place, and Empty shows that there is nothing. For a list that opens a detail, show the List or the detail in the same place. Keep what the agent must see in the host state, and only the state of the view in React. It must work in a window of 320 px.

## The page gates

When the folder has page/, widget_install and widget_reload run the page gates after the host gates. The first gate that fails stops the install, and the old bundle and its page stay. The answer has the gate, diagnostics, and nextStep.

| Gate | Refuses | Warns |
|---|---|---|
| page-files | a fixed file that is missing or changed, a changed brne-core block, a symbolic link | |
| page-types | a type error in page/, an import that does not resolve | |
| page-build | a build error, a PostCSS or Tailwind config file, @plugin, @config | an import that is not on the list, a file outside page/ that the page reads |
| page-render | the codes below | the codes below |

The render check loads the built page in a hidden window of 320 by 300 px, with the program, the catalog, and the query answers of the test run. Each diagnostic starts with its code:
- render-error: a component threw. not-ready: the page did not reach ready in time.
- lost-core-styles: a style overrides a brne-core style of a page state.
- wrong-catalog: CATALOG_ID of page/child.tsx is not the catalog of the widget.
- load-failed: the check did not run.
Its warnings: the body has no height, the content is wider than the window, and the page reported program errors.

## See the page

- widget_screenshot gives an image of the window. Look at it after each install.
- widget_describe gives the state, and source, the folder of the files. widget_call changes the state.
- The app puts a header of 28 px with the title above the page, so the page does not show the title again.
- When the page fails two times in 60 s, its window shows the shared page with a notice. Fix it and install again.
`

/** A file that the build of the shell generated in its folder `dist/`. */
export function shellFile(name: string): Promise<string> {
  const require = createRequire(import.meta.url)
  return readFile(join(dirname(require.resolve('@berberine/shell/package.json')), 'dist', name), 'utf8')
}

/** The argument `parts` of `widget_guide`. */
export const PARTS_INPUT = z.array(z.string()).min(1).max(20).optional().describe('Only with mode library: the files of the parts of the widget kit whose props you need, for example ["stat", "list"].')

/**
 * The clause `widget_guide` drops from the create guide when `askFirst` is false (spec `kit_matching`, S8).
 * The OpenUI catalog name stays in the rest of that guide.
 */
export const READY_PARTS_CLAUSE = ', built from ready parts such as a list, a chat box, a code editor, and tabs'

/** The parts of the widget kit, from `berberine/shell/scripts/parts.ts`: the list, and the types of each part by the name of its file. */
const partsSchema = z.object({ index: z.string(), parts: z.record(z.string(), z.string()) })

const PARTS_SECTION = /## The parts of the widget kit\n\n[\s\S]*?\nPARTS\n\n/u

/**
 * The page guide for one value of `askFirst`. `undefined` is the guide from before kit matching.
 * `true` replaces the long index with the file names and a brief. `false` removes every mention of parts, a brief, and needs.
 */
export function libraryGuideText(index: string, askFirst: boolean | undefined, names: readonly string[]): string {
  if (askFirst === false) return versionBGuide(LIBRARY_GUIDE)
  const list = askFirst === true ? namesList(names) : index
  return LIBRARY_GUIDE.replace('PARTS', () => list)
}

/** File names only, plus the brief an agent sends before it writes a page (spec `kit_matching`, S6). */
function namesList(names: readonly string[]): string {
  const lines = [...names].sort().map((name) => `- ${name}.tsx`)
  return [
    'Send a component brief before you write the page. Call library_template with brief: { summary, needs }.',
    'summary says what the widget is. needs has one non-empty line for each component. The answer names the parts that fit, and the props of the best part for each need.',
    ...lines,
  ].join('\n')
}

/** Version B: the page guide with no parts list and no word parts, brief, or needs (spec `kit_matching`, S8). */
function versionBGuide(guide: string): string {
  return guide
    .replace(' from the parts of the widget kit', '')
    .replace(PARTS_SECTION, '')
    .replace('- @berberine/shell/ui/<file> gives a part of the widget kit, and ', '- @berberine/shell/ui/* and ')
    .replace('Build it from the parts: ', '')
}

/** The page guide with the list of the parts, or the types of the parts that an agent names (`kit_components.guide`). */
export async function libraryGuide(names: string[] | undefined, askFirst?: boolean): Promise<Record<string, unknown>> {
  if (askFirst === false) return { guide: libraryGuideText('', false, []) }
  const { index, parts } = partsSchema.parse(JSON.parse(await shellFile('parts.json')))
  if (names === undefined) return { guide: libraryGuideText(index, askFirst, Object.keys(parts)) }
  const asked = [...new Set(names.map((name) => name.replace(/^@berberine\/shell\/ui\//u, '').replace(/\.tsx$/u, '')))]
  const found = asked.filter((name) => Object.hasOwn(parts, name))
  const unknown = asked.filter((name) => !Object.hasOwn(parts, name))
  return {
    parts: Object.fromEntries(found.map((name) => [`@berberine/shell/ui/${name}.tsx`, parts[name]])),
    ...(unknown.length === 0 ? {} : { unknown, nextStep: `There is no part ${unknown.join(', ')}. Name a part by its file. The parts are: ${Object.keys(parts).join(', ')}.` }),
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')

/** True when `value` has the fields of one part in `dist/parts.json`. */
function isPartMeta(value: unknown): value is PartMeta {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.purpose !== 'string') return false
  if (!strings(value.exports) || !strings(value.matchWords) || !Array.isArray(value.rules) || !Array.isArray(value.program)) return false
  if (value.matchNone !== undefined && typeof value.matchNone !== 'string') return false
  return value.rules.every((rule) => isRecord(rule)) && value.program.every((entry) => isRecord(entry) && typeof entry.entry === 'string' && typeof entry.signature === 'string')
}

/** `dist/parts.json` with its match data. Ask-first search and the install scan both read it. */
export async function loadPartsCatalog(): Promise<PartsCatalog> {
  const value: unknown = JSON.parse(await shellFile('parts.json'))
  const { index, parts } = partsSchema.parse(value)
  if (!isRecord(value) || !isRecord(value.meta)) throw new Error('parts.json has no meta')
  const meta: Record<string, PartMeta> = {}
  for (const [name, item] of Object.entries(value.meta)) {
    if (!isPartMeta(item)) throw new Error(`parts.json meta of ${name} does not match`)
    meta[name] = item
  }
  return { index, parts, meta }
}

/** The create-guide text. Version B drops the ready-parts clause and keeps the rest, including shadcn-widgets@1. */
export function createApiText(api: string, askFirst: boolean | undefined): string {
  return askFirst === false ? api.replace(READY_PARTS_CLAUSE, '') : api
}
