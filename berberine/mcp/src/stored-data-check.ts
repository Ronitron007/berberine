import { setImmediate as nextTurn, setTimeout as pause } from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'

export const STORED_CHECK_LIMIT_MS = 2_000
export const START_WRITE_MS = 300

const CALLER = 'widget_install'
const MESSAGE_LENGTH = 300

type Widgets = Pick<Context['widgets'], 'call' | 'describe' | 'list'>
type Problem = { kind: 'late' } | { kind: 'threw' | 'mismatch', message: string }

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, MESSAGE_LENGTH)

async function tryQuery(widgets: Widgets, slug: string, query: string): Promise<Problem | undefined> {
  try {
    const { warning } = await widgets.call(slug, query, {}, { caller: CALLER })
    return warning === undefined ? undefined : { kind: 'mismatch', message: `${warning.field}: ${warning.message}` }
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined
    if (code === 'invalid-args') return undefined
    return code === 'timeout' ? { kind: 'late' } : { kind: 'threw', message: textOf(error) }
  }
}

async function tryAgainAfterStartWrite(widgets: Widgets, slug: string, query: string): Promise<Problem | undefined> {
  const revNow = (): number | undefined => widgets.list().find((widget) => widget.slug === slug)?.rev
  const rev = revNow()
  const problem = await tryQuery(widgets, slug, query)
  if (problem === undefined) return undefined
  await pause(START_WRITE_MS)
  return revNow() === rev ? problem : tryQuery(widgets, slug, query)
}

function warningOf(query: string, problem: Problem): string {
  if (problem.kind === 'late') return `query ${query} gave no answer in time on the data stored before this install, so its result was not checked. Call it with widget_call and read the result.`
  return `query ${query} failed on the data stored before this install: ${problem.message}. Read the old shape too, or migrate the state when the widget starts.`
}

export async function storedDataWarnings(widgets: Widgets, slug: string, testWarnings: readonly string[]): Promise<string[]> {
  let timer: NodeJS.Timeout | undefined
  const limit = new Promise<Problem>((resolve) => { timer = setTimeout(() => { resolve({ kind: 'late' }) }, STORED_CHECK_LIMIT_MS) })
  try {
    const running: Promise<string | undefined>[] = []
    for (const { name, kind } of widgets.describe(slug).actions) {
      if (kind !== 'query') continue
      running.push(Promise.race([tryAgainAfterStartWrite(widgets, slug, name), limit]).then((problem) => {
        const known = problem?.kind === 'threw' && testWarnings.includes(`action ${name} threw: ${problem.message}`)
        return problem === undefined || known ? undefined : warningOf(name, problem)
      }))
      await nextTurn()
    }
    return (await Promise.all(running)).filter((warning) => warning !== undefined)
  } catch (error) {
    return [`the queries of ${slug} were not checked on the data stored before this install: ${textOf(error)}`]
  } finally {
    clearTimeout(timer)
  }
}
