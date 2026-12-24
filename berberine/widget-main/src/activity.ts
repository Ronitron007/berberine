import type { CallContents, CallFilter, CallList, CallTraceService, McpSettingsService } from '@berberine/mcp'
import { z } from 'zod'

export type ActivityRefusal = 'unavailable' | 'settings-unreadable' | 'write-failed' | 'calls-unreadable' | 'clear-failed' | 'unknown-call'

export type Recording =
  | { on: boolean }
  | { on: false, problem: { code: 'settings-unreadable' | 'write-failed', message: string } }

export type Activity = CallList & { recording: Recording, eventsFolder: string }

export const callsInput = z.object({ agent: z.string().optional(), widget: z.string().optional(), failed: z.boolean().optional() })
export const callInput = z.object({ id: z.string() })
export const traceCallsInput = z.object({ on: z.boolean() })

export type RecordedCallsAccess = Pick<CallTraceService, 'failed' | 'list' | 'contents' | 'clear' | 'eventsFolder'>
export type TraceSettingAccess = Pick<McpSettingsService, 'traceCalls' | 'setTraceCalls'>

interface ActivityHost {
  trace: () => RecordedCallsAccess | undefined
  settings: () => TraceSettingAccess | undefined
  asHost: <Result>(run: () => Result) => Result
  refuse: (code: ActivityRefusal, message: string) => never
}

export interface ActivityActions {
  list: (filter: CallFilter) => Promise<Activity>
  contents: (id: string) => Promise<CallContents>
  record: (on: boolean) => Promise<{ on: boolean }>
  clear: () => Promise<{ cleared: true }>
}

const textOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

export function activityActions({ trace, settings, asHost, refuse }: ActivityHost): ActivityActions {
  function present<Part>(part: Part | undefined): Part {
    return part ?? refuse('unavailable', 'this host has no MCP server, so it records no calls')
  }

  async function reading<Result>(read: (calls: RecordedCallsAccess) => Promise<Result>): Promise<Result> {
    const calls = present(trace())
    try {
      return await asHost(() => read(calls))
    } catch (error) {
      return refuse('calls-unreadable', `the recorded calls could not be read: ${textOf(error)}`)
    }
  }

  async function recording(): Promise<Recording> {
    const setting = await asHost(() => present(settings()).traceCalls())
    if (!setting.ok) return { on: false, problem: { code: setting.code, message: setting.message } }
    if (setting.on && present(trace()).failed()) {
      return { on: false, problem: { code: 'write-failed', message: 'berberine could not write a call, so it records no calls until its next start. The log of the app has the cause.' } }
    }
    return { on: setting.on }
  }

  return {
    list: async (filter) => {
      const [calls, state] = await Promise.all([reading((service) => service.list(filter)), recording()])
      return { ...calls, recording: state, eventsFolder: present(trace()).eventsFolder }
    },
    contents: async (id) => await reading((service) => service.contents(id))
      ?? refuse('unknown-call', 'This call is not in the records any more: somebody cleared them, or the call was too old.'),
    record: async (on) => {
      const result = await asHost(() => present(settings()).setTraceCalls(on))
      if (!result.ok) return refuse(result.code, result.message)
      return { on: result.on }
    },
    clear: async () => {
      const calls = present(trace())
      try {
        await asHost(() => calls.clear())
      } catch (error) {
        return refuse('clear-failed', `not each record was deleted: ${textOf(error)}`)
      }
      return { cleared: true }
    },
  }
}
