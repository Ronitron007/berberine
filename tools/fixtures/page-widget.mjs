/**
 * Fixtures of a widget bundle with a page (`agent_library.build_gate`), for tools/widgets-create.mjs and
 * tools/smoke-desktop.mjs. `writePageWidget` writes a bundle folder: `src/index.ts`, the fixed page files of the
 * template, and a child and a library that use only allowed imports. A variant changes one file.
 * The library defines two components with zod schemas (`Stack` and `Note`) and uses the CardHeader of the shell.
 * The widget sets `catalog` to the `CATALOG_ID` of the child, `page-check@1` (`agent_library.guide.catalog`).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const TEMPLATE = join(ROOT, 'berberine/mcp/widget/template/page')

/** The text that the render check shows: the answer of the query `get` in the test run. */
export const PAGE_NOTE = 'ready from the test run'

/** The catalog id of the child of the fixture, and of the widget source. */
export const PAGE_CATALOG = 'page-check@1'

/** The widget source: a counter whose program shows the note of the query `get`. */
export function pageSource(slug) {
  return `import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const PROGRAM = \`root = Stack([CardHeader("Page check", s.note), Note(s.note)])
s = Query("get", {}, {count: 0, note: "loading"})
\`

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Page check',
    about: 'A widget for a check of berberine.',
    catalog: '${PAGE_CATALOG}',
    program: PROGRAM,
    initialState: { count: 0, note: '${PAGE_NOTE}' },
    actions: [
      { name: 'get', kind: 'query', description: 'Give the state.', handler: (_args, w) => w.state },
      {
        name: 'add',
        kind: 'mutation',
        description: 'Add to the count.',
        args: z.object({ by: z.number().int().default(1) }),
        handler: ({ by }, w) => w.update((state) => ({ ...state, count: state.count + by })),
      },
    ],
  })
}
`
}

export const CHILD = `import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { pageLibrary } from './library.tsx'

export const CATALOG_ID = '${PAGE_CATALOG}'

export function Child({ root, children }: ChildProps) {
  return <Renderer.Root {...root} library={pageLibrary}>{children}</Renderer.Root>
}
`

/** The library text. `note` is the body of the Note component. */
const library = (note) => `import { createLibrary, defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { CardHeader } from '@berberine/shell/components/card-header.tsx'

const Note = defineComponent({
  name: 'Note',
  description: 'One line of text.',
  props: z.object({ text: z.string() }),
  component: ({ props }) => ${note},
})

const Stack = defineComponent({
  name: 'Stack',
  description: 'Children from top to bottom.',
  props: z.object({ children: z.array(z.union([CardHeader.ref, Note.ref])) }),
  component: ({ props, renderNode }) => <div className="flex flex-col gap-2">{renderNode(props.children)}</div>,
})

export const pageLibrary = createLibrary({ root: 'Stack', components: [Stack, CardHeader, Note] })
`

/** The good library: its components have zod schemas. */
export const LIBRARY = library('<p className="text-xs" data-brne="note">{props.text}</p>')

/** The good library with new page sources: its Note starts with `next: ` (`agent_library.serving`). */
export const NEXT_LIBRARY = library('<p className="text-xs" data-brne="note">next: {props.text}</p>')

/**
 * A second HTML file of a page, with no `<meta>` CSP, that frames the page of the widget `sample`
 * (`agent_library.serving`). The comment keeps it above the inline limit of Vite (4 KiB), so the build emits a file.
 */
export const FRAME_HTML = `<!doctype html>
<html>
  <body>
    <iframe id="other" src="dsh-app://w-sample.widget/widget/?slug=sample"></iframe>
    <!-- ${'pad '.repeat(1100)}-->
  </body>
</html>
`

/** The good child, and the URL of the emitted `frame.html` on the root element (`data-frame`). */
export const FRAME_CHILD = `${CHILD}\ndocument.documentElement.dataset.frame = new URL('./frame.html', import.meta.url).href\n`

/** A library whose Note throws when it renders. The host gates and the build pass. */
export const THROWING_LIBRARY = library("{ throw new Error('the page component broke on purpose: ' + props.text) }")

/**
 * A child that never yields: its top level loops, so the page never loads. The loop writes the document title, so the
 * build keeps it (a loop with no effect is removed).
 */
export const LOOPING_CHILD = `${CHILD}\nwhile (Date.now() > 0) document.title = 'spin'\n`

/** Styles below the block that override a brne-core style in the brne-core layer: the render check finds the lost style. */
export const LOST_STYLES = '@layer brne-core {\n  .brne-surface { padding: 0 !important; }\n}\n'

/** Styles that give the body no height and make the content wider than the window: two warnings, no failure. */
export const WARNING_STYLES = 'body { height: 0; }\n#root { width: 640px; }\n'

/** The template text of a fixed page file. */
export const templateText = (name) => readFileSync(join(TEMPLATE, name), 'utf8')

/**
 * Write a bundle with a page into `dir`. `files` replaces or adds files by their path in the bundle,
 * for example `{ 'page/child.tsx': text }`.
 */
export function writePageWidget(dir, slug, files = {}) {
  const all = {
    'src/index.ts': pageSource(slug),
    'page/index.html': templateText('index.html'),
    'page/main.tsx': templateText('main.tsx'),
    'page/styles.css': templateText('styles.css'),
    'page/child.tsx': CHILD,
    'page/library.tsx': LIBRARY,
    ...files,
  }
  for (const [path, text] of Object.entries(all)) {
    const file = join(dir, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  return dir
}
