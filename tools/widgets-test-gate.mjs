#!/usr/bin/env node
/**
 * Host-free check of the stall rule of the test run gate (unit widget.gate_stall, spec widget_phase2.creation.stall).
 * It runs the real gates, `runGates` of berberine/mcp/lib/types/creation.js, on the widget source of
 * tools/fixtures/page-widget.mjs with no page/. A wrapper of child_process.spawn sees the stdout of the test process.
 * - With no stop, the test gate passes.
 * - Right after the test process prints `STEP timers`, a busy wait stops the event loop of this process for 1 s: in a
 *   process.nextTick callback of the stdout data, in a setImmediate callback, and in a setTimeout callback. Heartbeats
 *   wait unread in the pipe, and the test gate passes.
 * - A stop of 2 s right after `STEP timers`: the test process prints its result and ends during the stop, and the test
 *   gate passes.
 * - An action that spins 1.5 s, and a ctx.timeout callback that spins 1.5 s: the test gate refuses each widget with a
 *   stall that names the action or `timers`.
 * - The widget of tools/fixtures/commit-gate-widget.mjs (unit commit.gate, spec commit_at_end.gate): the stand-in commits
 *   a mutation call at its end. The report gives `threw` for `writeThenThrow`, and `ok` for `seeWrite` and `draft`.
 * - The widget of tools/fixtures/query-write-widget.mjs (unit gate.query_write, spec commit_at_end.gate): the stand-in
 *   refuses a write of a query to its own slug, as the host does. The report gives `threw` with the refusal text for
 *   `writeCtx` and `writeScope`, `threw` for `writeAfterTimeout`, and `ok` for `writeLater`, `readTwice`, and
 *   `readCount`. No write of a refused query is stored. The write of a `writeLater` timer is stored, the late write of
 *   `writeAfterTimeout` is refused, and the report has no fault. `readTwice` reads the stored state at each read, so its
 *   second read shows the write of the `writeLater` timer.
 * - The widget of tools/fixtures/attention-widget.mjs (unit dock.attention, spec dock.attention): the stand-in takes
 *   `w.attention()` and `ctx.widgets.attention` with the rules of the host. `askInQuery` gives `threw` with the refusal
 *   text of a write, and `askThenThrow` gives `threw` and stores no attention. The report names two stored attentions:
 *   the commit of `ask`, and the timer of `askLater` outside a call. The gate passes with no fault.
 * - The widget of tools/fixtures/slot-gate-widget.mjs (unit slot.host, composable slot): `apply` builds its state with
 *   `ctx.slot.start` and a first drawing, and its actions with `ctx.slot.actions`. The report gives `ok` for `get`,
 *   `guide`, `reset`, and `probe`, which calls `ctx.slot.check` from the built bundle and gets the unknown-port
 *   refusal. With a first drawing that names an unknown port, `apply` throws and the test gate fails.
 * - The widget of tools/fixtures/returns-widget.mjs (unit contract.returns): the gate `output` gives the JSON Schema of
 *   the result of each action: an object, a Promise of an object, a union, and the named state type. An action whose
 *   result holds unknown is refused with the name of the action and the path of the field, and the test run does not start.
 * - Widgets with a contract gap (unit contract.text, spec contract.existing): a missing `about`, a missing `description`,
 *   all of them missing, an empty `about`, and a `description` of 301 characters. Each is refused with a next step that
 *   names the field and the action. Lines of 300 characters pass.
 * Prints `widgets-test-gate: pass` and exits 0 only when every check passes.
 * Needs `corepack pnpm run build:artifacts` first.
 */
import childProcess from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { ATTENTION_THROW_TEXT, attentionSource } from './fixtures/attention-widget.mjs'
import { commitGateSource, THROW_TEXT } from './fixtures/commit-gate-widget.mjs'
import { pageSource } from './fixtures/page-widget.mjs'
import { queryWriteSource } from './fixtures/query-write-widget.mjs'
import { RETURNS, RETURNS_DEFS, returnsSource, UNKNOWN_ACTION } from './fixtures/returns-widget.mjs'
import { BAD_FIRST, slotGateSource } from './fixtures/slot-gate-widget.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SLUG = 'gate-stall'
/** A loop that holds its thread for 1.5 s, twice the stall limit of the test run gate. */
const SPIN = 'const end = Date.now() + 1_500; while (Date.now() < end) { /* spin */ }'

/** The stop of the current test run: the phase of the callback and the milliseconds. Undefined for no stop. */
let stop
/**
 * What the wrapper saw of the current test run: how long the stop held, the first stdout chunk after it, and all the
 * stdout text.
 */
let seen

const spawn = childProcess.spawn
childProcess.spawn = function wrappedSpawn(...args) {
  const child = spawn.apply(this, args)
  if (Array.isArray(args[1]) && args[1].some((arg) => String(arg).endsWith('testrun-child.js'))) observe(child)
  return child
}
syncBuiltinESMExports()
const { runGates } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/types/creation.js')).href)
const { testNextStep } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/types/gate-next-step.js')).href)

const work = mkdtempSync(join(tmpdir(), 'widgets-test-gate-'))
const pages = { slugDir: (slug) => join(work, 'slugs', slug), stagingRoot: join(work, 'page-staging') }
const results = []

function check(name, ok, detail = '') {
  results.push(Boolean(ok))
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
}

/** Busy-wait for `ms` milliseconds. Gives the milliseconds that passed. */
function hold(ms) {
  const start = performance.now()
  while (performance.now() - start < ms) { /* the stop */ }
  return Math.round(performance.now() - start)
}

/** Watch the stdout of the test process. At `STEP timers`, start the stop of the run in its phase. */
function observe(child) {
  const run = { held: 0, after: undefined, out: '' }
  seen = run
  const plan = stop
  let text = ''
  let state = 'before'
  child.stdout.on('data', (chunk) => { run.out += String(chunk) })
  child.stdout.on('data', (chunk) => {
    if (plan === undefined || state === 'waiting' || state === 'done') return
    if (state === 'held') {
      run.after = String(chunk)
      state = 'done'
      return
    }
    text += String(chunk)
    if (!/^STEP timers$/m.test(text)) return
    state = 'waiting'
    const start = () => {
      run.held = hold(plan.ms)
      state = 'held'
    }
    if (plan.phase === 'nextTick') process.nextTick(start)
    else if (plan.phase === 'setImmediate') setImmediate(start)
    else setTimeout(start, 0)
  })
}

/** Write a bundle folder with `source` as src/index.ts and no page/. */
function bundle(name, source) {
  const dir = join(work, name)
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'index.ts'), source)
  return dir
}

/** The fixture source with `addition` after `anchor`. */
function insertAfter(source, anchor, addition) {
  if (!source.includes(anchor)) throw new Error(`the fixture source has no ${JSON.stringify(anchor)}`)
  return source.replace(anchor, `${anchor}${addition}`)
}

/** Run the gates on `dir` with the stop `plan`. Gives the gate reports, the test gate report, and what the wrapper saw. */
async function testRun(dir, plan) {
  stop = plan
  seen = undefined
  try {
    const { gates, returns } = await runGates(dir, pages)
    return { gates, returns, test: gates.find((gate) => gate.gate === 'test'), run: seen }
  } finally {
    stop = undefined
  }
}

const lineCount = (text) => (text ?? '').split('\n').filter((line) => line !== '').length

function describe({ gates, test, run }) {
  const failed = gates.filter((gate) => !gate.ok).map((gate) => `${gate.gate}: ${gate.diagnostics.join(' | ')}`)
  return `test=${String(test?.ok)} ms=${String(test?.ms)} held=${String(run?.held)} waited=${String(lineCount(run?.after))} lines${failed.length === 0 ? '' : ` failed: ${failed.join(' || ')}`}`
}

/** The `RESULT` report of the test process, or undefined. */
function reportOf(run) {
  const line = (run?.out ?? '').split('\n').find((entry) => entry.startsWith('RESULT '))
  return line === undefined ? undefined : JSON.parse(line.slice(7))
}

const stalledIn = (test, step) => test?.ok === false && test.diagnostics.some((line) => line.startsWith('stall:') && line.includes(`during ${step}.`))

let exitCode = 1
try {
  const source = pageSource(SLUG)
  const good = bundle('good', source)

  const plain = await testRun(good, undefined)
  check('with no stop, the test gate passes', plain.test?.ok === true, describe(plain))

  for (const phase of ['nextTick', 'setImmediate', 'setTimeout']) {
    const run = await testRun(good, { phase, ms: 1_000 })
    check(`a 1 s stop of this event loop in a ${phase} callback after STEP timers: heartbeats wait in the pipe, and the test gate passes`,
      run.test?.ok === true && run.run?.held >= 1_000 && lineCount(run.run?.after) >= 2, describe(run))
  }

  const ended = await testRun(good, { phase: 'setImmediate', ms: 2_000 })
  check('a 2 s stop after STEP timers: the test process prints its result and ends during the stop, and the test gate passes',
    ended.test?.ok === true && ended.run?.held >= 2_000 && /^RESULT /m.test(ended.run?.after ?? ''), describe(ended))

  const action = await testRun(bundle('spin-action', insertAfter(source, 'actions: [\n', `      { name: 'spin', kind: 'query', description: 'Hold the process.', handler: () => { ${SPIN} return 0 } },\n`)), undefined)
  check('an action that spins 1.5 s: the test gate refuses the widget with a stall during that action',
    stalledIn(action.test, `action ${SLUG}.spin`), describe(action))

  const timer = await testRun(bundle('spin-timer', insertAfter(source, 'export function apply(ctx: WidgetContext): void {\n', `  ctx.timeout(() => { ${SPIN} }, 300)\n`)), undefined)
  check('a ctx.timeout callback that spins 1.5 s: the test gate refuses the widget with a stall during timers',
    stalledIn(timer.test, 'timers'), describe(timer))

  // The slow work example of the guide (mode create): a synchronous ctx.timeout callback that ends its promise with .catch().
  const { createGuideText } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/types/create-guide.js')).href)
  const guideText = createGuideText('', [], true)
  const example = /```ts\n(ctx\.timeout\(\(\) => \{\n[\s\S]*?\n\}, 0\))\n```/u.exec(guideText)?.[1]
  const slowWork = (code) => insertAfter(source, 'export function apply(ctx: WidgetContext): void {\n', `  const SLUG = '${SLUG}'\n  type State = { count: number, note: string, result: number }\n  const work = async (): Promise<number> => 1\n  ${code}\n`)
  const slow = await testRun(bundle('slow-work', slowWork(example ?? '')), undefined)
  check('the slow work example of the guide passes the compile, lint, output, and test gates', example !== undefined && slow.gates.every((gate) => gate.ok), example === undefined ? 'the guide has no example' : describe(slow))
  const asyncCallback = await testRun(bundle('slow-async', slowWork('ctx.timeout(async () => { await work() }, 0)')), undefined)
  check('a direct async ctx.timeout callback fails the lint gate', asyncCallback.gates.some((gate) => gate.gate === 'lint' && !gate.ok), describe(asyncCallback))

  const commit = await testRun(bundle('commit-gate', commitGateSource('commit-gate')), undefined)
  const report = reportOf(commit.run)
  const outcome = (name) => report?.actions.find((entry) => entry.name === name)
  const commitDetail = `${describe(commit)} actions=${JSON.stringify(report?.actions)} faults=${JSON.stringify(report?.faults)}`
  check('commit.gate: an action that writes and then throws gives threw',
    outcome('writeThenThrow')?.outcome === 'threw' && outcome('writeThenThrow')?.message === THROW_TEXT, commitDetail)
  check('commit.gate: the next action does not see the write of the call that threw',
    outcome('seeWrite')?.outcome === 'ok', commitDetail)
  check('commit.gate: w.state gives the draft, a ctx.widgets.update of the slug of the call changes the draft, a w.update after the handler ended is refused, and the commit stores the draft',
    outcome('draft')?.outcome === 'ok' && report?.faults.length === 0 && commit.test?.ok === true, commitDetail)

  const queries = await testRun(bundle('query-write', queryWriteSource('query-write')), undefined)
  const queryReport = reportOf(queries.run)
  const query = (name) => queryReport?.actions.find((entry) => entry.name === name)
  const queryDetail = `${describe(queries)} actions=${JSON.stringify(queryReport?.actions)} faults=${JSON.stringify(queryReport?.faults)}`
  check('gate.query_write: a query that awaits ctx.widgets.update of its own slug gives threw with the refusal text',
    query('writeCtx')?.outcome === 'threw' && query('writeCtx')?.message === 'the query writeCtx cannot write', queryDetail)
  check('gate.query_write: a query that awaits w.update gives threw with the refusal text',
    query('writeScope')?.outcome === 'threw' && query('writeScope')?.message === 'the query writeScope cannot write', queryDetail)
  check('gate.query_write: no write of a refused query is stored',
    query('readCount')?.outcome === 'ok' && query('readCount')?.result?.state?.n === 0, queryDetail)
  check('gate.query_write: a query reads the stored state at each w.state read, so it sees a write that lands while it runs',
    query('readTwice')?.outcome === 'ok' && query('readTwice')?.result?.before === 0 && query('readTwice')?.result?.after === 1, queryDetail)
  check('gate.query_write: a query that runs past the limit gives threw, and its late write is refused',
    query('writeAfterTimeout')?.outcome === 'threw' && /^no answer in /.test(query('writeAfterTimeout')?.message ?? '') && queryReport?.faults.length === 0, queryDetail)
  check('gate.query_write: a timer of a query that answered writes its own slug, and the gate passes with no fault',
    query('writeLater')?.outcome === 'ok' && queryReport?.faults.length === 0 && queries.test?.ok === true, queryDetail)

  // dock.attention: the attention of a call is a part of its draft, and a query can not ask.
  const asks = await testRun(bundle('attention', attentionSource('attention-gate')), undefined)
  const askReport = reportOf(asks.run)
  const ask = (name) => askReport?.actions.find((entry) => entry.name === name)
  const askDetail = `${describe(asks)} actions=${JSON.stringify(askReport?.actions)} attention=${JSON.stringify(askReport?.attention)} faults=${JSON.stringify(askReport?.faults)}`
  check('dock.attention: w.attention() in a query gives threw with the refusal text of a write',
    ask('askInQuery')?.outcome === 'threw' && ask('askInQuery')?.message === 'the query askInQuery cannot write', askDetail)
  check('dock.attention: a mutation that calls w.attention() and then throws gives threw and stores no attention',
    ask('askThenThrow')?.outcome === 'threw' && ask('askThenThrow')?.message === ATTENTION_THROW_TEXT && !askReport?.attention?.some((entry) => entry.by === 'askThenThrow'), askDetail)
  check('dock.attention: the commit of ask and the timer of askLater each store one attention, and the gate passes with no fault',
    ask('ask')?.outcome === 'ok' && ask('askLater')?.outcome === 'ok' && asks.test?.ok === true && askReport?.faults.length === 0
      && JSON.stringify(askReport?.attention) === JSON.stringify([{ slug: 'attention-gate', by: 'ask' }, { slug: 'attention-gate', by: 'outside' }]), askDetail)

  // commit.runtime: the draft starts at the first w.state read, and only a draft that w.update changed is stored, as in
  // the host. An in-place change of w.state with no w.update stores nothing.
  const readSlug = 'commit-read'
  const readSource = `import type { WidgetContext } from 'berberine:widget'

interface State { n: number }

export const name = 'widget-${readSlug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${readSlug}',
    title: 'Commit read',
    about: 'A widget for a check of berberine.',
    program: 'root = Stack([])',
    initialState: { n: 0 } as State,
    actions: [
      {
        name: 'changeInPlace',
        kind: 'mutation',
        description: 'Change w.state with no w.update.',
        handler: (_args, w) => {
          w.state.n = 5
          return 'changed'
        },
      },
      {
        name: 'seeInPlace',
        kind: 'mutation',
        description: 'Tell if the change of changeInPlace is stored.',
        handler: (_args, w) => {
          if (w.state.n !== 0) throw new Error('seeInPlace sees an in-place change with no w.update')
          return 'clean'
        },
      },
    ],
  })
}
`
  const read = await testRun(bundle(readSlug, readSource), undefined)
  const readReport = reportOf(read.run)
  const readOutcome = (name) => readReport?.actions.find((entry) => entry.name === name)
  check('commit.runtime: an in-place change of w.state with no w.update stores nothing in the test gate, as in the host',
    readOutcome('changeInPlace')?.outcome === 'ok' && readOutcome('seeInPlace')?.outcome === 'ok' && read.test?.ok === true,
    `${describe(read)} actions=${JSON.stringify(readReport?.actions)} faults=${JSON.stringify(readReport?.faults)}`)

  // slot.host (composable slot): the stand-in gives ctx.slot, the shared slot helpers of the runtime, with the real check.
  const slotRun = await testRun(bundle('slot-gate', slotGateSource('slot-gate')), undefined)
  const slotReport = reportOf(slotRun.run)
  const slotAction = (name) => slotReport?.actions.find((entry) => entry.name === name)
  const slotDetail = `${describe(slotRun)} applyError=${String(slotReport?.applyError)} actions=${JSON.stringify(slotReport?.actions?.map(({ result: _result, ...entry }) => entry))} faults=${JSON.stringify(slotReport?.faults)}`
  check('slot.host: apply builds the state with ctx.slot.start and a first drawing, and the actions with ctx.slot.actions',
    slotReport?.applyError === null && ['get', 'guide', 'reset'].every((name) => slotAction(name)?.outcome === 'ok') && slotAction('look') === undefined && slotAction('draw')?.outcome === 'skipped', slotDetail)
  check('slot.host: probe runs ctx.slot.check from the built bundle, and the check refuses the unknown port "nope"',
    slotAction('probe')?.outcome === 'ok' && slotAction('probe')?.result?.some?.((error) => error.includes('there is no port "nope"')) && slotRun.test?.ok === true && slotReport?.faults.length === 0, slotDetail)
  const badSlot = await testRun(bundle('slot-gate-bad', slotGateSource('slot-gate-bad', BAD_FIRST)), undefined)
  const badReport = reportOf(badSlot.run)
  check('slot.host: a first drawing with an unknown port makes apply throw in the test run, and the test gate fails',
    /there is no port "nowhere"/.test(badReport?.applyError ?? '') && badSlot.test?.ok === false,
    `${describe(badSlot)} applyError=${String(badReport?.applyError)}`)

  // contract.returns: the output types come from the return types of the handlers.
  const typed = await testRun(bundle('returns', returnsSource('returns-gate')), undefined)
  check('contract.returns: the gate output gives the schema of an object, a Promise, a union, and the state type, and the named type one time',
    typed.gates.map((gate) => gate.gate).join() === 'compile,lint,output,test' && isDeepStrictEqual(typed.returns, { returns: RETURNS, $defs: RETURNS_DEFS }), `${describe(typed)} ${JSON.stringify(typed.returns)} ${String(typed.gates.find((gate) => gate.gate === 'output')?.ms)} ms`)
  const raw = await testRun(bundle('returns-unknown', returnsSource('returns-unknown', UNKNOWN_ACTION)), undefined)
  const refusal = raw.gates.at(-1)
  check('contract.returns: an action whose result holds unknown is refused with its name and the path of the field, before the test run',
    refusal?.gate === 'output' && !refusal.ok && refusal.diagnostics.length === 1 && /^src\/index\.ts:\d+:\d+: action raw: result\.rows\[\] is unknown$/.test(refusal.diagnostics[0]) && raw.run === undefined, describe(raw))
  // contract.existing: the gates refuse each gap of the author lines, and the next step names the field and the action.
  const ABOUT = "    about: 'A widget for a check of berberine.',\n"
  const GET = " description: 'Give the state.',"
  const ADD = "        description: 'Add to the count.',\n"
  const swap = (...pairs) => pairs.reduce((text, [from, to]) => {
    if (!text.includes(from)) throw new Error(`the fixture source has no ${JSON.stringify(from)}`)
    return text.replace(from, to)
  }, source)
  const toWidget = 'about to the widget definition'
  const toAction = (name) => `description to the action ${name}`
  for (const [name, text, parts] of [
    ['no about', swap([ABOUT, '']), [toWidget]],
    ['no description of get', swap([GET, '']), [toAction('get')]],
    ['no about and no description', swap([ABOUT, ''], [GET, ''], [ADD, '']), [toWidget, toAction('get'), toAction('add')]],
    ['an empty about', swap([ABOUT, "    about: '',\n"]), [toWidget]],
    ['a blank description of add', swap([ADD, "        description: ' ',\n"]), [toAction('add')]],
    ['a description of get with 301 characters', swap([GET, " description: 'x'.repeat(301),"]), [toAction('get')]],
  ]) {
    const run = await testRun(bundle(`gap-${name.replaceAll(' ', '-')}`, text), undefined)
    const failed = run.gates.find((gate) => !gate.ok)
    const nextStep = testNextStep(failed?.diagnostics ?? [])
    check(`contract.text: a widget with ${name} is refused, and the next step names exactly its gaps`,
      failed !== undefined && nextStep?.startsWith(`In src/index.ts, add ${parts.join(', and ')}. `) === true, `${describe(run)} nextStep=${String(nextStep)}`)
  }
  // list_gap_unnamed: the type error of a spread list ends before the name of the missing field.
  const slotGap = await testRun(bundle('gap-slot-list', slotGateSource('gap-slot-list').replace(/( *name: 'probe',[\s\S]*?) *description: '[^']*',\n?/, '$1')), undefined)
  const slotLint = slotGap.gates.find((gate) => !gate.ok)
  check('contract.text: an action with no description behind a spread list is refused, and the next step names the field and the action',
    slotLint?.diagnostics.length === 2 && !slotLint.diagnostics[1].includes("'description' is missing") && testNextStep(slotLint.diagnostics)?.startsWith(`In src/index.ts, add ${toAction('probe')}. `) === true, `${describe(slotGap)} nextStep=${String(testNextStep(slotLint?.diagnostics ?? []))}`)
  const longest = await testRun(bundle('gap-longest', swap([ABOUT, "    about: 'x'.repeat(300),\n"], [GET, " description: 'x'.repeat(300),"])), undefined)
  check('contract.text: lines of 300 characters pass each gate', longest.gates.every((gate) => gate.ok), describe(longest))

  const failed = results.filter((ok) => !ok).length
  if (failed === 0 && results.length > 0) {
    console.log('widgets-test-gate: pass')
    exitCode = 0
  } else {
    console.log(`widgets-test-gate: fail: ${String(failed)} of ${String(results.length)} checks failed`)
  }
} catch (error) {
  console.log(`widgets-test-gate: fail: ${error instanceof Error ? error.stack : String(error)}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
process.exit(exitCode)
