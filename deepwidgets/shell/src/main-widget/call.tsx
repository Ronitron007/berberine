/**
 * The action calls of the row controls of the Widgets tab. The child of main gives its components the tool provider
 * that the core made (`ChildProps.root.toolProvider`), so each control calls one action of main with the slug of its
 * row, and shows its own wait and its own refusal. A Mutation statement of the program keeps one result for all rows.
 * @module @deepwidgets/shell/main-widget/call
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { z } from 'zod'
import type { McpClientLike } from '@openuidev/react-lang'
import type { RootProps } from '@deepwidgets/widget-kit'

/**
 * The answer of one call. A refusal of main (`MainRefusal` of `@deepwidgets/widget-main`) comes as a result with
 * `ok: false` and a `code`. A failed call (no host, a defect of the action) has no `code`.
 */
export type CallResult =
  | { ok: true, result: unknown }
  | { ok: false, message: string, code?: string, nextStep?: string }

/** Call the action `name` of main with `args`. The answer never throws. */
export type CallAction = (name: string, args: Record<string, unknown>) => Promise<CallResult>

const CallContext = createContext<CallAction | undefined>(undefined)

function isMcpClient(tools: NonNullable<RootProps['toolProvider']>): tools is McpClientLike {
  return typeof (tools as Partial<McpClientLike>).callTool === 'function'
}

/** The refusal of main in a call result, read at this boundary. */
const RefusalSchema = z.object({ ok: z.literal(false), code: z.string(), message: z.string(), nextStep: z.string().optional() })

/** A result of main becomes a refusal when it has `ok: false` and a code; else it is the result. */
function settle(result: unknown): CallResult {
  const refusal = RefusalSchema.safeParse(result)
  if (!refusal.success) return { ok: true, result }
  const { code, message, nextStep } = refusal.data
  return { ok: false, code, message, ...(nextStep === undefined ? {} : { nextStep }) }
}

function makeCall(tools: RootProps['toolProvider']): CallAction {
  return async (name, args) => {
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

/** Give the components inside the call function of `tools`. */
export function CallProvider({ tools, children }: { tools: RootProps['toolProvider'], children: ReactNode }) {
  const call = useMemo(() => makeCall(tools), [tools])
  return <CallContext.Provider value={call}>{children}</CallContext.Provider>
}

/** The call function of the nearest {@link CallProvider}. */
export function useCall(): CallAction {
  const call = useContext(CallContext)
  if (call === undefined) throw new Error('main widget: a row control is outside CallProvider')
  return call
}

/**
 * main_widget.panel: quit the app through the action `quit` of main. The host asks Electron main, which calls the same
 * function as the menu item Quit of the menu bar icon, so the confirmation is the one of that item. A refusal stays
 * until the next press.
 */
export function useAppQuit(): { busy: boolean, error: string | undefined, quit: () => void } {
  const call = useCall()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  function quit(): void {
    setBusy(true)
    setError(undefined)
    void call('quit', {}).then((answer) => {
      setBusy(false)
      if (!answer.ok) setError(answer.message)
    })
  }
  return { busy, error, quit }
}
