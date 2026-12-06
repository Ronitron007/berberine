/**
 * The page of the tracker (`tracker.page`). The shared shell loads it for the slug `tracker` (`../main.tsx`). It
 * mounts the core of `@deepwidgets/widget-kit` with the child of the tracker and the component set
 * `deepwidgets-tracker@1`.
 * @module @deepwidgets/shell/tracker
 */
import { Renderer } from '@openuidev/react-lang'
import { mountWidget, type ChildProps } from '@deepwidgets/widget-kit'
import { CallProvider } from '../main-widget/call.tsx'
import { TRACKER_CATALOG, trackerLibrary } from './library.tsx'
import '../styles.css'
import './tracker.css'

/** The child of the tracker: `<Renderer.Root>` with the library of `deepwidgets-tracker@1`. The page gets the tool provider. */
function TrackerChild({ root, children }: ChildProps) {
  return (
    <CallProvider tools={root.toolProvider}>
      <Renderer.Root {...root} library={trackerLibrary}>{children}</Renderer.Root>
    </CallProvider>
  )
}

mountWidget({ catalog: TRACKER_CATALOG, child: TrackerChild })
