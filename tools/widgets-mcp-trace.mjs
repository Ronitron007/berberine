import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { exitOf } from './widgets-mcp-reach.mjs'

const AGENT = 'Trace Check'
const LONG_TEXT = `a${'😀'.repeat(20_000)}`
const TEXT_LIMIT_BYTES = 64 * 1024
const cutOff = (error) => ({ cutOff: String(error) })
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

function traceReader(home) {
  const folder = join(home, 'berberine', 'calls')
  const text = () => readdirSync(folder).sort().map((name) => readFileSync(join(folder, name), 'utf8')).join('')
  const lines = () => text().split('\n').filter((line) => line !== '').map((line) => JSON.parse(line))
  const mine = () => lines().filter((line) => line.event === 'start' && line.agent === AGENT)
  const endOf = (start) => lines().find((line) => line.event === 'end' && line.id === start?.id)
  const until = async (read) => {
    for (let i = 0; i < 100; i += 1) {
      const found = read()
      if (found) return found
      await pause(30)
    }
    return undefined
  }
  const newest = (tool) => mine().filter((line) => line.tool === tool).at(-1)
  const pairAfter = async (tool, run) => {
    const before = mine().length
    const answer = await run()
    const start = await until(() => mine().slice(before).find((line) => line.tool === tool))
    return { answer, start, end: await until(() => endOf(start)) }
  }
  return { folder, text, lines, mine, endOf, until, newest, pairAfter }
}

async function connectAgent({ base, challenge, Client, StreamableHTTPClientTransport }) {
  let issued
  for (let i = 0; i < 60 && issued?.status !== 200; i += 1) {
    if (issued !== undefined) await pause(500)
    issued = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: AGENT, challenge: challenge() }) })
  }
  const { token, agentId } = await issued.json()
  const headers = { authorization: `Bearer ${String(token)}` }
  const client = new Client({ name: 'widgets-mcp-trace', version: '0.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers } }))
  const raw = (params, signal) => fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params }),
    signal,
  }).then((answer) => answer.text())
  const call = (name, args) => client.callTool({ name, arguments: args })
  const cursor = async () => (await call('widget_changes', {})).structuredContent.cursor
  return { client, token, agentId, raw, call, cursor }
}

async function eachToolCase({ agent, trace, check }) {
  const { tools } = await agent.client.listTools()
  const missing = []
  for (const { name } of tools) {
    const { answer, start, end } = await trace.pairAfter(name, () => agent.call(name, { surprise: 1 }))
    const result = answer.structuredContent?.error?.code ?? 'ok'
    if (start?.agentId !== agent.agentId || end?.result !== result) missing.push({ name, result, start, end })
  }
  const ids = new Set(trace.mine().map((line) => line.id))
  const ends = trace.lines().filter((line) => line.event === 'end' && ids.has(line.id))
  check('trace.record: each registered tool gives one start line and one end line with the code of its answer',
    tools.length >= 15 && missing.length === 0 && ends.length === ids.size, JSON.stringify({ tools: tools.length, missing, starts: ids.size, ends: ends.length }))
}

async function contentsCase({ agent, trace, check, host }) {
  const { version } = JSON.parse(readFileSync(new URL('../berberine/release.json', import.meta.url), 'utf8'))
  const input = { slug: 'sample', action: 'add', args: { by: 1 } }
  const { answer, start, end } = await trace.pairAfter('widget_call', () => agent.call('widget_call', input))
  check('trace.record: a call has its agent, widget, action, version, host, input, answer, duration, and sizes',
    start?.agent === AGENT && start.widget === 'sample' && start.action === 'add' && start.version === version && start.host.pid === host().pid
      && start.contents.input.text === JSON.stringify(input) && start.numbers.inputBytes === JSON.stringify(input).length
      && end?.contents.answer[0].text === answer.content[0].text && end.numbers.answerBytes === Buffer.byteLength(answer.content[0].text) && end.numbers.durationMs > 0,
    JSON.stringify({ start, end }))
  const long = await trace.pairAfter('widget_call', () => agent.call('widget_call', { slug: 'ghost', action: 'get', args: { text: LONG_TEXT } }))
  const kept = long.start?.contents.input
  check('trace.record: a long input keeps its first 64 KiB with whole characters, and its real size',
    kept?.cut === true && kept.bytes > 80_000 && Buffer.byteLength(kept.text) <= TEXT_LIMIT_BYTES && Buffer.byteLength(kept.text) > TEXT_LIMIT_BYTES - 4 && !kept.text.includes('\uFFFD'),
    JSON.stringify({ bytes: kept?.bytes, kept: Buffer.byteLength(kept?.text ?? '') }))
  const today = `${start?.time.slice(0, 10)}.0001.jsonl`
  const modes = [statSync(trace.folder).mode & 0o777, statSync(join(trace.folder, today)).mode & 0o777]
  check('trace.record: the file has the name of the UTC day and its part, and only the user can read the folder and the file', modes[0] === 0o700 && modes[1] === 0o600, JSON.stringify({ today, modes }))
}

async function refusedCase({ agent, trace, check, settingsFile }) {
  const unknown = await trace.pairAfter('ghost_tool', () => agent.raw({ name: 'ghost_tool', arguments: { slug: 'sample' } }))
  check('trace.record: a call of an unknown tool is in the trace with its error', unknown.end?.result === '-32602' && /ghost_tool/.test(unknown.end.contents.answer[0].text), JSON.stringify(unknown))
  writeFileSync(settingsFile, JSON.stringify({ modes: { window: false } }))
  const off = await trace.pairAfter('window_get', () => agent.call('window_get', { slug: 'sample' }))
  rmSync(settingsFile)
  check('trace.record: a call that a mode refuses gives mode-off', off.end?.result === 'mode-off', JSON.stringify(off))
}

async function heldCases({ agent, trace, check, settingsFile }) {
  const add = () => agent.call('widget_call', { slug: 'sample', action: 'add', args: { by: 1 } })
  const hold = async (send = (input) => agent.call('widget_await', input)) => {
    const since = await agent.cursor()
    const before = trace.mine().length
    const wait = send({ since, slugs: ['sample'], timeoutMs: 30_000 }).catch(cutOff)
    const start = await trace.until(() => trace.mine().slice(before).find((line) => line.tool === 'widget_await'))
    return { wait, start, open: trace.endOf(start) === undefined }
  }
  const held = await hold()
  await add()
  await held.wait
  const heldEnd = await trace.until(() => trace.endOf(held.start))
  check('trace.record: a held widget_await has its start line while it waits, and its end line after the change',
    held.start !== undefined && held.open && heldEnd?.result === 'ok' && /"changed"/.test(heldEnd.contents.answer[0].text), JSON.stringify({ held, heldEnd }))

  const cancel = new AbortController()
  const cancelled = await hold((input) => agent.raw({ name: 'widget_await', arguments: input }, cancel.signal))
  cancel.abort()
  await cancelled.wait
  const cancelledEnd = await trace.until(() => trace.endOf(cancelled.start))
  check('trace.record: a call that the agent cancels ends as cancelled', cancelled.open && cancelledEnd?.result === 'cancelled', JSON.stringify({ cancelled, cancelledEnd }))

  const pending = await hold()
  writeFileSync(settingsFile, JSON.stringify({ trace: { calls: false } }))
  const quietFrom = trace.mine().length
  await add()
  await pending.wait
  const pendingEnd = await trace.until(() => trace.endOf(pending.start))
  await pause(200)
  const quietTo = trace.mine().length
  rmSync(settingsFile)
  check('trace.record: with trace.calls false a new call writes nothing, and a call that still runs ends with no contents',
    quietTo === quietFrom && pendingEnd?.result === 'ok' && pendingEnd.contents === undefined, JSON.stringify({ quietFrom, quietTo, pendingEnd }))
}

async function parallelCase({ agent, trace, check }) {
  const before = trace.mine().length
  await Promise.all(Array.from({ length: 40 }, (_, index) => agent.call('widget_call', { slug: 'sample', action: 'get', requestId: `trace-${String(index)}` })))
  const starts = trace.mine().slice(before)
  const ended = await trace.until(() => starts.every((start) => trace.endOf(start) !== undefined))
  const order = trace.lines().map((line) => `${line.event} ${line.id}`)
  check('trace.record: 40 parallel calls each give a start line before their end line',
    starts.length === 40 && ended === true && starts.every(({ id }) => order.indexOf(`start ${id}`) < order.indexOf(`end ${id}`) && order.filter((entry) => entry.endsWith(id)).length === 2),
    JSON.stringify({ starts: starts.length, ended }))
}

const KILL_IN_DESCRIBE = `
  const fiber = mc.loader.ctx.plugin({ name: 'widgets-mcp-trace-check', inject: ['widgets'], apply(ctx) {
    Object.getPrototypeOf(ctx.widgets).describe = () => { process.kill(process.pid, 'SIGKILL') }
  } })
  await fiber`

async function hostEndCases(part, agent) {
  const { trace, check, host, start, openInspector } = part
  const held = agent.call('widget_await', { since: await agent.cursor(), timeoutMs: 44_000 }).catch(cutOff)
  const heldStart = await trace.until(() => trace.newest('widget_await')?.contents.input.text.includes('44000') && trace.newest('widget_await'))
  const inspector = await openInspector()
  await inspector.run(KILL_IN_DESCRIBE)
  inspector.close()
  await agent.call('widget_describe', { slug: 'sample' }).catch(cutOff)
  const killed = await exitOf(host())
  await held
  const fatal = trace.newest('widget_describe')
  check('trace.record: after a kill of the host, the call that ended it and a held call have a start line and no end line',
    killed === 'SIGKILL' && heldStart && trace.endOf(heldStart) === undefined && fatal?.contents.input.text === '{"slug":"sample"}' && trace.endOf(fatal) === undefined,
    JSON.stringify({ killed, heldStart, fatal, end: trace.endOf(fatal) }))

  await start()
  const next = await connectAgent(part)
  const stopped = next.call('widget_await', { since: await next.cursor(), timeoutMs: 43_000 }).catch(cutOff)
  const stoppedStart = await trace.until(() => trace.newest('widget_await')?.contents.input.text.includes('43000') && trace.newest('widget_await'))
  host().kill('SIGTERM')
  await exitOf(host())
  await stopped
  check('trace.record: a stop of the host ends a held call with server-stopped in the trace',
    stoppedStart?.host.pid !== heldStart?.host.pid && trace.endOf(stoppedStart)?.result === 'server-stopped', JSON.stringify({ stoppedStart, end: trace.endOf(stoppedStart) }))
  return next.token
}

export async function tracePart(part) {
  const trace = traceReader(part.home)
  const agent = await connectAgent(part)
  const run = { ...part, trace, agent, settingsFile: join(part.home, 'berberine', 'settings.json') }
  rmSync(run.settingsFile, { force: true })
  await eachToolCase(run)
  await contentsCase(run)
  await refusedCase(run)
  await heldCases(run)
  await parallelCase(run)
  const secondToken = await hostEndCases(run, agent)
  const text = trace.text()
  part.check('trace.record: the trace has no token and no request header', ![agent.token, secondToken, 'authorization', 'Bearer '].some((secret) => text.includes(secret)), `${String(text.length)} characters`)
}
