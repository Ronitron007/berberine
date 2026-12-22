/**
 * The test run gate of an install (`widget_phase2.creation.gates`): it runs the compiled bundle in a throwaway process.
 * @module @berberine/mcp/test-gate
 */
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import type { GapRule } from './contract-gaps.ts'
import type { GateReport } from './creation.ts'
import type { RenderAnswer } from './page-gate.ts'
import type { TestRunReport, TestRunWidget } from './testrun-child.ts'

/** The heap limit of the test run process in MB. */
const TEST_HEAP_MB = 256
/** How long timers run after `apply` and the action calls. */
const TEST_WINDOW_MS = 1_500
/** The test run fails when the child prints nothing for this long after its first line: a loop holds it. */
const TEST_STALL_MS = 750
/**
 * A tick of the stall timer that comes this long after the tick before it starts the stall gap again and gives no
 * verdict (`widget_phase2.creation.stall`). After a pause this long of the host event loop, lines of the child can wait
 * unread in the pipe, and the timer can run before the host reads them.
 */
const TEST_LATE_TICK_MS = 250
/** The child must print its first line within this time. A cold start of the executable is slow. */
const TEST_START_MS = 10_000
/** The hard limit of one test run, also when the child keeps printing. */
const TEST_LIMIT_MS = 15_000
const MAX_DIAGNOSTICS = 20

const elapsed = (started: number): number => Math.round(performance.now() - started)

/** The answer of each query action of `slug` in the test run, for the render check of the page. */
function queryAnswers(report: TestRunReport, slug: string): Record<string, RenderAnswer> {
  const answers: Record<string, RenderAnswer> = {}
  for (const action of report.actions) {
    if (action.slug !== slug || action.kind !== 'query') continue
    if (action.outcome === 'ok') answers[action.name] = { ok: true, result: action.result ?? null }
    else answers[action.name] = { ok: false, message: action.message ?? `the test run did not call ${action.name}` }
  }
  return answers
}

/** Run the compiled bundle in a throwaway process. Gives the report, the one registered widget, and its query answers. */
export async function testGate(staging: string, child: string, gaps: GapRule = 'refuse'): Promise<{ report: GateReport, run: TestRunReport | undefined, widget: TestRunWidget | undefined, answers: Record<string, RenderAnswer> }> {
  const started = performance.now()
  const run = spawn(process.execPath, [`--max-old-space-size=${String(TEST_HEAP_MB)}`, child, join(staging, 'out', 'index.js'), String(TEST_WINDOW_MS), gaps], {
    cwd: staging,
    env: { PATH: process.env.PATH ?? '', ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  // The stall clock starts at the first line, so the start of the child is not a stall.
  let last: number | undefined
  let step = 'load'
  let result: TestRunReport | undefined
  let stderr = ''
  let buffer = ''
  let killed: string | undefined
  run.stdout.setEncoding('utf8')
  run.stderr.setEncoding('utf8')
  run.stdout.on('data', (chunk: string) => {
    last = performance.now()
    buffer += chunk
    let end = buffer.indexOf('\n')
    while (end !== -1) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 1)
      if (line.startsWith('STEP ')) step = line.slice(5)
      else if (line.startsWith('RESULT ')) result = JSON.parse(line.slice(7)) as TestRunReport
      end = buffer.indexOf('\n')
    }
  })
  run.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-4_000) })
  let ticked = performance.now()
  const watch = setInterval(() => {
    const now = performance.now()
    const late = now - ticked > TEST_LATE_TICK_MS
    ticked = now
    if (late) {
      if (last !== undefined) last = now
      return
    }
    if (last === undefined) {
      if (now - started > TEST_START_MS) killed = `the test process printed nothing in ${String(TEST_START_MS)} ms after its start`
    } else if (now - last > TEST_STALL_MS) killed = `stall: the widget held the process for more than ${String(TEST_STALL_MS)} ms during ${step}. A loop or a long synchronous job blocks the host.`
    else if (now - started > TEST_LIMIT_MS) killed = `the test run took longer than ${String(TEST_LIMIT_MS)} ms (during ${step})`
    if (killed !== undefined) run.kill('SIGKILL')
  }, 50)
  const [code, signal] = await new Promise<[number | null, NodeJS.Signals | null]>((resolve) => {
    run.once('close', (exit, sig) => { resolve([exit, sig]) })
  })
  clearInterval(watch)
  const diagnostics: string[] = []
  const warnings: string[] = []
  if (killed !== undefined) diagnostics.push(killed)
  else if (result === undefined) {
    const memory = /heap|out of memory/i.test(stderr) ? ` (out of memory: the limit is ${String(TEST_HEAP_MB)} MB)` : ''
    diagnostics.push(`the test process ended during ${step} with ${String(code ?? signal)}${memory}: ${stderr.trim().split('\n').slice(0, 3).join(' | ').slice(0, 400)}`)
  }
  if (result !== undefined) {
    if (result.applyError !== null) diagnostics.push(`apply failed: ${result.applyError}`)
    for (const fault of result.faults) diagnostics.push(`${fault.kind}: ${fault.message}. This ends the host. Catch it in the widget.`)
    if (result.applyError === null && result.widgets.length !== 1) {
      diagnostics.push(`the bundle registered ${String(result.widgets.length)} widgets; it must register exactly one with ctx.widgets.register`)
    }
    if (result.gaps.length > 0) warnings.push(`the widget has no ${result.gaps.join(', ')}. widget_describe names each one in gaps.`)
    for (const action of result.actions) {
      if (action.outcome === 'threw') warnings.push(`action ${action.name} threw: ${action.message ?? ''}`)
      else if (action.outcome === 'skipped') warnings.push(`action ${action.name}: ${action.message ?? 'not called'}`)
    }
  }
  const ok = diagnostics.length === 0
  const widget = ok ? result?.widgets[0] : undefined
  const answers = result === undefined || widget === undefined ? {} : queryAnswers(result, widget.slug)
  return { report: { gate: 'test', ok, ms: elapsed(started), diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS), warnings }, run: result, widget, answers }
}
