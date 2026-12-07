import { createContext } from 'react'

export type CallTool = (request: { name: string, arguments?: Record<string, unknown> }) => Promise<unknown>
export const ToolsContext = createContext<CallTool | null>(null)
