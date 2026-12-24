import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { McpClientLike, RendererProps } from '@openuidev/react-lang'

type Tools = NonNullable<RendererProps['toolProvider']> | null

export type CallResult =
  | { ok: true, result: unknown }
  | { ok: false, message: string, code?: string, nextStep?: string }

export type CallAction = (name: string, args?: Record<string, unknown>) => Promise<CallResult>

const CallContext = createContext<CallAction | undefined>(undefined)
const ToolsContext = createContext<Tools | undefined>(undefined)

function isMcpClient(tools: NonNullable<Tools>): tools is McpClientLike {
  return typeof (tools as Partial<McpClientLike>).callTool === 'function'
}

function settle(result: unknown): CallResult {
  if (typeof result !== 'object' || result === null) return { ok: true, result }
  const { ok, message, code, nextStep } = result as Record<string, unknown>
  if (ok !== false || typeof message !== 'string') return { ok: true, result }
  return { ok: false, message, ...(typeof code === 'string' ? { code } : {}), ...(typeof nextStep === 'string' ? { nextStep } : {}) }
}

function makeCall(tools: Tools): CallAction {
  return async (name, args = {}) => {
    if (tools === null) return { ok: false, message: 'The page has no connection to the host.' }
    try {
      if (isMcpClient(tools)) {
        const answer = await tools.callTool({ name, arguments: args })
        if (answer.isError !== true) return settle(answer.structuredContent)
        const text = answer.content.map((item) => item.text ?? '').join(' ').trim()
        return { ok: false, message: text === '' ? `The host could not run ${name}.` : text }
      }
      const handler = tools[name]
      if (handler === undefined) return { ok: false, message: `The page has no action ${name}.` }
      return settle(await handler(args))
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }
}

export function CallProvider({ tools, children }: { tools: Tools, children: ReactNode }) {
  const call = useMemo(() => makeCall(tools), [tools])
  return (
    <ToolsContext.Provider value={tools}>
      <CallContext.Provider value={call}>{children}</CallContext.Provider>
    </ToolsContext.Provider>
  )
}

const outsidePage = (hook: string): Error => new Error(`${hook}: the component is outside the page of a widget`)

export function useCall(): CallAction {
  const call = useContext(CallContext)
  if (call === undefined) throw outsidePage('useCall')
  return call
}

export function useToolProvider(): Tools {
  const tools = useContext(ToolsContext)
  if (tools === undefined) throw outsidePage('useToolProvider')
  return tools
}
