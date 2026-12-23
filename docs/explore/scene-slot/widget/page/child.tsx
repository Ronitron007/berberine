/** The child of the widget page (`agent_library.guide.template`). `main.tsx` mounts the core with it. */
import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { library } from './library.tsx'

export const CATALOG_ID = 'scene-slot@1'

export function Child({ root, children }: ChildProps) {
  return <Renderer.Root {...root} library={library}>{children}</Renderer.Root>
}
