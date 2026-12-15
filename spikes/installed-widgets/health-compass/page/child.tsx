/**
 * The child of the Health Compass widget page (`health-compass@1`).
 * Wraps `<Renderer.Root>` in `CompassCallProvider` so tabs and interactive controls
 * can invoke widget mutations directly and refresh the live query.
 */
import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { CompassCallProvider } from './compass-context.tsx'
import { library } from './library.tsx'

export const CATALOG_ID = 'health-compass@1'

export function Child({ root, children }: ChildProps) {
  return (
    <CompassCallProvider tools={root.toolProvider}>
      <Renderer.Root {...root} library={library}>{children}</Renderer.Root>
    </CompassCallProvider>
  )
}
