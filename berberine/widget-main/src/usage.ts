import type { SetUsageResult, UsageService, UsageView } from '@berberine/mcp'
import { z } from 'zod'

export const usageInput = z.object({ on: z.boolean() })
export const usageNoticeInput = z.object({ did: z.enum(['shown', 'read']) })

export type UsageRefusal = 'unavailable' | 'write-failed'
type UsageAccess = Pick<UsageService, 'view' | 'lastSent' | 'noticeShown' | 'noticeRead' | 'setOn'>

interface UsageHost {
  usage: () => UsageAccess | undefined
  asHost: <Result>(run: () => Result) => Result
  refuse: (code: UsageRefusal, message: string) => never
}

export interface LastSent {
  at: number
  lines: number
  text: string
}

export interface UsageActions {
  view: () => UsageView
  sent: () => { last?: LastSent }
  setOn: (on: boolean) => Promise<UsageView>
  notice: (did: 'shown' | 'read') => Promise<UsageView>
}

export function usageActions({ usage, asHost, refuse }: UsageHost): UsageActions {
  function present(): UsageAccess {
    return usage() ?? refuse('unavailable', 'this host has no MCP server, so it sends nothing')
  }

  async function changed(change: (service: UsageAccess) => Promise<SetUsageResult>): Promise<UsageView> {
    const service = present()
    const result = await asHost(() => change(service))
    return result.ok ? result.view : refuse(result.code, result.message)
  }

  return {
    view: () => present().view(),
    sent: () => {
      const last = present().lastSent()
      return last === undefined ? {} : { last: { at: last.at, lines: last.batch.lines.length, text: JSON.stringify(last.batch, null, 2) } }
    },
    setOn: (on) => changed((service) => service.setOn(on)),
    notice: (did) => changed((service) => did === 'shown' ? service.noticeShown() : service.noticeRead()),
  }
}
