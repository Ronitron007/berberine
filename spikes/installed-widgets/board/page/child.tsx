/**
 * The child of the Message Board widget page.
 * Wraps `<Renderer.Root>` in `BoardCallProvider` so cards and the composer can invoke
 * host mutations (`post`, `handoff`, `claim`, `reply`, `complete`, `remove`) directly.
 */
import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { BoardCallProvider } from './board-context.tsx'
import { library } from './library.tsx'

export const CATALOG_ID = 'board@1'

export function Child({ root, children }: ChildProps) {
  return (
    <BoardCallProvider tools={root.toolProvider}>
      <Renderer.Root {...root} library={library}>{children}</Renderer.Root>
    </BoardCallProvider>
  )
}
