/**
 * The pinned widget shell (`widget_mvp.shell`): one page for each widget window.
 * This file keeps only the default child (`agent_library.main_split`). The core in
 * `@deepwidgets/widget-kit` loads the program, reads the stream, and shows the states.
 * The default child renders the program with the component set `shadcn-widgets@1`.
 *
 * tracker.page: the built-in widget `tracker` has its own component set, `deepwidgets-tracker@1`. A widget window with
 * no page link always loads this page (`widgetUrl` of `apps/desktop/src/deepwidgets-origin.ts`), and the window blocks
 * each navigation, so this page loads the page of the tracker in a lazy chunk for the slug `tracker`. The widget runtime
 * reserves the slug of a built-in widget, so no agent widget gets it.
 * @module @deepwidgets/shell
 */
import { Renderer } from '@openuidev/react-lang'
import { mountWidget, type ChildProps } from '@deepwidgets/widget-kit'
import { CATALOG_ID, widgetLibrary } from './library.tsx'
import './styles.css'

/** The default child: `<Renderer.Root>` with the library of `shadcn-widgets@1`. */
function DefaultChild({ root, children }: ChildProps) {
  return <Renderer.Root {...root} library={widgetLibrary}>{children}</Renderer.Root>
}

/** The built-in widget with a page of its own in this shell. */
const TRACKER_SLUG = 'tracker'

if (new URLSearchParams(window.location.search).get('slug') === TRACKER_SLUG) void import('./tracker/main.tsx')
else mountWidget({ catalog: CATALOG_ID, child: DefaultChild })
