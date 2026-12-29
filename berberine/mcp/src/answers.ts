import type { Context } from '@deepseek-ai/cordis'
import type { CallOutcome, WidgetActionDescription } from '@berberine/widgets'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { WidgetInstaller } from './creation.ts'
import { memoriesOrReason } from './memory-tool.ts'
import { STALE_PAGE_HINT, useHint } from './interact-guide.ts'
import { adviseAuthor } from './output-gate.ts'
import { ReachError } from './reach.ts'
import type { SourceFolder } from './source-copy.ts'
import { stalePages } from './shell-hash.ts'
import { hasSlot, shownAnswer, type ShownDeps } from './shown.ts'

const ARGS_LIMIT = 4_000
const ARGS_STEP = 'Fix args to match the JSON Schema in args of this error, then call widget_call again.'
const LARGE_ARGS_STEP = 'Fix args to match the args schema of this action in widget_describe, then call widget_call again.'

export function ignoredInput(schema: z.ZodType, input: unknown): string[] {
  if (!(schema instanceof z.ZodObject) || schema.def.catchall !== undefined || typeof input !== 'object' || input === null) return []
  return Object.keys(input).filter((name) => !Object.hasOwn(schema.shape, name))
}

const IGNORED_LIMIT = 20

export function withIgnored(answer: CallToolResult, names: readonly string[]): CallToolResult {
  if (names.length === 0) return answer
  const more = names.length - IGNORED_LIMIT
  const ignored = more > 0 ? [...names.slice(0, IGNORED_LIMIT), `and ${String(more)} more`] : names
  if (answer.structuredContent === undefined) return { ...answer, content: [...answer.content, { type: 'text', text: JSON.stringify({ ignored }) }] }
  const body = { ...answer.structuredContent, ignored }
  return { ...answer, content: [{ type: 'text', text: JSON.stringify(body) }], structuredContent: body }
}

export function agentAction(action: WidgetActionDescription): Partial<WidgetActionDescription> {
  const { name, kind, description } = action
  return description?.startsWith('Only for the page') === true ? { name, kind, description } : action
}

export function sourceFields(source: SourceFolder | undefined): { source?: string, sourceNote?: string } {
  if (source === undefined) return {}
  if (source.from === 'folder') return { source: source.folder }
  const late = source.from === 'late-copy' ? ' The app made the copy after the install, so it can be newer than the code that runs.' : ''
  const sourceNote = source.from !== 'none'
    ? `The folder ${source.recorded} is gone. source is the copy that the app keeps.${late} Do not edit it: the next install deletes it. To change the widget, copy it to a new folder, edit the files there, and call widget_install with the new folder. The state stays.`
    : `The folder ${source.recorded} is gone, and the app has no copy. To change the widget, write it again in a new folder with the same slug, and call widget_install. The state stays.`
  return { source: source.folder, sourceNote }
}

export const describeInput = z.object({ slug: z.string(), part: z.enum(['memories']).optional() })

export async function describeAnswer({ widgets, widgetRecords, logger }: Context, installer: WidgetInstaller | undefined, { slug, part }: z.infer<typeof describeInput>): Promise<Record<string, unknown>> {
  const { rev: _rev, actions, ...description } = widgets.describe(slug)
  if (part === 'memories') return { slug, title: description.title, memories: await widgetRecords.memories(slug) }
  const source = sourceFields(await installer?.sourceFolder(slug))
  const notes = await widgetRecords.notes(slug)
  const located = { ...description, actions: actions.map(agentAction), notes, ...source }
  if (description.off !== undefined) {
    const { title, codeTitle = title, ...rest } = located
    const stored = await installer?.stored([slug])
    return { ...rest, ...widgetRecords.titles(slug, stored?.get(slug)?.title ?? codeTitle) }
  }
  const memories = await memoriesOrReason((one) => widgetRecords.memories(one), slug, logger)
  const hint = useHint(hasSlot(widgets.get(slug).data))
  if (installer === undefined || !(await stalePages(installer.root, [slug])).has(slug)) return { ...located, ...memories, hint }
  return { ...located, ...memories, stalePage: true, hint: `${STALE_PAGE_HINT} ${hint}` }
}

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

export interface CallInput {
  slug: string
  action: string
  args?: Record<string, unknown> | undefined
  requestId?: string | undefined
}

export async function callAnswer({ widgets, widgetRecords }: Context, agentId: string, { slug, action, args = {}, requestId }: CallInput, signals: { request: AbortSignal, stop: AbortSignal }, ignored: string[]): Promise<Record<string, unknown>> {
  ignored.push(...widgetRecords.ignoredArgs(slug, action, args))
  let outcome: CallOutcome
  try {
    outcome = await widgets.call(slug, action, args, { caller: agentId, ...(requestId === undefined ? {} : { requestId }) })
  } catch (error) {
    throw argsError(error, () => widgets.describe(slug).actions.find((item) => item.name === action)?.args)
  }
  const advised = adviseAuthor(outcome)
  if (outcome.resultLost === true) return { ...advised, nextStep: 'The call wrote before a host restart, and its answer was lost. Read the state with widget_changes with the slug. Do not send this requestId again for a new operation.' }
  if (action !== 'draw' && action !== 'edit') return { ...advised }
  const deps: ShownDeps = { state: (one) => widgets.get(one).data, minimised: (one) => widgetRecords.windowData(one).minimised, hasWindows: process.connected, listen: widgets.listen.bind(widgets), stop: signals.stop }
  return { ...advised, result: await shownAnswer(deps, slug, args, outcome.result, signals.request) }
}
