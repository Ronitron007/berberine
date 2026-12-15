import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { library, ChessTools } from './library.tsx'

export const CATALOG_ID = 'codex-chess@1'

export function Child({ root, children }: ChildProps) {
  return (
    <ChessTools.Provider value={root.toolProvider}>
      <Renderer.Root {...root} library={library}>{children}</Renderer.Root>
    </ChessTools.Provider>
  )
}
