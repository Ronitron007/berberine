/**
 * The child of the canvas3d page. `main.tsx` mounts the core with it. It renders the shell set with the component
 * `Scene` of `library.tsx`.
 */
import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { library } from './library.tsx'

export const CATALOG_ID = 'canvas3d@1'

export function Child({ root, children }: ChildProps) {
  return <Renderer.Root {...root} library={library}>{children}</Renderer.Root>
}
