import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { McpClientLike } from '@openuidev/react-lang'
import type { RootProps } from '@berberine/widget-kit'

export type CallOutcome =
  | { ok: true, result: unknown }
  | { ok: false, message: string }

export type CallFn = (action: string, args: Record<string, unknown>) => Promise<CallOutcome>

const CallContext = createContext<CallFn | undefined>(undefined)

function isMcpClient(tools: NonNullable<RootProps['toolProvider']>): tools is McpClientLike {
  return typeof (tools as Partial<McpClientLike>).callTool === 'function'
}

function createCall(tools: RootProps['toolProvider']): CallFn {
  return async (action, args) => {
    if (tools === null) return { ok: false, message: 'No connection to the host.' }
    try {
      if (isMcpClient(tools)) {
        const answer = await tools.callTool({ name: action, arguments: args })
        if (answer.isError === true) {
          const text = answer.content.map((item) => item.text ?? '').join(' ').trim()
          return { ok: false, message: text === '' ? `Action ${action} failed.` : text }
        }
        const payload = answer.structuredContent as { ok?: unknown, message?: unknown } | null | undefined
        if (payload?.ok === false && typeof payload.message === 'string') {
          return { ok: false, message: payload.message }
        }
        return { ok: true, result: answer.structuredContent }
      }
      const handler = tools[action]
      if (handler === undefined) return { ok: false, message: `Unknown action ${action}.` }
      return { ok: true, result: await handler(args) }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }
}

export function CompassCallProvider({ tools, children }: { tools: RootProps['toolProvider'], children: ReactNode }) {
  const call = useMemo(() => createCall(tools), [tools])
  return <CallContext.Provider value={call}>{children}</CallContext.Provider>
}

export function useCompassCall(): CallFn {
  const call = useContext(CallContext)
  if (call === undefined) throw new Error('health-compass: component rendered outside CompassCallProvider')
  return call
}
