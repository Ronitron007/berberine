/**
 * The stdio adapter `berberine-mcp` (`connect.adapter`) against a fake berberine server: the proof check before any
 * `/mcp` POST, JSON and SSE answers, 202, the 401 replay, a drop after send, no port file, a held SSE answer, the
 * modern headers, cancellation, stdin end, and `--app`.
 */
import { execFileSync, spawn } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, type Readable, type Writable } from 'node:stream'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { adapterHome, parseApp, runAdapter } from '../../../berberine/mcp/src/adapter.ts'
import { proofMatches } from '../../../berberine/mcp/src/adapter-host.ts'
import { prepareMcpConnector } from '../scripts/prepare-mcp-connector.ts'

type Handler = (req: IncomingMessage, body: string, res: ServerResponse) => void

interface Fake {
  server: Server
  port: number
  nonce: string
  posts: { headers: IncomingMessage['headers']; body: string }[]
  tokens: number
  /** The next token requests that get Electron main's 503 before a good answer. */
  tokenBusy: number
  wrongProof: boolean
  handler: Handler
}

const cleanup: (() => Promise<void>)[] = []
afterEach(async () => { for (const step of cleanup.splice(0)) await step() })

async function fake(handler: Handler): Promise<Fake> {
  const state: Fake = { server: undefined as unknown as Server, port: 0, nonce: 'test-nonce', posts: [], tokens: 0, tokenBusy: 0, wrongProof: false, handler }
  state.server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk: Buffer) => { body += chunk.toString() })
    req.on('end', () => {
      if (req.url === '/mcp/token') {
        if (state.tokenBusy > 0) {
          state.tokenBusy -= 1
          res.writeHead(503, { 'content-type': 'application/json', 'x-berberine-answer': 'electron-main', 'retry-after': '0' })
          res.end('{}')
          return
        }
        state.tokens += 1
        const { challenge } = JSON.parse(body) as { challenge: string }
        const proof = state.wrongProof ? '0'.repeat(64) : createHmac('sha256', state.nonce).update(challenge).digest('hex')
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ token: `tok${String(state.tokens)}`, agentId: 'x', proof }))
        return
      }
      state.posts.push({ headers: req.headers, body })
      state.handler(req, body, res)
    })
  })
  await new Promise<void>((done) => { state.server.listen(0, '127.0.0.1', done) })
  state.port = (state.server.address() as AddressInfo).port
  cleanup.push(() => new Promise((done) => { state.server.closeAllConnections(); state.server.close(() => { done() }) }))
  return state
}

async function home(port?: number, nonce = 'test-nonce'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'connect-adapter-'))
  cleanup.push(() => rm(dir, { recursive: true, force: true }))
  if (port !== undefined) {
    await writePort(dir, port, nonce)
  }
  return dir
}

interface Started { stdin: Writable; stdout: Readable; stderr: Readable; exit: Promise<number | null> }
type Launch = (argv: string[], env: Record<string, string>, budgetMs: number) => Started

const inNode: Launch = (argv, env, budgetMs) => {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  return { stdin, stdout, stderr, exit: runAdapter({ argv, env, stdin, stdout, stderr, budgetMs }) }
}

const nativeDir = process.platform === 'darwin' ? mkdtempSync(join(tmpdir(), 'mcp-connector-')) : undefined
const native = nativeDir === undefined ? undefined : prepareMcpConnector(nativeDir, process.arch === 'arm64' ? 'arm64' : 'x64', '13.0')
afterAll(() => { if (nativeDir !== undefined) rmSync(nativeDir, { recursive: true, force: true }) })

const inSwift: Launch = (argv, env, budgetMs) => {
  const child = spawn(native ?? '', argv, { env: { ...env, BERBERINE_ADAPTER_BUDGET_MS: String(budgetMs) }, stdio: 'pipe' })
  cleanup.push(async () => { child.kill('SIGKILL') })
  return { stdin: child.stdin, stdout: child.stdout, stderr: child.stderr, exit: new Promise((done) => { child.once('close', done) }) }
}

const launchers: [string, Launch][] = [['node', inNode], ...(native === undefined ? [] : [['swift', inSwift] as [string, Launch]])]

function starter(launch: Launch) {
  return (dir: string, argv = ['--app', 'test-app'], budgetMs = 500) => {
    const run = launch(argv, { DSH_HOME: dir }, budgetMs)
    const lines: unknown[] = []
    let text = ''
    run.stdout.setEncoding('utf8')
    run.stdout.on('data', (chunk: string) => {
      text += chunk
      let i
      while ((i = text.indexOf('\n')) !== -1) { lines.push(JSON.parse(text.slice(0, i))); text = text.slice(i + 1) }
    })
    let errText = ''
    run.stderr.on('data', (chunk: Buffer) => { errText += chunk.toString() })
    return { stdin: run.stdin, lines, exit: run.exit, stderr: () => errText, send: (message: unknown) => { run.stdin.write(`${JSON.stringify(message)}\n`) } }
  }
}

/** Point the port file of `dir` at a host, as Electron main and a CLI host do at a start. */
async function writePort(dir: string, port: number, nonce: string): Promise<void> {
  await mkdir(join(dir, 'berberine'), { recursive: true })
  await writeFile(join(dir, 'berberine', 'mcp.json'), JSON.stringify({ port, nonce, pid: 1, started: 0 }))
}

/** The line that tells the chat app to list the tools again (`agent_fixes.app`). */
const LIST_CHANGED = { jsonrpc: '2.0', method: 'notifications/tools/list_changed' }

async function until(check: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise(done => setTimeout(done, 10))
  }
}

const json = (res: ServerResponse, value: unknown, status = 200): void => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(value))
}
const reply = (body: string, result: unknown = { ok: true }) => ({ jsonrpc: '2.0', id: (JSON.parse(body) as { id: unknown }).id, result })

describe('connect.adapter', () => {
  it('parses --app and checks the proof', () => {
    expect(parseApp(['--app', 'cursor'])).toBe('cursor')
    expect(parseApp(['--app=claude-code'])).toBe('claude-code')
    expect(parseApp([])).toBeUndefined()
    expect(parseApp(['--app'])).toBeUndefined()
    expect(parseApp(['--app', 'x'.repeat(65)])).toBeUndefined()
    const proof = createHmac('sha256', 'n').update('c').digest('hex')
    expect(proofMatches('n', 'c', proof)).toBe(true)
    expect(proofMatches('n', 'c', proof.toUpperCase())).toBe(false)
    expect(proofMatches('m', 'c', proof)).toBe(false)
  })

  it('finds the home in BERBERINE_HOME, then DSH_HOME, then ~/.berberine (rename.boundary)', () => {
    expect(adapterHome({ BERBERINE_HOME: '/b', DSH_HOME: '/d' }, '/u')).toBe('/b')
    expect(adapterHome({ BERBERINE_HOME: ' ', DSH_HOME: '~/d' }, '/u')).toBe('/u/d')
    expect(adapterHome({}, '/u')).toBe('/u/.berberine')
  })
})

describe.each(launchers)('connect.adapter in %s', (_name, launch) => {
  const start = starter(launch)

  it('exits 2 with usage and no I/O when --app is missing', async () => {
    const run = start(await home(), [])
    expect(await run.exit).toBe(2)
    await until(() => run.stderr().includes('usage'))
    expect(run.lines).toEqual([])
  })

  it('relays a JSON answer with the token and the proof checked first', async () => {
    const server = await fake((_req, body, res) => { json(res, reply(body, { tools: [{ name: 'widget_list' }] })) })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toEqual({ jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'widget_list' }] } })
    expect(server.posts[0]?.headers.authorization).toBe('Bearer tok1')
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('relays an SSE answer split in odd chunks, and a 202', async () => {
    const server = await fake((_req, body, res) => {
      const message = JSON.parse(body) as { id?: number }
      if (message.id === undefined) { res.writeHead(202); res.end(); return }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const frame = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/progress', params: { p: 'é' } })}\n\ndata: ${JSON.stringify(reply(body))}\n\n`
      const bytes = Buffer.from(frame)
      res.write(bytes.subarray(0, 7))
      res.write(bytes.subarray(7, 60))
      res.end(bytes.subarray(60))
    })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    run.send({ jsonrpc: '2.0', id: 'a', method: 'ping' })
    await until(() => run.lines.length === 2)
    expect(run.lines).toEqual([
      { jsonrpc: '2.0', method: 'notifications/progress', params: { p: 'é' } },
      { jsonrpc: '2.0', id: 'a', result: { ok: true } },
    ])
    run.stdin.end()
    await run.exit
  })

  it('sends no /mcp POST to a server with a wrong proof (-32001)', async () => {
    const server = await fake((_req, body, res) => { json(res, reply(body)) })
    server.wrongProof = true
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 3, error: { code: -32001, data: { reason: 'proof-failed' } } })
    expect(server.posts).toHaveLength(0)
    run.stdin.end()
    await run.exit
  })

  it('does one new handshake and one resend after a 401; a second 401 is -32000', async () => {
    let refuse = 1
    const server = await fake((_req, body, res) => {
      if (refuse > 0) { refuse -= 1; json(res, { error: 'unknown token' }, 401); return }
      json(res, reply(body))
    })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, result: { ok: true } })
    expect(server.tokens).toBe(2)
    refuse = 2
    run.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    await until(() => run.lines.length === 2)
    expect(run.lines[1]).toMatchObject({ id: 2, error: { code: -32000, data: { reason: 'not-running' } } })
    run.stdin.end()
    await run.exit
  })

  it('answers -32002 and does not send again when the connection drops after the send', async () => {
    const server = await fake((req) => { req.socket.destroy() })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'widget_call' } })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 7, error: { code: -32002, data: { reason: 'outcome-unknown' } } })
    expect(server.posts).toHaveLength(1)
    run.stdin.end()
    await run.exit
  })

  it('answers -32000 when there is no port file', async () => {
    const run = start(await home(), ['--app', 'test-app'], 300)
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, error: { code: -32000, data: { reason: 'not-running' } } })
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('does not let a held SSE answer block the next request; a cancel aborts the POST and keeps the token', async () => {
    const closed: unknown[] = []
    const server = await fake((_req, body, res) => {
      const message = JSON.parse(body) as { id?: unknown; method: string }
      if (message.method === 'subscriptions/listen') {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.write(': held\n\n')
        res.on('close', () => { closed.push(message.id) })
        return
      }
      if (message.id === undefined) { res.writeHead(202); res.end(); return }
      json(res, reply(body))
    })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 'held', method: 'subscriptions/listen' })
    await until(() => server.posts.length === 1)
    run.send({ jsonrpc: '2.0', id: 2, method: 'ping' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 2 })
    run.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 'held' } })
    // The adapter aborted the held POST: the server sees its answer close.
    await until(() => closed.includes('held'))
    run.send({ jsonrpc: '2.0', id: 3, method: 'ping' })
    await until(() => run.lines.length === 2)
    expect(run.lines[1]).toMatchObject({ id: 3 })
    // No line for the cancelled id, and no new handshake: one token for the whole run.
    expect(run.lines.some(line => (line as { id?: unknown }).id === 'held')).toBe(false)
    expect(server.tokens).toBe(1)
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('gives -32002 for an SSE answer that is cut, sends it once, and handshakes again for the next message', async () => {
    const server = await fake((_req, body, res) => {
      const message = JSON.parse(body) as { id?: unknown; method: string }
      if (message.method === 'tools/call') {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.write(': working\n\n')
        setTimeout(() => { res.socket?.destroy() }, 20)
        return
      }
      json(res, reply(body))
    })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'widget_call', arguments: {} } })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, error: { code: -32002, data: { reason: 'outcome-unknown' } } })
    expect(server.posts).toHaveLength(1)
    run.send({ jsonrpc: '2.0', id: 2, method: 'ping' })
    await until(() => run.lines.length === 2)
    expect(run.lines[1]).toMatchObject({ id: 2 })
    expect(server.tokens).toBe(2)
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('gives -32002 for a 502 and never sends the request again', async () => {
    const server = await fake((_req, _body, res) => { json(res, { error: 'the request may have run' }, 502) })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'widget_call', arguments: {} } })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, error: { code: -32002, data: { reason: 'outcome-unknown' } } })
    await new Promise(done => setTimeout(done, 100))
    expect(server.posts).toHaveLength(1)
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('retries the token step after a 503 of Electron main, then sends the message', async () => {
    const server = await fake((_req, body, res) => { json(res, reply(body)) })
    server.tokenBusy = 2
    const run = start(await home(server.port), ['--app', 'test-app'], 2000)
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, result: { ok: true } })
    expect(server.tokens).toBe(1)
    expect(server.posts).toHaveLength(1)
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('answers a duplicate pending id with id null, and answers each other id of that batch', async () => {
    const server = await fake((_req, body, res) => {
      const message = JSON.parse(body) as { method?: string }
      if (message.method === 'subscriptions/listen') {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        res.write(': held\n\n')
        return
      }
      json(res, reply(body))
    })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 5, method: 'subscriptions/listen' })
    await until(() => server.posts.length === 1)
    run.send([{ jsonrpc: '2.0', id: 5, method: 'ping' }, { jsonrpc: '2.0', id: 6, method: 'ping' }])
    await until(() => run.lines.length === 2)
    expect(run.lines[0]).toMatchObject({ id: null, error: { code: -32600, data: { ids: [5] } } })
    expect(run.lines[1]).toMatchObject({ id: 6, error: { code: -32600 } })
    expect(server.posts).toHaveLength(1)
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('sends the modern headers for a request with a body claim and none for a notification', async () => {
    const server = await fake((_req, body, res) => {
      const message = JSON.parse(body) as { id?: unknown }
      if (message.id === undefined) { res.writeHead(202); res.end(); return }
      json(res, reply(body))
    })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: ' spaced ', _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } } })
    await until(() => run.lines.length === 1)
    const headers = server.posts[0]?.headers ?? {}
    expect(headers['mcp-protocol-version']).toBe('2026-07-28')
    expect(headers['mcp-method']).toBe('tools/call')
    expect(headers['mcp-name']).toBe(`=?base64?${Buffer.from(' spaced ').toString('base64')}?=`)
    run.send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    await until(() => server.posts.length === 2)
    expect(server.posts[1]?.headers['mcp-method']).toBeUndefined()
    expect(server.posts[1]?.headers['x-berberine-adapter-exchange']).toBeUndefined()
    run.stdin.end()
    await run.exit
  })

  it('tells the chat app that the tools changed when it binds to a new host, one time, before the answer (agent_fixes.app)', async () => {
    const first = await fake((_req, body, res) => { json(res, reply(body)) })
    const dir = await home(first.port)
    const run = start(dir)
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    await until(() => run.lines.length === 1)
    expect(run.lines, 'no notice for the first host').toEqual([{ jsonrpc: '2.0', id: 1, result: { ok: true } }])
    const next = await fake((_req, body, res) => { json(res, reply(body)) })
    next.nonce = 'next-nonce'
    await writePort(dir, next.port, next.nonce)
    first.server.closeAllConnections()
    await new Promise<void>((done) => { first.server.close(() => { done() }) })
    run.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    await until(() => run.lines.length === 3)
    run.send({ jsonrpc: '2.0', id: 3, method: 'ping' })
    await until(() => run.lines.length === 4)
    expect(run.lines.slice(1)).toEqual([LIST_CHANGED, { jsonrpc: '2.0', id: 2, result: { ok: true } }, { jsonrpc: '2.0', id: 3, result: { ok: true } }])
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('gives no notice for a new handshake with the same host (agent_fixes.app)', async () => {
    let refuse = 0
    const server = await fake((_req, body, res) => {
      if (refuse > 0) { refuse -= 1; json(res, { error: 'unknown token' }, 401); return }
      json(res, reply(body))
    })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    await until(() => run.lines.length === 1)
    refuse = 1
    run.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    await until(() => run.lines.length === 2)
    expect(server.tokens).toBe(2)
    expect(run.lines[1]).toMatchObject({ id: 2, result: { ok: true } })
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('gives one notice in all for a new host and then a new token of that same host (agent_fixes.app)', async () => {
    let refuse = 0
    const server = await fake((_req, body, res) => {
      if (refuse > 0) { refuse -= 1; json(res, { error: 'unknown token' }, 401); return }
      json(res, reply(body))
    })
    const dir = await home(server.port)
    const run = start(dir)
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await until(() => run.lines.length === 1)
    // The second host: the same port, a new nonce, and no token of the first one.
    server.nonce = 'next-nonce'
    await writePort(dir, server.port, server.nonce)
    refuse = 1
    run.send({ jsonrpc: '2.0', id: 2, method: 'ping' })
    await until(() => run.lines.length === 3)
    refuse = 1
    run.send({ jsonrpc: '2.0', id: 3, method: 'ping' })
    await until(() => run.lines.some(line => (line as { id?: unknown }).id === 3))
    expect(server.tokens).toBe(3)
    expect(run.lines).toEqual([
      { jsonrpc: '2.0', id: 1, result: { ok: true } }, LIST_CHANGED,
      { jsonrpc: '2.0', id: 2, result: { ok: true } }, { jsonrpc: '2.0', id: 3, result: { ok: true } },
    ])
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('gives no notice when the first bind fails and a later one works, and one for the host after it (agent_fixes.app)', async () => {
    const dir = await home()
    const run = start(dir, ['--app', 'test-app'], 300)
    run.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, error: { data: { reason: 'not-running' } } })
    const server = await fake((_req, body, res) => { json(res, reply(body)) })
    server.wrongProof = true
    await writePort(dir, server.port, server.nonce)
    run.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    await until(() => run.lines.length === 2)
    expect(run.lines[1]).toMatchObject({ id: 2, error: { data: { reason: 'proof-failed' } } })
    server.wrongProof = false
    run.send({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
    await until(() => run.lines.length === 3)
    expect(run.lines[2], 'the first host of the connection').toEqual({ jsonrpc: '2.0', id: 3, result: { ok: true } })
    // The next host has the same port and a new nonce. It refuses the token of the host before it.
    server.nonce = 'next-nonce'
    await writePort(dir, server.port, server.nonce)
    let refuse = 1
    server.handler = (_req, body, res) => {
      if (refuse > 0) { refuse -= 1; json(res, { error: 'unknown token' }, 401); return }
      json(res, reply(body))
    }
    run.send({ jsonrpc: '2.0', id: 4, method: 'tools/list' })
    await until(() => run.lines.length === 5)
    expect(run.lines.slice(3)).toEqual([LIST_CHANGED, { jsonrpc: '2.0', id: 4, result: { ok: true } }])
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('answers bad JSON and invalid requests on stdout, and exits 0 at stdin end', async () => {
    const server = await fake((_req, body, res) => { json(res, reply(body)) })
    const run = start(await home(server.port))
    run.stdin.write('not json\n\n[]\nnull\n')
    await until(() => run.lines.length === 3)
    expect(run.lines).toMatchObject([
      { id: null, error: { code: -32700 } },
      { id: null, error: { code: -32600 } },
      { id: null, error: { code: -32600 } },
    ])
    expect(server.posts).toHaveLength(0)
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })
  it('POSTs the stdin line as it came, opens no GET, and sends no session id', async () => {
    const server = await fake((_req, body, res) => {
      const message = JSON.parse(body) as { id?: unknown }
      if (message.id === undefined) { res.writeHead(202); res.end(); return }
      res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 'sess-1' })
      res.end(JSON.stringify(reply(body)))
    })
    const run = start(await home(server.port))
    const line = '{ "jsonrpc":"2.0",  "id":1, "method":"initialize", "params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"c","version":"0"}} }'
    run.stdin.write(`${line}\n`)
    await until(() => run.lines.length === 1)
    run.send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    run.send({ jsonrpc: '2.0', id: 2, method: 'ping' })
    await until(() => run.lines.length === 2)
    await new Promise(done => setTimeout(done, 100))
    expect(server.posts[0]?.body).toBe(line)
    expect(server.posts.every(post => post.headers['mcp-session-id'] === undefined)).toBe(true)
    expect(server.posts).toHaveLength(3)
    run.stdin.end()
    await run.exit
  })

  it('after a 503 of Electron main does a new handshake and proof check before the resend', async () => {
    let busy = 1
    const server = await fake((_req, body, res) => {
      if (busy > 0) {
        busy -= 1
        res.writeHead(503, { 'content-type': 'application/json', 'x-berberine-answer': 'electron-main', 'retry-after': '0' })
        res.end('{}')
        return
      }
      json(res, reply(body))
    })
    const run = start(await home(server.port), ['--app', 'test-app'], 2000)
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, result: { ok: true } })
    expect(server.tokens).toBe(2)
    run.stdin.end()
    await run.exit
  })

  it('never writes the token to stdout or stderr', async () => {
    const server = await fake((req) => { req.socket.destroy() })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await until(() => run.lines.length === 1)
    expect(JSON.stringify(run.lines)).not.toContain('tok1')
    expect(run.stderr()).not.toContain('tok1')
    expect(run.stderr()).not.toContain('test-nonce')
    run.stdin.end()
    await run.exit
  })
  it('refuses a second request with an id that is still pending, with no POST', async () => {
    const server = await fake((_req, _body, res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(': held\n\n') })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 5, method: 'subscriptions/listen' })
    await until(() => server.posts.length === 1)
    run.send({ jsonrpc: '2.0', id: 5, method: 'ping' })
    await until(() => run.lines.length === 1)
    // id null: with id 5, the client would settle its first request 5 with this error.
    expect(run.lines[0]).toMatchObject({ id: null, error: { code: -32600, data: { ids: [5] } } })
    expect(server.posts).toHaveLength(1)
    run.stdin.end()
    await run.exit
  })

  it('passes on text that is cut inside an emoji, big numbers, and a large answer as they came', async () => {
    const big = 'x'.repeat(3_000_000)
    const answer = `{"jsonrpc":"2.0","id":1,\n"result":{"cut":"\\ud83d","n":12345678901234567890,"big":"${big}"}}`
    const server = await fake((_req, _body, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(answer) })
    const run = start(await home(server.port), undefined, 5000)
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping', params: { cut: '\ud83d' } })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toEqual(JSON.parse(answer))
    expect(server.posts[0]?.body).toContain('\\ud83d')
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('answers 60 requests at the same time, each one with its own id', async () => {
    const server = await fake((_req, body, res) => { setTimeout(() => { json(res, reply(body, JSON.parse(body))) }, 20) })
    const run = start(await home(server.port), undefined, 5000)
    for (let id = 0; id < 60; id += 1) run.send({ jsonrpc: '2.0', id, method: 'ping' })
    await until(() => run.lines.length === 60)
    for (const line of run.lines as { id: number; result: { id: number } }[]) expect(line.result.id).toBe(line.id)
    expect(server.tokens).toBe(1)
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('drops a late answer for a cancelled id, also when the chat app uses that id again', async () => {
    const held: ServerResponse[] = []
    const server = await fake((_req, body, res) => {
      if (body.startsWith('[')) { held.push(res); return }
      const message = JSON.parse(body) as { id?: unknown }
      if (message.id === undefined) { res.writeHead(202); res.end(); return }
      setTimeout(() => { json(res, reply(body, 'new')) }, 200)
    })
    const run = start(await home(server.port), undefined, 5000)
    run.send([{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', id: 2, method: 'ping' }])
    await until(() => held.length === 1)
    run.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } })
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await until(() => server.posts.length === 3)
    if (launch === inSwift) {
      json(held[0]!, [{ jsonrpc: '2.0', id: 1, result: 'late' }, { jsonrpc: '2.0', id: 2, result: 'two' }])
      await until(() => run.lines.length === 2)
      expect(run.lines).toEqual([{ jsonrpc: '2.0', id: 2, result: 'two' }, { jsonrpc: '2.0', id: 1, result: 'new' }])
    }
    run.stdin.end()
    expect(await run.exit).toBe(0)
  })

  it('gives a new message its own full budget when an older one started the handshake', async () => {
    const dir = await home()
    const run = start(dir, undefined, 1500)
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await new Promise(done => setTimeout(done, 1000))
    run.send({ jsonrpc: '2.0', id: 2, method: 'ping' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, error: { data: { reason: 'not-running' } } })
    const server = await fake((_req, body, res) => { json(res, reply(body)) })
    await writePort(dir, server.port, server.nonce)
    await until(() => run.lines.length === 2)
    expect(run.lines[1]).toMatchObject({ id: 2, result: { ok: true } })
  })

  it('gives a good error when berberine refuses with a body that is not JSON-RPC', async () => {
    const server = await fake((_req, _body, res) => { json(res, { jsonrpc: '2.0', id: null, error: 'bad' }, 400) })
    const run = start(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await until(() => run.lines.some(line => (line as { id: unknown }).id === 1))
    expect(run.lines.at(-1)).toMatchObject({ id: 1, error: { code: -32003, data: { detail: 'berberine answered 400' } } })
    run.stdin.end()
    await run.exit
  })

  it('never puts a line break of a message into a header', async () => {
    const server = await fake((_req, body, res) => { json(res, reply(body)) })
    const run = start(await home(server.port))
    const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' }
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping\r\nx-evil: 1', params: { _meta } })
    run.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'a\r\nx-evil: 1', _meta } })
    run.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'é "😀" \ud83d', _meta } })
    await until(() => run.lines.length === 3)
    const names = server.posts.map(post => String(post.headers['mcp-name']))
    expect(names).toContain(`=?base64?${Buffer.from('é "😀" \ufffd').toString('base64')}?=`)
    expect(run.lines.find(line => (line as { id: number }).id === 1)).toMatchObject({ error: { data: { reason: 'bad-answer' } } })
    expect(run.lines.find(line => (line as { id: number }).id === 2)).toMatchObject({ result: { ok: true } })
    expect(server.posts.every(post => post.headers['x-evil'] === undefined)).toBe(true)
    run.stdin.end()
    await run.exit
  })
})

describe.skipIf(native === undefined)('the native connector', () => {
  it('starts with --check, and uses only parts of macOS', () => {
    expect(execFileSync(native ?? '', ['--check'], { encoding: 'utf8' })).toBe('')
    const linked = execFileSync('otool', ['-L', native ?? ''], { encoding: 'utf8' }).trim().split('\n').slice(1)
    expect(linked.every(line => /^\s+\/(usr\/lib|System\/Library)\//u.test(line))).toBe(true)
  })

  it('refuses a line over 16 MiB and goes on', async () => {
    const server = await fake((_req, body, res) => { json(res, reply(body)) })
    const run = starter(inSwift)(await home(server.port), undefined, 5000)
    run.stdin.write(`"${'x'.repeat(16 * 1024 * 1024)}"\n`)
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await until(() => run.lines.length === 2)
    expect(run.lines).toMatchObject([{ id: null, error: { code: -32700 } }, { id: 1, result: { ok: true } }])
  })

  it('uses BERBERINE_HOME before DSH_HOME', async () => {
    const server = await fake((_req, body, res) => { json(res, reply(body)) })
    const launch: Launch = (argv, env, budgetMs) => inSwift(argv, { BERBERINE_HOME: env.DSH_HOME ?? '', DSH_HOME: '/nowhere' }, budgetMs)
    const run = starter(launch)(await home(server.port))
    run.send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    await until(() => run.lines.length === 1)
    expect(run.lines[0]).toMatchObject({ id: 1, result: { ok: true } })
  })
})
