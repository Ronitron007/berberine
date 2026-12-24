import type { Subscription } from './composable/index.ts'
import type { WidgetSummary } from './index.ts'

export interface WidgetActionDescription {
  shared?: true
  name: string
  description: string | null
  kind: 'query' | 'mutation'
  args: unknown
  returns: Record<string, unknown> | null
  timeoutMs: number
}

export interface WidgetDescription extends WidgetSummary {
  about?: string | null
  gaps?: string[]
  subscriptions?: Subscription[]
  actions: WidgetActionDescription[]
  $defs?: Record<string, Record<string, unknown>>
  catalog?: string
}
