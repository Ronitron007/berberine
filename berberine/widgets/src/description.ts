/**
 * The answer of `describe()` of the widget runtime: the contract of a widget (spec `contract`).
 * @module @berberine/widgets/description
 */
import type { Subscription } from './composable/index.ts'
import type { WidgetSummary } from './index.ts'

/** One action in `describe()`. */
export interface WidgetActionDescription {
  shared?: true
  name: string
  /** What the action does (`contract.description`), or null when the definition has no such line. */
  description: string | null
  kind: 'query' | 'mutation'
  /** The JSON Schema of the `args` to send (`argsJsonSchema`), or null when the action takes no args schema. */
  args: unknown
  /**
   * The JSON Schema of the result, from the return type of the handler (`contract.returns`). A `$ref` points into `$defs`
   * of the answer. Null for a bundle from before `contract.returns`.
   */
  returns: Record<string, unknown> | null
  /** The timeout that applies: the action value, else the widget value, else 5 s. */
  timeoutMs: number
}

/** The answer of `describe()`. */
export interface WidgetDescription extends WidgetSummary {
  /** What the widget is for (`contract.about`), or null when the definition has no such line. A widget that is off has none. */
  about?: string | null
  /** Each missing author line, `about` or `<action>.description` (`contract.existing`). Absent when none is missing. */
  gaps?: string[]
  subscriptions?: Subscription[]
  actions: WidgetActionDescription[]
  /** The named types that `returns` of the actions refer to (`contract.returns`). Absent when there is none. */
  $defs?: Record<string, Record<string, unknown>>
  /** The component set of the program (`main_widget.catalog`). Only a live widget has it: a failed or off widget has no definition. */
  catalog?: string
}
