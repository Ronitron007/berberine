import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const TEMPLATE = join(ROOT, 'berberine/mcp/widget/template/page')

export const PAGE_NOTE = 'ready from the test run'

export const PAGE_CATALOG = 'page-check@1'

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

export const LIBRARY = library('<p className="text-xs" data-brne="note">{props.text}</p>')

export const NEXT_LIBRARY = library('<p className="text-xs" data-brne="note">next: {props.text}</p>')

export const FRAME_HTML = `<!doctype html>
<html>
  <body>
    <iframe id="other" src="dsh-app://w-sample.widget/widget/?slug=sample"></iframe>
    <!-- ${'pad '.repeat(1100)}-->
  </body>
</html>
`

export const FRAME_CHILD = `${CHILD}\ndocument.documentElement.dataset.frame = new URL('./frame.html', import.meta.url).href\n`

export const THROWING_LIBRARY = library("{ throw new Error('the page component broke on purpose: ' + props.text) }")

export const LOOPING_CHILD = `${CHILD}\nwhile (Date.now() > 0) document.title = 'spin'\n`

export const LOST_STYLES = '@layer brne-core {\n  .brne-surface { padding: 0 !important; }\n}\n'

export const WARNING_STYLES = 'body { height: 0; }\n#root { width: 640px; }\n'

export const templateText = (name) => readFileSync(join(TEMPLATE, name), 'utf8')
export const coreStyles = () => {
  const styles = templateText('styles.css')
  return styles.slice(styles.indexOf('/* brne-core:begin'), styles.indexOf('/* brne-core:end */'))
}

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
