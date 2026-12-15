/**
 * The child of the ask page. It puts the tool provider of the core in a context, so the inbox can call the mutation
 * `answer` with what the operator chose or typed.
 */
import { Renderer } from '@openuidev/react-lang'
import type { ChildProps } from '@berberine/widget-kit'
import { library } from './library.tsx'
import { ToolsContext, type CallTool } from './tools.ts'

export const CATALOG_ID = 'ask@1'

export function Child({ root, children }: ChildProps) {
  const provider = root.toolProvider as unknown as { callTool?: CallTool } | null
  const call: CallTool | null = provider !== null && typeof provider.callTool === 'function' ? provider.callTool.bind(provider) : null
  return (
    <ToolsContext.Provider value={call}>
      <Renderer.Root {...root} library={library}>{children}</Renderer.Root>
    </ToolsContext.Provider>
  )
}
