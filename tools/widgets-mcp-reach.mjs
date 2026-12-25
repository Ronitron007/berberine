import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { legacyTemplateText } from './fixtures/legacy-widget-template.mjs'

const REASON = 'the check stops this start'
const ANSWER_MS = 25_000
const START_AFTER_CRASH_MS = 1_000

function source(slug, title, fault) {
  const text = legacyTemplateText(slug, title)
  const out = text.replace('export function apply(ctx: WidgetContext): void {\n', `export async function apply(ctx: WidgetContext): Promise<void> {\n  ${fault}\n`)
  if (out === text) throw new Error('the template has no apply line')
  return out
}

async function startingCase({ tool, check, slug }) {
  const { cursor } = (await tool('widget_changes', {})).body
  const inputs = {
    widget_describe: { slug }, widget_call: { slug, action: 'get' }, widget_changes: { slug }, widget_await: { since: cursor, slugs: [slug], timeoutMs: 1_000 },
    widget_screenshot: { slug }, window_get: { slug }, window_set: { slug, minimised: false }, widget_memory: { slug, op: 'add', text: 'A note.' },
  }
  const errors = {}
  for (const [name, input] of Object.entries(inputs)) errors[name] = (await tool(name, input)).body?.error
  check('each tool with the slug of a widget whose start never ends gives timeout with a next step to call widget_list, and not unknown-widget',
    Object.values(errors).every((error) => error?.code === 'timeout' && error.message.includes('did not end yet') && /widget_list/.test(error.nextStep) && !/widget_reload|widget_install/.test(error.nextStep)), JSON.stringify(errors))
}

export async function reachStartPart({ client, body, check, main, inspector, work }) {
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const slug = 'reach-start'
  const install = (text) => {
    mkdirSync(join(work, 'src'), { recursive: true })
    writeFileSync(join(work, 'src', 'index.ts'), text)
    return tool('widget_install', { dir: work })
  }
  const status = async () => (await tool('widget_list', {})).body?.widgets?.find((widget) => widget.slug === slug)

  const first = await install(source(slug, 'Reach throws', `if ('reachFault' in globalThis) throw new Error('${REASON}')`))
  await main('turnOff', { slug })
  await inspector.run('globalThis.reachFault = true')
  const thrown = await tool('widget_turn_on', { slug })
  const failed = await status()
  await inspector.run('delete globalThis.reachFault')
  check('widget_turn_on of a widget whose apply throws gives widget-failed with the reason of the widget and a next step to fix the source',
    first.body?.application === 'applied' && thrown.isError && thrown.body?.error?.code === 'widget-failed' && thrown.body.error.message.includes(REASON)
      && /widget_reload/.test(thrown.body.error.nextStep ?? '') && /widget_install/.test(thrown.body.error.nextStep) && failed?.status === 'failed',
    JSON.stringify({ first: first.body?.error ?? first.body?.application, thrown: thrown.body, failed }))

  const fixed = await install(source(slug, 'Reach waits', 'await (globalThis as { reachFault?: Promise<void> }).reachFault'))
  const fixedRow = await status()
  check('after that failed Turn on, a reinstall of the fixed source comes up on', fixed.body?.application === 'applied' && fixed.body.turnedOff === undefined && fixedRow?.status === 'on',
    JSON.stringify({ fixed: fixed.body?.error ?? fixed.body?.turnedOff ?? fixed.body?.application, fixedRow }))

  await main('turnOff', { slug })
  await inspector.run('globalThis.reachFault = new Promise((resolve) => { globalThis.reachEnd = resolve })')
  const from = Date.now()
  const waited = await tool('widget_turn_on', { slug })
  const ms = Date.now() - from
  check('widget_turn_on of a widget whose apply never ends answers in its time limit with timeout and a next step to call widget_list',
    waited.isError && waited.body?.error?.code === 'timeout' && ms <= ANSWER_MS && /widget_list/.test(waited.body.error.nextStep ?? ''), JSON.stringify({ ms, waited: waited.body }))

  const again = await tool('widget_turn_on', { slug })
  check('a second widget_turn_on while the start still runs gives timeout, and its next step names no tool that waits behind the start',
    again.body?.error?.code === 'timeout' && /tell the user/.test(again.body.error.nextStep ?? '') && !/widget_reload|widget_install/.test(again.body.error.nextStep), JSON.stringify(again.body))

  await startingCase({ tool, check, slug })
  await inspector.run('globalThis.reachEnd(); delete globalThis.reachFault; delete globalThis.reachEnd')
  let late
  for (let i = 0; i < 50 && late?.status !== 'on'; i += 1) {
    await new Promise((resolve) => { setTimeout(resolve, 200) })
    late = await status()
  }
  check('after that answer, the Turn on goes on: when the start ends, the widget is on', late?.status === 'on', JSON.stringify(late))
  await tool('widget_remove', { slug })
}

const OFF = 'reach-off'
const LINKED = 'reach-linked'
const HELD_CALL_MS = 1_000
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const codeOf = (answer) => answer.isError ? answer.body?.error?.code : 'ok'

function replaced(text, pairs) {
  return pairs.reduce((out, [from, to]) => {
    if (!out.includes(from)) throw new Error(`the template has no text ${from}`)
    return out.replace(from, to)
  }, text)
}

const offSource = () => replaced(source(OFF, 'Reach Off', `if ('reachFault' in globalThis) throw new Error('${REASON}')`), [
  ["{ name: 'get', kind: 'query',", "{ name: 'get', kind: 'query', shared: true,"],
  ["      { name: 'reset',", `      { name: 'held', kind: 'mutation', description: 'Add 10 to the count after a wait.', handler: async (_args, w) => { await (globalThis as { reachHold?: () => Promise<void> }).reachHold?.(); return w.update((state) => ({ count: state.count + 10 })) } },
      { name: 'reset',`],
])

const linkedSource = () => replaced(legacyTemplateText(LINKED, 'Reach Linked'), [
  ['    actions: [\n', `    subscriptions: [{ source: '${OFF}', query: 'get', mutation: 'follow' }],
    actions: [
      { name: 'follow', kind: 'mutation', description: 'Take the count of the source.', args: z.object({ value: z.object({ count: z.number() }) }), handler: ({ value }, w) => w.update(() => ({ count: value.count })) },
`],
])

async function offRefusals({ tool, check, status, settingsFile }) {
  const settings = existsSync(settingsFile) ? readFileSync(settingsFile, 'utf8') : undefined
  writeFileSync(settingsFile, JSON.stringify({ modes: { window: false } }))
  const refused = await tool('widget_turn_off', { slug: OFF })
  if (settings === undefined) rmSync(settingsFile)
  else writeFileSync(settingsFile, settings)
  const unknown = [await tool('widget_turn_off', { slug: 'main' }), await tool('widget_turn_off', { slug: 'reach-ghost' })]
  check('widget_turn_off gives mode-off with modes.window false, and unknown-widget with a next step for main and for a slug that does not exist, and nothing changes',
    codeOf(refused) === 'mode-off' && unknown.every((answer) => codeOf(answer) === 'unknown-widget' && /widget_list/.test(answer.body.error.nextStep ?? '') && !/\bmain\b/.test(answer.body.error.message.split(';')[1] ?? ''))
      && (await status(OFF))?.status === 'on', JSON.stringify({ refused: refused.body, unknown: unknown.map((answer) => answer.body) }))
}

async function offWhileBusy({ tool, check, status, inspector, page }) {
  const count = async (slug) => (await tool('widget_changes', { slug })).body?.state?.count
  const until = async (slug, want) => {
    for (let i = 0; i < 50 && await count(slug) !== want; i += 1) await pause(100)
    return count(slug)
  }
  await tool('widget_call', { slug: OFF, action: 'add', args: { by: 4 }, requestId: 'reach-off-add' })
  const followed = await until(LINKED, 4)
  await tool('window_set', { slug: OFF, minimised: true })

  await inspector.run(`globalThis.reachHold = () => { globalThis.reachHeld = true; return new Promise((resolve) => { setTimeout(resolve, ${String(HELD_CALL_MS)}) }) }`)
  const { cursor } = (await tool('widget_changes', {})).body
  const waiting = tool('widget_await', { since: cursor, slugs: [OFF], timeoutMs: 30_000 })
  const calling = tool('widget_call', { slug: OFF, action: 'held', requestId: 'reach-off-held' })
  for (let i = 0; i < 100 && await inspector.run('return globalThis.reachHeld === true') !== true; i += 1) await pause(20)
  const off = await tool('widget_turn_off', { slug: OFF })
  const [waited, called] = await Promise.all([waiting, calling])
  await inspector.run('delete globalThis.reachHold; delete globalThis.reachHeld')
  const listed = await status(OFF)
  check('widget_turn_off answers with the row of widget_list and the status off, and the routes of the widget go',
    JSON.stringify(off.body) === JSON.stringify({ slug: OFF, title: 'Reach Off', status: 'off', about: 'A widget for a check of berberine.' }) && JSON.stringify(listed) === JSON.stringify(off.body) && await page(OFF) === 404,
    JSON.stringify({ off: off.body, listed, page: await page(OFF) }))
  check('a held widget_await of that widget ends with removed, and the next wait gives widget-off',
    waited.body?.status === 'changed' && waited.body.changes.some((change) => change.slug === OFF && change.kind === 'removed')
      && codeOf(await tool('widget_await', { since: waited.body.cursor, slugs: [OFF], timeoutMs: 1_000 })) === 'widget-off', JSON.stringify(waited.body))
  check('a widget_call that runs during the Turn off ends with its result', codeOf(called) === 'ok' && called.body.result?.count === 14, JSON.stringify(called.body))
  check('a widget that is linked to it keeps its last value, and its calls work',
    followed === 4 && await count(LINKED) === 4 && codeOf(await tool('widget_call', { slug: LINKED, action: 'get' })) === 'ok', JSON.stringify({ followed, now: await count(LINKED) }))

  const since = (await tool('widget_changes', {})).body.cursor
  const again = await tool('widget_turn_off', { slug: OFF })
  const { changes } = (await tool('widget_changes', { since })).body
  check('a second widget_turn_off gives the same row and changes nothing', JSON.stringify(again.body) === JSON.stringify(off.body) && changes.length === 0, JSON.stringify({ again: again.body, changes }))

  const on = await tool('widget_turn_on', { slug: OFF })
  check('widget_turn_on brings the widget back as it was: its state, its window in the dock, and its link',
    on.body?.status === 'on' && on.body.minimised === true && await count(OFF) === 14 && await until(LINKED, 14) === 14, JSON.stringify({ on: on.body, linked: await count(LINKED) }))
}

async function offOrder({ tool, check, status }) {
  const pair = async (first, second) => {
    const one = tool(first, { slug: OFF })
    await pause(20)
    const answers = await Promise.all([one, tool(second, { slug: OFF })])
    return { answers: answers.map((answer) => answer.body?.status ?? codeOf(answer)), end: (await status(OFF))?.status }
  }
  const offOn = await pair('widget_turn_off', 'widget_turn_on')
  const twins = await Promise.all([tool('widget_turn_off', { slug: OFF }), tool('widget_turn_off', { slug: OFF })])
  const onOff = await pair('widget_turn_on', 'widget_turn_off')
  check('a widget_turn_on right after a widget_turn_off ends on, and the other way round ends off; two widget_turn_off at the same time both give off',
    JSON.stringify([offOn, onOff]) === JSON.stringify([{ answers: ['off', 'on'], end: 'on' }, { answers: ['on', 'off'], end: 'off' }]) && twins.every((answer) => answer.body?.status === 'off'),
    JSON.stringify({ offOn, onOff, twins: twins.map((answer) => answer.body) }))
}

export async function reachOffPart({ client, body, check, settingsFile, inspector, page, work }) {
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const status = async (slug) => (await tool('widget_list', {})).body?.widgets?.find((widget) => widget.slug === slug)
  const installed = []
  for (const [slug, text] of [[OFF, offSource()], [LINKED, linkedSource()]]) {
    mkdirSync(join(work, slug, 'src'), { recursive: true })
    writeFileSync(join(work, slug, 'src', 'index.ts'), text)
    installed.push(await tool('widget_install', { dir: join(work, slug) }))
  }
  check('the two widgets of the Turn off part install', installed.every((answer) => answer.body?.application === 'applied'), JSON.stringify(installed.map((answer) => answer.body?.error ?? answer.body?.application)))
  await offRefusals({ tool, check, status, settingsFile })
  await offWhileBusy({ tool, check, status, inspector, page })
  await offOrder({ tool, check, status })

  await inspector.run('globalThis.reachFault = true')
  await tool('widget_turn_on', { slug: OFF })
  const failed = await status(OFF)
  const stopped = await tool('widget_turn_off', { slug: OFF })
  await inspector.run('delete globalThis.reachFault')
  check('widget_turn_off turns a failed widget off', failed?.status === 'failed' && stopped.body?.status === 'off' && (await status(OFF))?.status === 'off', JSON.stringify({ failed, stopped: stopped.body }))
  await tool('widget_remove', { slug: LINKED })
}

async function offAfterStart({ tool, check }) {
  const row = async () => (await tool('widget_list', {})).body?.widgets?.find((widget) => widget.slug === OFF)
  const kept = await row()
  const on = await tool('widget_turn_on', { slug: OFF })
  const state = (await tool('widget_changes', { slug: OFF })).body?.state
  check('after a host start, the widget that widget_turn_off turned off is still off, and widget_turn_on brings it back with its state',
    kept?.status === 'off' && on.body?.status === 'on' && state?.count === 14, JSON.stringify({ kept, on: on.body, state }))
}

async function offInSafeMode({ connect, start, stop, body, check }) {
  process.env.BERBERINE_SAFE_MODE = '1'
  await start().finally(() => { delete process.env.BERBERINE_SAFE_MODE })
  const client = await connect()
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const status = async () => (await tool('widget_list', {})).body?.widgets?.find((widget) => widget.slug === OFF)?.status
  const before = await status()
  const answers = [await tool('widget_turn_off', { slug: OFF }), await tool('widget_turn_off', { slug: OFF })]
  const reloaded = await tool('widget_reload', { slug: OFF })
  check('in safe mode, widget_turn_off gives off, also for a second call, and the stored Turn off keeps a reload off',
    before === 'safe-mode' && answers.every((answer) => answer.body?.status === 'off') && reloaded.body?.turnedOff?.code === 'turned-off', JSON.stringify({ before, answers: answers.map((answer) => answer.body), reloaded: reloaded.body }))
  await client.close()
  await stop()
}

export async function newClient({ base, challenge, Client, StreamableHTTPClientTransport }) {
  const issue = () => fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Late Check', challenge: challenge() }) })
  let answer = await issue()
  for (let i = 0; i < 60 && answer.status === 404; i += 1) {
    await new Promise((resolve) => { setTimeout(resolve, 500) })
    answer = await issue()
  }
  const { token } = await answer.json()
  const client = new Client({ name: 'widgets-mcp-late', version: '0.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${String(token)}` } } }))
  return client
}

export const exitOf = async (host) => host.exitCode ?? host.signalCode ?? await new Promise((resolve) => { host.once('exit', (code, signal) => { resolve(code ?? signal) }) })

export async function reachCrashPart({ connect, openInspector, body, check, main, host, start, work }) {
  const slug = 'reach-crash'
  const stop = () => {
    host().kill('SIGKILL')
    return exitOf(host())
  }
  await stop()
  await start()
  const client = await connect()
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  await offAfterStart({ tool, check })
  mkdirSync(join(work, 'src'), { recursive: true })
  writeFileSync(join(work, 'src', 'index.ts'), source(slug, 'Reach crashes', `const fault = (globalThis as { reachFault?: Promise<void> }).reachFault
  if (fault !== undefined) { ctx.timeout(() => { throw new Error('${REASON}') }, 50); await fault }`))
  const installed = await tool('widget_install', { dir: work })
  await main('turnOff', { slug })
  const inspector = await openInspector()
  await inspector.run(`globalThis.reachFault = new Promise((resolve) => { setTimeout(resolve, ${String(START_AFTER_CRASH_MS)}) })`)
  inspector.close()

  const turnedOn = tool('widget_turn_on', { slug }).catch((error) => ({ cut: String(error).slice(0, 200) }))
  const lists = []
  const ending = []
  try {
    for (;;) {
      lists.push(await tool('widget_list', {}))
      const described = await tool('widget_describe', { slug })
      if (lists.at(-1).isError) ending.push(described.body?.error?.code)
    }
  } catch {
    // The host ended.
  }
  const answer = await turnedOn
  const code = await exitOf(host())
  check('widget_turn_on of a widget whose start crashes the host gives server-stopped, with a next step to read the status in widget_list',
    installed.body?.application === 'applied' && code === 1 && answer.body?.error?.code === 'server-stopped' && /widget_list/.test(answer.body.error.nextStep ?? ''), JSON.stringify({ installed: installed.body?.error ?? 'applied', code, answer }))
  check('until the host ends, each widget_list has the widget or gives server-stopped, and then widget_describe gives server-stopped too',
    lists.length > 0 && lists.every((item) => item.isError ? item.body?.error?.code === 'server-stopped' : item.body.widgets.some((widget) => widget.slug === slug)) && ending.every((item) => item === 'server-stopped'),
    JSON.stringify({ lists: lists.map((item) => item.isError ? item.body?.error?.code : 'ok'), ending }))
  await offInSafeMode({ connect, start, stop, body, check })
}
