/**
 * The child of the canvas page. It also puts the tool provider of the core in a context, so the canvas component
 * can call the mutations `report` and `select` with args that it computes (the same /api/widgets/canvas/call path).
 */
import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@deepwidgets/widget-kit'
import { library } from './library.tsx'
import { ToolsContext, type CallTool } from './tools.ts'

export const CATALOG_ID = 'canvas@1'

export function Child({ root, children }: ChildProps) {
  const provider = root.toolProvider as unknown as { callTool?: CallTool } | null
  const call: CallTool | null = provider !== null && typeof provider.callTool === 'function' ? provider.callTool.bind(provider) : null
  return (
    <ToolsContext.Provider value={call}>
      <Renderer.Root {...root} library={library}>{children}</Renderer.Root>
    </ToolsContext.Provider>
  )
}
