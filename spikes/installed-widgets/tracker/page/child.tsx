/**
 * The child of the page of the tracker (`tracker.page`). `main.tsx` mounts the core with it. It renders
 * `<Renderer.Root>` with the library of `tracker@1`, and gives the components the call function of the tool provider.
 * `CATALOG_ID` is the `catalog` of the widget definition in `src/index.ts`.
 */
import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { CallProvider } from './call.tsx'
import { library } from './library.tsx'

export const CATALOG_ID = 'tracker@1'

export function Child({ root, children }: ChildProps) {
  return (
    <CallProvider tools={root.toolProvider}>
      <Renderer.Root {...root} library={library}>{children}</Renderer.Root>
    </CallProvider>
  )
}
