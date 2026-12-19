/**
 * The action calls of a page (`reuse.call`). A component calls an action of its widget with its own arguments, and shows
 * its own wait and its own refusal. A Mutation statement of the program takes its arguments from the program, and keeps
 * one result for all components.
 * @module @berberine/widget-kit/call
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { McpClientLike, RendererProps } from '@openuidev/react-lang'

/** What runs the actions: the tool provider of the page, or null with no host. */
type Tools = NonNullable<RendererProps['toolProvider']> | null

/**
 * The answer of one call. An action refuses with a throw, or with a result that has `ok: false` and a `message`, and
 * maybe a `code` and a `nextStep`. A call with no answer, such as with no host, is `ok: false` too.
 */
export type CallResult =
  | { ok: true, result: unknown }
  | { ok: false, message: string, code?: string, nextStep?: string }

/** Runs the action `name` of the widget with `args`. The answer never throws. */
export type CallAction = (name: string, args?: Record<string, unknown>) => Promise<CallResult>

const CallContext = createContext<CallAction | undefined>(undefined)
const ToolsContext = createContext<Tools | undefined>(undefined)

function isMcpClient(tools: NonNullable<Tools>): tools is McpClientLike {
  return typeof (tools as Partial<McpClientLike>).callTool === 'function'
}

/** A result with `ok: false` and a message is a refusal. Any other one is the result. */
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

/** Gives the components inside the call function of `tools`, and `tools` itself. The core puts it around each page. */
export function CallProvider({ tools, children }: { tools: Tools, children: ReactNode }) {
  const call = useMemo(() => makeCall(tools), [tools])
  return (
    <ToolsContext.Provider value={tools}>
      <CallContext.Provider value={call}>{children}</CallContext.Provider>
    </ToolsContext.Provider>
  )
}

/** The error of a hook that a component calls outside each CallProvider, so outside the page of a widget. */
const outsidePage = (hook: string): Error => new Error(`${hook}: the component is outside the page of a widget`)

/** Gives `call(action, args)`, which runs an action of the widget. The page reads its queries again after a change. */
export function useCall(): CallAction {
  const call = useContext(CallContext)
  if (call === undefined) throw outsidePage('useCall')
  return call
}

/**
 * Gives the tools of the page: the same object that `call` of {@link useCall} runs, and that the core gives
 * `<Renderer.Root>` as `toolProvider`. It is null with no host. A component that mounts its own `<Renderer.Root>`, such
 * as a slot, gives it these tools, so it needs no outer root (composable_slot S1).
 */
export function useToolProvider(): Tools {
  const tools = useContext(ToolsContext)
  if (tools === undefined) throw outsidePage('useToolProvider')
  return tools
}
