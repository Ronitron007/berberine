/**
 * The cases of `widget_turn_on` for a widget that does not start (`widget_reach.turn_on`), for tools/widgets-mcp.mjs. That
 * check imports this file and passes its helpers in, so this file runs nothing by itself.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { legacyTemplateText } from './fixtures/legacy-widget-template.mjs'

const REASON = 'the check stops this start'
/** The limit of `berberine/mcp/src/reach.ts` (TURN_ON_LIMIT_MS), with time for the answer. */
const ANSWER_MS = 25_000

/** The template widget with the statement `fault` at its start. It acts only while the host has the key `reachFault`: the gates have no key. */
function source(slug, title, fault) {
  const text = legacyTemplateText(slug, title)
  const out = text.replace('export function apply(ctx: WidgetContext): void {\n', `export async function apply(ctx: WidgetContext): Promise<void> {\n  ${fault}\n`)
  if (out === text) throw new Error('the template has no apply line')
  return out
}

/** agent_fixes.errors: while the start of `slug` never ends, no tool with the slug says that the widget does not exist. */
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

/** @param {object} t client and body (MCP), check, main (an action of main), inspector (code in the host), and work, a new folder */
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

/** A new MCP client with its own token. After a host start, it waits for the route: the bundles load after the URL prints. */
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

/** The exit code of a host process, or its signal. */
export const exitOf = async (host) => host.exitCode ?? host.signalCode ?? await new Promise((resolve) => { host.once('exit', (code, signal) => { resolve(code ?? signal) }) })

/**
 * A widget whose start crashes the host: no answer says that the widget does not exist. The part starts the host again,
 * because the part before it leaves a stand-in of Electron main in the host. The host ends here, so this part runs last. `openInspector` and `connect` (a new MCP client) are functions of the check, and
 * `host` gives its host process, and `start` starts a new one.
 */
export async function reachCrashPart({ connect, openInspector, body, check, main, host, start, work }) {
  const slug = 'reach-crash'
  host().kill('SIGKILL')
  await exitOf(host())
  await start()
  const client = await connect()
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  mkdirSync(join(work, 'src'), { recursive: true })
  writeFileSync(join(work, 'src', 'index.ts'), source(slug, 'Reach crashes', `const fault = (globalThis as { reachFault?: Promise<void> }).reachFault
  if (fault !== undefined) { ctx.timeout(() => { throw new Error('${REASON}') }, 50); await fault }`))
  const installed = await tool('widget_install', { dir: work })
  await main('turnOff', { slug })
  const inspector = await openInspector()
  // The crash comes while the start runs. Then the start ends, so the host can dispose its plugins and answer.
  await inspector.run('globalThis.reachFault = new Promise((resolve) => { setTimeout(resolve, 400) })')
  inspector.close()

  const turnedOn = tool('widget_turn_on', { slug }).catch((error) => ({ cut: String(error).slice(0, 200) }))
  // Each tool in turn until the host is gone.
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
}
