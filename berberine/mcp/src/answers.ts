/**
 * The answers of `widget_describe` and `widget_call` for an agent, and the field `ignored` of each tool (`agent_fixes.answers`).
 * @module @berberine/mcp/answers
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CallOutcome, WidgetActionDescription } from '@berberine/widgets'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { WidgetInstaller } from './creation.ts'
import { STALE_PAGE_HINT, useHint } from './interact-guide.ts'
import { adviseAuthor } from './output-gate.ts'
import { ReachError } from './reach.ts'
import { stalePages } from './shell-hash.ts'
import { hasSlot, shownAnswer, type ShownDeps } from './shown.ts'

/** The largest args schema in an `invalid-args` answer, in characters of JSON. */
const ARGS_LIMIT = 4_000
const ARGS_STEP = 'Fix args to match the JSON Schema in args of this error, then call widget_call again.'
const LARGE_ARGS_STEP = 'Fix args to match the args schema of this action in widget_describe, then call widget_call again.'

/** agent_fixes.ignored: the top-level fields of a tool input that `schema` drops. A strict object refuses them, and a loose one keeps them. */
export function ignoredInput(schema: z.ZodType, input: unknown): string[] {
  if (!(schema instanceof z.ZodObject) || schema.def.catchall !== undefined || typeof input !== 'object' || input === null) return []
  return Object.keys(input).filter((name) => !Object.hasOwn(schema.shape, name))
}

/** The most names in `ignored`. A last entry then gives the number of the others. */
const IGNORED_LIMIT = 20

/** The answer with the names of the dropped fields. With none, the answer as it is. */
export function withIgnored(answer: CallToolResult, names: readonly string[]): CallToolResult {
  if (names.length === 0) return answer
  const more = names.length - IGNORED_LIMIT
  const ignored = more > 0 ? [...names.slice(0, IGNORED_LIMIT), `and ${String(more)} more`] : names
  // An image answer has no structured content, so the names come in a text item of their own.
  if (answer.structuredContent === undefined) return { ...answer, content: [...answer.content, { type: 'text', text: JSON.stringify({ ignored }) }] }
  const body = { ...answer.structuredContent, ignored }
  return { ...answer, content: [{ type: 'text', text: JSON.stringify(body) }], structuredContent: body }
}

/** agent_fixes.describe: an action that only the page calls needs no args and no returns in the contract for an agent. */
export function agentAction(action: WidgetActionDescription): Partial<WidgetActionDescription> {
  const { name, kind, description } = action
  return description?.startsWith('Only for the page') === true ? { name, kind, description } : action
}

/** The answer of `widget_describe` for a slug that is not the main widget. */
export async function describeAnswer({ widgets, widgetRecords }: Context, installer: WidgetInstaller | undefined, slug: string): Promise<Record<string, unknown>> {
  // contract.describe: the rev belongs to the state, which widget_changes gives.
  const { rev: _rev, actions, ...description } = widgets.describe(slug)
  // modes.source: only an agent bundle has a source folder; a built-in widget such as sample has none.
  const source = await installer?.source(slug)
  // contract.notes: what earlier agents learned about how to use this widget.
  const notes = await widgetRecords.notes(slug)
  const located = { ...description, actions: actions.map(agentAction), notes, ...(source === undefined ? {} : { source }) }
  // A widget that is off has no state to read; `off` gives the reason.
  if (description.off !== undefined) return located
  const hint = useHint(hasSlot(widgets.get(slug).data))
  // agent_fixes.stale_page: the rule of the panel.
  if (installer === undefined || !(await stalePages(installer.root, [slug])).has(slug)) return { ...located, hint }
  return { ...located, stalePage: true, hint: `${STALE_PAGE_HINT} ${hint}` }
}

/** agent_fixes.errors: `invalid-args` of an action with the JSON Schema of its args. Any other error comes back as it is. */
export function argsError(error: unknown, readSchema: () => unknown): unknown {
  if (!(error instanceof Error) || error.name !== 'WidgetError' || !('code' in error) || error.code !== 'invalid-args') return error
  let args: unknown
  try {
    args = readSchema()
  } catch {
    // ignore-error: a schema that JSON Schema can not hold, or a widget that just ended, gives no args
    args = undefined
  }
  if (args === undefined || JSON.stringify(args).length > ARGS_LIMIT) return new ReachError('invalid-args', error.message, LARGE_ARGS_STEP)
  return new ReachError('invalid-args', error.message, ARGS_STEP, { args })
}

/** The input of `widget_call`. */
export interface CallInput {
  slug: string
  action: string
  args?: Record<string, unknown> | undefined
  requestId?: string | undefined
}

/**
 * The answer of `widget_call` for a slug that is not the main widget.
 * @param ignored - gets the names of the args that the schema of the action drops.
 */
export async function callAnswer({ widgets, widgetRecords }: Context, agentId: string, { slug, action, args = {}, requestId }: CallInput, signals: { request: AbortSignal, stop: AbortSignal }, ignored: string[]): Promise<Record<string, unknown>> {
  ignored.push(...widgetRecords.ignoredArgs(slug, action, args))
  let outcome: CallOutcome
  try {
    outcome = await widgets.call(slug, action, args, { caller: agentId, ...(requestId === undefined ? {} : { requestId }) })
  } catch (error) {
    throw argsError(error, () => widgets.describe(slug).actions.find((item) => item.name === action)?.args)
  }
  const advised = adviseAuthor(outcome)
  // widget_fv.action: a replay whose answer was lost says so, with the rev of its write.
  if (outcome.resultLost === true) return { ...advised, nextStep: 'The call wrote before a host restart, and its answer was lost. Read the state with widget_changes with the slug. Do not send this requestId again for a new operation.' }
  if (action !== 'draw' && action !== 'edit') return { ...advised }
  const deps: ShownDeps = { state: (one) => widgets.get(one).data, minimised: (one) => widgetRecords.windowData(one).minimised, hasWindows: process.connected, listen: widgets.listen.bind(widgets), stop: signals.stop }
  return { ...advised, result: await shownAnswer(deps, slug, args, outcome.result, signals.request) }
}
