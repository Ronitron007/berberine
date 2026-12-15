#!/usr/bin/env node
// Wait for the widget `smoke-queue` outside the model (`smoke_queue.requester`, `smoke_queue.master`).
//   node wait.mjs master        ends when the smoke master has work: a queued ticket, or a new request, finish, cancel, allow, or block.
//   node wait.mjs ticket <id>   ends when the ticket is done, rejected, cancelled, or expired, or granted in mode own.
// It talks MCP over stdio to `$BERBERINE_HOME/bin/berberine-mcp` and starts it again after a host restart.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const SLUG = 'smoke-queue'
const BIN = join(process.env.BERBERINE_HOME || join(homedir(), '.berberine'), 'bin', 'berberine-mcp')
const GIVE_UP_MS = Number(process.env.SMOKE_WAIT_GIVE_UP_MS ?? 5 * 60_000)
const AWAIT_MS = 45_000
const BEAT_MS = 4 * 60_000
const END = new Set(['done', 'rejected', 'cancelled', 'expired'])
/** Tool error codes of a host that is starting or stopping. */
const TRANSIENT = new Set(['unknown-widget', 'server-stopped', 'not-running'])

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const log = (text) => { process.stderr.write(`wait.mjs: ${text}\n`) }
const transient = (message) => Object.assign(new Error(message), { transient: true })

let child = null
let ready = null
let nextId = 1
const pending = new Map()

function start() {
  const c = spawn(BIN, ['--app', 'smoke-wait'], { stdio: ['pipe', 'pipe', 'inherit'] })
  child = c
  const fail = (message) => {
    if (child === c) { child = null; ready = null }
    for (const p of pending.values()) p.reject(transient(message))
    pending.clear()
  }
  c.on('exit', (code) => { fail(`the MCP adapter exited with ${String(code)}`) })
  c.on('error', (error) => { fail(`the MCP adapter did not start: ${error.message}`) })
  c.stdin.on('error', () => {})
  createInterface({ input: c.stdout }).on('line', (line) => {
    let message
    try { message = JSON.parse(line) } catch { return }
    const p = pending.get(message.id)
    if (p === undefined) return
    pending.delete(message.id)
    if (message.error !== undefined) p.reject(transient(`berberine: ${message.error.message}`))
    else p.resolve(message.result)
  })
  ready = send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke-wait', version: '1' } })
    .then(() => { c.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`) })
}

function send(method, params, ms = 15_000) {
  return new Promise((resolve, reject) => {
    if (child === null) { reject(transient('no MCP adapter')); return }
    const id = nextId++
    const timer = setTimeout(() => { pending.delete(id); reject(transient(`${method} got no answer in ${String(ms / 1000)} s`)) }, ms)
    pending.set(id, {
      resolve: (value) => { clearTimeout(timer); resolve(value) },
      reject: (error) => { clearTimeout(timer); reject(error) },
    })
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  })
}

/** Call one tool. Retries a transient failure with a new adapter, and gives up after GIVE_UP_MS. */
async function tool(name, args, ms) {
  let since = null
  let backoff = 1000
  for (;;) {
    try {
      if (child === null) start()
      await ready
      const answer = await send('tools/call', { name, arguments: args }, ms)
      const body = answer.structuredContent ?? JSON.parse(answer.content?.[0]?.text ?? '{}')
      if (answer.isError === true) {
        const code = body.error?.code
        if (TRANSIENT.has(code)) throw transient(`${name}: ${code}`)
        throw new Error(`${name}: ${code ?? 'error'}: ${body.error?.message ?? JSON.stringify(body)}`)
      }
      return body
    } catch (error) {
      if (error.transient !== true) throw error
      since ??= Date.now()
      if (Date.now() - since > GIVE_UP_MS) throw new Error(`berberine did not answer for ${String(Math.round((Date.now() - since) / 1000))} s: ${error.message}`)
      log(`${error.message}; again in ${String(backoff / 1000)} s`)
      child?.kill()
      child = null
      ready = null
      await sleep(backoff)
      backoff = Math.min(backoff * 2, 30_000)
    }
  }
}

const call = async (action, args = {}, requestId) => (await tool('widget_call', { slug: SLUG, action, args, ...(requestId === undefined ? {} : { requestId }) })).result
const cursorNow = async () => (await tool('widget_list', {})).cursor
const wait = (since, actions) => tool('widget_await', { since, slugs: [SLUG], kinds: ['call'], actions, timeoutMs: AWAIT_MS }, AWAIT_MS + 20_000)
const print = (value) => { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`) }

async function master() {
  let cursor = await cursorNow()
  await call('beat', {}, randomUUID())
  let beat = Date.now()
  const queue = await call('queue')
  if (queue.allowed && queue.queued.length > 0 && queue.granted === null) { print({ event: 'queued', queue }); return 0 }
  for (;;) {
    const r = await wait(cursor, ['request', 'finish', 'cancel', 'allow', 'block'])
    if (r.status === 'reset') { print({ event: 'reset', queue: await call('queue') }); return 0 }
    if (r.status === 'changed' && r.changes.some((c) => c.outcome === 'ok')) { print({ event: 'changed', changes: r.changes, queue: await call('queue') }); return 0 }
    cursor = r.cursor
    // An expiry is a timer write, not a call, so no await filter sees it.
    if (r.status === 'timeout') {
      const now = await call('queue')
      if (now.allowed && now.queued.length > 0 && now.granted === null) { print({ event: 'queued', queue: now }); return 0 }
    }
    if (Date.now() - beat >= BEAT_MS) { await call('beat', {}, randomUUID()); beat = Date.now() }
  }
}

async function ticket(id) {
  let cursor = await cursorNow()
  for (;;) {
    const t = await call('ticket', { id })
    if (END.has(t.status) || (t.status === 'granted' && t.mode === 'own')) { print(t); return 0 }
    const r = await wait(cursor, ['grant', 'finish', 'reject', 'cancel'])
    cursor = r.status === 'reset' ? await cursorNow() : r.cursor
  }
}

const [mode, id] = process.argv.slice(2)
let code = 2
try {
  if (mode === 'master') code = await master()
  else if (mode === 'ticket' && id !== undefined) code = await ticket(id)
  else process.stderr.write('usage: node wait.mjs master | node wait.mjs ticket <id>\n')
} catch (error) {
  log(error.message)
  code = 1
}
child?.stdin.end()
child?.kill()
process.exit(code)
