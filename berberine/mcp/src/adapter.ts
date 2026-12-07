/**
 * The stdio adapter `berberine-mcp` (`connect.adapter`). A chat app starts it as a stdio MCP server. It reads
 * newline-delimited JSON-RPC messages from stdin, sends each one as one POST to `/mcp` of the berberine MCP server,
 * and writes each JSON-RPC message of the answer to stdout, one line each. Logs go only to stderr.
 *
 * The HTTP side is the Streamable HTTP transport of `@modelcontextprotocol/client` 2.2.0: it sends the version headers
 * (`MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`) and parses JSON and SSE answers. The adapter gives it one `fetch`
 * that does the berberine part: the token handshake with the proof check before any `/mcp` POST
 * (`mcp_readme.handshake`), the current port of the port file, and the replay rule after a host restart.
 * @module @berberine/mcp/adapter
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { request, type IncomingHttpHeaders, type IncomingMessage } from 'node:http'
import { homedir as osHomedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { StreamableHTTPClientTransport, type JSONRPCMessage } from '@modelcontextprotocol/client'

/** The largest stdin line: 16 MiB. */
export const LINE_LIMIT = 16 * 1024 * 1024
const TOKEN_BODY_LIMIT = 4096
const TOKEN_TIMEOUT_MS = 5_000
/** The hard time budget of one message while berberine does not run or still starts. */
export const SEND_BUDGET_MS = 10_000
/** The pause between two tries when the server gave no `Retry-After`, so a refused port is not a hot loop. */
const RETRY_FLOOR_MS = 100
const FLUSH_MS = 2_000
/** The first revision that is routed by the body claim; an older `initialize` result sets the connection header. */
const MODERN_REVISION = '2026-07-28'
/** Electron main marks its own answers with this header (`apps/desktop/src/berberine-mcp-port.ts`). */
const ANSWER_HEADER = 'x-berberine-answer'
/** Names the exchange of one send for the adapter `fetch`; it is removed before the request leaves. */
const EXCHANGE_HEADER = 'x-berberine-adapter-exchange'
const APP_ID = /^[\x20-\x7e]{1,64}$/
const PROOF = /^[0-9a-f]{64}$/
const USAGE = 'usage: berberine-mcp --app <id>\n  <id>: the chat app, 1 to 64 printable ASCII characters (for example claude-desktop)\n'

export type JsonRpcId = string | number
type Json = Record<string, unknown>

/** The stable keys of `error.data.reason`, since the SDK uses the same code range. */
export type ErrorReason = 'not-running' | 'proof-failed' | 'outcome-unknown' | 'bad-answer'

export const ERROR_CODES: Readonly<Record<ErrorReason, number>> = {
  'not-running': -32000,
  'proof-failed': -32001,
  'outcome-unknown': -32002,
  'bad-answer': -32003,
}

/** The text of each adapter error. */
export function errorText(reason: ErrorReason, port?: number): string {
  switch (reason) {
    case 'not-running': return 'berberine is not running or is still starting. Start berberine, then try again.'
    case 'proof-failed': return `The server on port ${String(port)} failed the berberine proof check. No MCP message was sent to it.`
    case 'outcome-unknown': return 'The connection to berberine dropped after the request was sent. The request may have run.'
    case 'bad-answer': return 'berberine gave no usable answer to this request.'
  }
}

/** One JSON-RPC error of the adapter for request `id`. */
export function adapterError(id: JsonRpcId, reason: ErrorReason, options: { port?: number; detail?: string } = {}): Json {
  const data: Json = { reason }
  if (options.detail !== undefined) data.detail = options.detail
  return { jsonrpc: '2.0', id, error: { code: ERROR_CODES[reason], message: errorText(reason, options.port), data } }
}

/** The value of `--app <id>` or `--app=<id>`, or undefined when it is missing or not 1 to 64 printable ASCII characters. */
export function parseApp(argv: readonly string[]): string | undefined {
  let app: string | undefined
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--app') {
      const value = argv[i + 1]
      if (value === undefined) return undefined
      app = value
      i += 1
    } else if (arg.startsWith('--app=')) {
      app = arg.slice('--app='.length)
    } else {
      return undefined
    }
  }
  return app !== undefined && APP_ID.test(app) ? app : undefined
}

/**
 * The berberine home (`rename.boundary`): `BERBERINE_HOME`, else `DSH_HOME` (blank = unset; `~` and `~/` expanded;
 * relative resolved), else `<home>/.berberine`. The script of the fixed path sets `DSH_HOME` to the home of the app.
 */
export function adapterHome(env: Readonly<Record<string, string | undefined>>, home: string = osHomedir()): string {
  const set = (value: string | undefined): value is string => value !== undefined && value.trim() !== ''
  const configured = set(env.BERBERINE_HOME) ? env.BERBERINE_HOME : env.DSH_HOME
  if (!set(configured)) return join(home, '.berberine')
  if (configured === '~') return home
  if (configured.startsWith('~/')) return join(home, configured.slice(2))
  return resolve(configured)
}

/** The port file of the home (`widget_phase2.mcp_port`). */
export function portFilePath(home: string): string {
  return join(home, 'berberine', 'mcp.json')
}

/** The proof check: `timingSafeEqual` of the lower case hex proof and HMAC-SHA256(key = nonce, challenge) in hex. */
export function proofMatches(nonce: string, challenge: string, proof: string): boolean {
  if (!PROOF.test(proof)) return false
  const expected = Buffer.from(createHmac('sha256', nonce).update(challenge).digest('hex'), 'utf8')
  const given = Buffer.from(proof, 'utf8')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const isId = (value: unknown): value is JsonRpcId => typeof value === 'string' || typeof value === 'number'
/** A map key that keeps the string id "1" and the number id 1 apart. */
const idKey = (id: JsonRpcId): string => JSON.stringify(id)

/** The requests (messages with `method` and `id`) of one stdin message or batch. */
export function requestsOf(message: unknown): { id: JsonRpcId; method: string }[] {
  const out: { id: JsonRpcId; method: string }[] = []
  for (const item of Array.isArray(message) ? message : [message]) if (isObject(item) && typeof item.method === 'string' && isId(item.id)) out.push({ id: item.id, method: item.method })
  return out
}

const isAborted = (signal: AbortSignal | undefined): boolean => signal?.aborted === true
const mediaType = (value: string | null | undefined): string => (value ?? '').split(';')[0]?.trim().toLowerCase() ?? ''

/** A failure of the adapter `fetch` that decides the error line of each pending id. */
export class AdapterFailure extends Error {
  constructor(readonly reason: ErrorReason, message: string, readonly port?: number) {
    super(message)
  }
}

interface PortInfo { port: number; nonce: string; text: string }

async function readPortFile(file: string): Promise<PortInfo | undefined> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return undefined
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isObject(parsed)) return undefined
  const { port, nonce } = parsed
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) return undefined
  if (typeof nonce !== 'string' || nonce === '') return undefined
  return { port, nonce, text }
}

/** The binding of all lines: one token on one port, with a generation so a stale failure does not drop a new one. */
interface Binding { port: number; token: string; generation: number }

type HandshakeResult = Binding | { kind: 'retry'; waitMs: number; detail: string } | AdapterFailure

/** The arguments of {@link runAdapter}. `budgetMs` and `homedir` are for tests. */
export interface AdapterIo {
  argv: readonly string[]
  env: Readonly<Record<string, string | undefined>>
  stdin: Readable
  stdout: Writable
  stderr: Writable
  budgetMs?: number
  homedir?: string
}

/** Seconds of `Retry-After` as ms; a missing or invalid value is 0. */
function retryAfterMs(headers: IncomingHttpHeaders): number {
  const value = headers['retry-after']
  return typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) * 1000 : 0
}

const sleep = (ms: number, signal: AbortSignal | undefined): Promise<void> => new Promise((done) => {
  if (signal?.aborted === true) { done(); return }
  const stop = (): void => { clearTimeout(timer); done() }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); done() }, ms)
  signal?.addEventListener('abort', stop, { once: true })
})

function readBody(res: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = []
    let size = 0
    let ended = false
    res.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) { res.destroy(new Error(`the body is larger than ${String(limit)} bytes`)); return }
      chunks.push(chunk)
    })
    res.on('end', () => { ended = true; done(Buffer.concat(chunks)) })
    res.on('error', fail)
    res.on('close', () => { if (!ended) fail(new Error('the answer was cut')) })
  })
}

/** One raw HTTP exchange on a new connection (`agent: false`); `connected` tells whether the socket emitted `connect`. */
function rawRequest(port: number, path: string, method: string, headers: Record<string, string>, body: string | undefined, signal: AbortSignal | undefined):
Promise<{ res: IncomingMessage } | { error: Error; connected: boolean; refused?: true }> {
  return new Promise((done) => {
    let connected = false
    let settled = false
    const settle = (value: { res: IncomingMessage } | { error: Error; connected: boolean; refused?: true }): void => { if (!settled) { settled = true; done(value) } }
    let req
    try {
      req = request({ host: '127.0.0.1', port, path, method, agent: false, headers, ...(signal === undefined ? {} : { signal }) })
    } catch (error) {
      // Node refused a header value: this message fails, the others go on.
      settle({ error: error instanceof Error ? error : new Error(String(error)), connected: false, refused: true })
      return
    }
    req.on('socket', (socket) => { socket.once('connect', () => { connected = true }) })
    req.on('error', (error) => { settle({ error, connected }) })
    req.on('response', (res) => { settle({ res }) })
    req.end(body)
  })
}

/**
 * Run the adapter until stdin ends.
 * @returns the exit code: 0 after stdin ends or stdout closes, 2 for a bad or missing `--app`.
 */
export async function runAdapter(io: AdapterIo): Promise<number> {
  const { stdin, stdout, stderr } = io
  const app = parseApp(io.argv)
  if (app === undefined) {
    stderr.write(USAGE)
    return 2
  }
  const budgetMs = io.budgetMs ?? SEND_BUDGET_MS
  const portFile = portFilePath(adapterHome(io.env, io.homedir ?? osHomedir()))
  const log = (text: string): void => { stderr.write(`berberine-mcp[${app}]: ${text}\n`) }

  let stopped = false
  let finish!: (code: number) => void
  const finished = new Promise<number>((done) => { finish = done })

  // ---- stdout: one line writer with back pressure ----
  let paused = false
  const bodies = new Set<IncomingMessage>()
  /** The stdin reader; it starts after the transport, so early callers see none. */
  const lines: { reader?: ReturnType<typeof createInterface> } = {}
  function write(message: unknown): void {
    if (stdout.writableEnded || stdout.destroyed) return
    if (!stdout.write(`${JSON.stringify(message)}\n`) && !paused) {
      paused = true
      lines.reader?.pause()
      for (const res of bodies) res.pause()
      stdout.once('drain', () => {
        paused = false
        if (!stopped) lines.reader?.resume()
        for (const res of bodies) res.resume()
      })
    }
  }
  stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') log(`stdout failed: ${error.message}`)
    shutdown()
  })

  // ---- the binding and the handshake ----
  let binding: Binding | undefined
  let generation = 0
  let recovery: Promise<HandshakeResult> | undefined
  const dropBinding = (failed: Binding): void => { if (binding?.generation === failed.generation) binding = undefined }

  async function handshake(deadline: number): Promise<HandshakeResult> {
    for (let attempt = 0; ; attempt += 1) {
      const info = await readPortFile(portFile)
      if (info === undefined) return { kind: 'retry', waitMs: 0, detail: `no valid port file at ${portFile}` }
      const challenge = randomBytes(16).toString('base64url')
      const timeout = AbortSignal.timeout(Math.max(1, Math.min(TOKEN_TIMEOUT_MS, deadline - Date.now())))
      const answer = await rawRequest(info.port, '/mcp/token', 'POST', { 'content-type': 'application/json' }, JSON.stringify({ agent: app, challenge }), AbortSignal.any([timeout, stopAll.signal]))
      // No retry after connect: the host may have saved a token, and a retry loop would fill its table of 64.
      if ('error' in answer && answer.connected) return new AdapterFailure('bad-answer', `the token request to port ${String(info.port)} dropped after the send`)
      if ('error' in answer) return { kind: 'retry', waitMs: 0, detail: `the token request to port ${String(info.port)} failed: ${answer.error.message}` }
      const { res } = answer
      if (res.statusCode === 503 && res.headers[ANSWER_HEADER] === 'electron-main') {
        res.resume()
        return { kind: 'retry', waitMs: retryAfterMs(res.headers), detail: 'berberine is starting (503)' }
      }
      let body: Buffer
      try {
        body = await readBody(res, TOKEN_BODY_LIMIT)
      } catch (error) {
        return new AdapterFailure('bad-answer', `the token answer was cut or too large: ${error instanceof Error ? error.message : String(error)}`)
      }
      if (res.statusCode !== 200) return new AdapterFailure('bad-answer', `the token step answered ${String(res.statusCode)}`)
      let parsed: unknown
      try {
        parsed = JSON.parse(body.toString('utf8'))
      } catch {
        return new AdapterFailure('bad-answer', 'the token step answered a body that is not JSON')
      }
      const token = isObject(parsed) ? parsed.token : undefined
      const proof = isObject(parsed) ? parsed.proof : undefined
      if (typeof token !== 'string' || token === '' || /\s/.test(token)) return new AdapterFailure('bad-answer', 'the token step answered no usable token')
      if (typeof proof === 'string' && proofMatches(info.nonce, challenge, proof)) {
        generation += 1
        return { port: info.port, token, generation }
      }
      // The host may have restarted between the read of the file and the token POST: one more try on the new file.
      const again = await readPortFile(portFile)
      if (attempt === 0 && again !== undefined && again.text !== info.text && Date.now() < deadline) continue
      log(`the server on port ${String(info.port)} failed the proof check; no MCP message was sent to it`)
      return new AdapterFailure('proof-failed', `proof check failed on port ${String(info.port)}`, info.port)
    }
  }

  /**
   * The current binding, or the result of the one recovery that runs; every waiter uses that result. The handshake
   * has its own time limit, so a caller with little time left does not cut it short for the other waiters. A caller
   * whose own budget ends first gets a retry result and stops in its own loop.
   */
  function bind(deadline: number): Promise<HandshakeResult> {
    if (binding !== undefined) return Promise.resolve(binding)
    recovery ??= handshake(Date.now() + TOKEN_TIMEOUT_MS).then((result) => {
      if ('token' in result) binding = result
      return result
    }).finally(() => { recovery = undefined })
    let timer: NodeJS.Timeout | undefined
    const ownBudget = new Promise<HandshakeResult>((done) => {
      timer = setTimeout(() => { done({ kind: 'retry', waitMs: 0, detail: 'the handshake did not end within the budget of this message' }) }, Math.max(0, deadline - Date.now()))
    })
    return Promise.race([recovery, ownBudget]).finally(() => { clearTimeout(timer) })
  }

  // ---- exchanges: one stdin line each ----
  interface Exchange {
    pending: Map<string, { id: JsonRpcId; method: string }>
    cancelled: Set<string>
    abort: AbortController
    /** The body of the answer was cut (a socket error after the status line). */
    cut: boolean
    sse: boolean
    /** The stdin line as it came, POSTed without a new serialization. */
    text: string
    streamEnd: Promise<void>
    endStream: () => void
    /** The SSE body ended or was cut; a backstop when the SDK does not call `onRequestStreamEnd` (a resumable stream). */
    bodyDone: Promise<void>
    endBody: () => void
  }
  const exchanges = new Map<string, Exchange>()
  /** Each pending request id and its exchange, for replies and cancellation. */
  const pendingIds = new Map<string, Exchange>()
  let nextExchange = 0
  const stopAll = new AbortController()

  function settle(exchange: Exchange, key: string): void {
    exchange.pending.delete(key)
    if (pendingIds.get(key) === exchange) pendingIds.delete(key)
  }
  function failAll(exchange: Exchange, make: (id: JsonRpcId) => Json): void {
    for (const [key, item] of [...exchange.pending]) {
      settle(exchange, key)
      if (!stopped) write(make(item.id))
    }
  }

  /**
   * The `fetch` of the transport. It sends on the port of the binding with its token, and applies the replay rule:
   * a send that did not run (no `connect`, or Electron main's 503) is sent again until the budget ends; a 401 gets one
   * new handshake and one resend; a send that may have run (error after `connect`, 502) is never sent again.
   */
  async function adapterFetch(_url: string | URL, init?: RequestInit): Promise<Response> {
    const headers = new Headers(init?.headers)
    const exchange = exchanges.get(headers.get(EXCHANGE_HEADER) ?? '')
    headers.delete(EXCHANGE_HEADER)
    const method = init?.method ?? 'GET'
    // The handler is stateless: no standalone GET stream (405 makes the SDK stop), and no session id either way.
    if (method !== 'POST') return new Response(null, { status: 405 })
    headers.delete('mcp-session-id')
    const body = exchange?.text ?? (typeof init?.body === 'string' ? init.body : undefined)
    const signal = init?.signal ?? undefined
    const deadline = Date.now() + budgetMs
    let unauthorized = 0
    for (;;) {
      if (signal?.aborted === true) throw new DOMException('aborted', 'AbortError')
      if (Date.now() >= deadline) throw new AdapterFailure('not-running', 'berberine did not answer within the budget')
      const bound = await bind(deadline)
      if (bound instanceof AdapterFailure) throw bound
      if (!('token' in bound)) {
        const left = deadline - Date.now()
        if (left <= 0) throw new AdapterFailure('not-running', bound.detail)
        await sleep(Math.min(Math.max(bound.waitMs, RETRY_FLOOR_MS), left), signal)
        continue
      }
      const plain: Record<string, string> = {}
      headers.forEach((value, name) => { plain[name] = value })
      plain.authorization = `Bearer ${bound.token}`
      const answer = await rawRequest(bound.port, '/mcp', method, plain, body, signal)
      if ('error' in answer && answer.refused === true) throw new AdapterFailure('bad-answer', 'Node refused a header value of this message')
      if ('error' in answer) {
        if (isAborted(signal)) throw new DOMException('aborted', 'AbortError')
        if (answer.connected) {
          dropBinding(bound)
          throw new AdapterFailure('outcome-unknown', `the connection dropped after the request was sent: ${answer.error.message}`)
        }
        dropBinding(bound)
        const left = deadline - Date.now()
        if (left <= 0) throw new AdapterFailure('not-running', answer.error.message)
        await sleep(Math.min(RETRY_FLOOR_MS, left), signal)
        continue
      }
      const { res } = answer
      const status = res.statusCode ?? 0
      if (status === 503 && res.headers[ANSWER_HEADER] === 'electron-main') {
        res.resume()
        // The host behind Electron main restarts: the next try does a new handshake and proof check.
        dropBinding(bound)
        const left = deadline - Date.now()
        if (left <= 0) throw new AdapterFailure('not-running', 'berberine is starting (503)')
        await sleep(Math.min(Math.max(retryAfterMs(res.headers), RETRY_FLOOR_MS), left), signal)
        continue
      }
      if (status === 401) {
        res.resume()
        dropBinding(bound)
        unauthorized += 1
        if (unauthorized >= 2) throw new AdapterFailure('not-running', 'berberine refused the token twice (401)')
        continue
      }
      if (status === 502) {
        res.resume()
        dropBinding(bound)
        throw new AdapterFailure('outcome-unknown', 'berberine answered 502; the request may have run')
      }
      if (exchange !== undefined) exchange.sse = mediaType(res.headers['content-type']) === 'text/event-stream'
      return toResponse(res, exchange, bound)
    }
  }

  /** A web `Response` over the Node answer that pauses with stdout and marks a cut body on its exchange. */
  function toResponse(res: IncomingMessage, exchange: Exchange | undefined, bound: Binding): Response {
    const responseHeaders = new Headers()
    for (const [name, value] of Object.entries(res.headers)) {
      if (name === 'mcp-session-id') continue
      if (Array.isArray(value)) for (const item of value) responseHeaders.append(name, item)
      else if (value !== undefined) responseHeaders.set(name, value)
    }
    const status = res.statusCode ?? 500
    if (status === 202 || status === 204) {
      res.resume()
      return new Response(null, { status, headers: responseHeaders })
    }
    let ended = false
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        bodies.add(res)
        if (paused) res.pause()
        res.on('data', (chunk: Buffer) => { controller.enqueue(new Uint8Array(chunk)) })
        res.on('end', () => { ended = true; bodies.delete(res); controller.close(); exchange?.endBody() })
        res.on('error', () => { /* 'close' decides */ })
        res.on('close', () => {
          bodies.delete(res)
          if (ended) return
          // A cancel or the stop at stdin end aborts the request on purpose. That is not a cut answer, and the
          // token stays good: a new handshake would mint one more token in the host's table of 64 (MAX_AGENTS).
          const ownAbort = exchange?.abort.signal.aborted === true || stopAll.signal.aborted
          if (!ownAbort) {
            if (exchange !== undefined) exchange.cut = true
            dropBinding(bound)
          }
          controller.error(new Error(ownAbort ? 'the request was cancelled' : 'the answer was cut'))
          exchange?.endBody()
        })
      },
      cancel() { res.destroy() },
    })
    return new Response(stream, { status, statusText: res.statusMessage ?? '', headers: responseHeaders })
  }

  const transport = new StreamableHTTPClientTransport(new URL('http://127.0.0.1/mcp'), {
    fetch: adapterFetch,
    // A cut answer may have run; the adapter never sends it again, also not as an SSE resumption.
    reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1000, maxReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1 },
  })

  /** Each answer message: a reply for a pending id settles it once; other messages are relayed as they are. */
  transport.onmessage = (message: JSONRPCMessage): void => {
    const raw = message as unknown as Json
    if (isId(raw.id) && raw.method === undefined && ('result' in raw || 'error' in raw)) {
      const key = idKey(raw.id)
      const exchange = pendingIds.get(key)
      if (exchange === undefined && [...exchanges.values()].some((item) => item.cancelled.has(key))) return
      if (exchange !== undefined) {
        const item = exchange.pending.get(key)
        settle(exchange, key)
        const version = isObject(raw.result) ? raw.result.protocolVersion : undefined
        if (item?.method === 'initialize' && typeof version === 'string') transport.setProtocolVersion(version < MODERN_REVISION ? version : '')
      }
    }
    write(message)
  }
  // SDK error text can hold request headers (the bearer token): log only its kind.
  transport.onerror = (error: Error): void => { if (!stopped && !(error instanceof AdapterFailure)) log(`the transport reported a ${error.name}`) }
  await transport.start()

  /** Map a failed send to the error line of each pending id. */
  function sendFailed(exchange: Exchange, error: unknown): void {
    if (exchange.abort.signal.aborted || stopped) return
    if (error instanceof AdapterFailure) {
      log(error.message)
      failAll(exchange, (id) => adapterError(id, error.reason, error.port === undefined ? {} : { port: error.port }))
      return
    }
    const data = isObject(error) && isObject((error as { data?: unknown }).data) ? (error as { data: Json }).data : undefined
    const status = typeof data?.status === 'number' ? data.status : undefined
    // A full body of another status: relay its JSON-RPC messages; an error with id null answers each pending id.
    if (typeof data?.text === 'string') {
      let parsed: unknown
      try { parsed = JSON.parse(data.text) } catch { parsed = undefined }
      for (const message of Array.isArray(parsed) ? parsed : [parsed]) {
        if (!isObject(message) || message.jsonrpc !== '2.0') continue
        if (message.id === null && isObject(message.error)) {
          for (const [key, item] of [...exchange.pending]) { settle(exchange, key); write({ ...message, id: item.id }) }
        } else {
          transport.onmessage?.(message as unknown as JSONRPCMessage)
        }
      }
    }
    if (exchange.cut) { failAll(exchange, (id) => adapterError(id, 'outcome-unknown')); return }
    const detail = status === undefined ? `the transport failed (${error instanceof Error ? error.name : 'error'})` : `berberine answered ${String(status)}`
    log(`no usable answer: ${detail}`)
    failAll(exchange, (id) => adapterError(id, 'bad-answer', { detail }))
  }

  async function exchangeLine(text: string, message: JSONRPCMessage | JSONRPCMessage[]): Promise<void> {
    nextExchange += 1
    const name = String(nextExchange)
    let endStream!: () => void
    const streamEnd = new Promise<void>((done) => { endStream = done })
    let endBody!: () => void
    const bodyDone = new Promise<void>((done) => { endBody = done })
    const exchange: Exchange = { pending: new Map(), cancelled: new Set(), abort: new AbortController(), cut: false, sse: false, text, streamEnd, endStream, bodyDone, endBody }
    for (const item of requestsOf(message)) {
      const key = idKey(item.id)
      exchange.pending.set(key, item)
      pendingIds.set(key, exchange)
    }
    exchanges.set(name, exchange)
    try {
      await transport.send(message, {
        requestSignal: AbortSignal.any([exchange.abort.signal, stopAll.signal]),
        onRequestStreamEnd: () => { exchange.endStream() },
        headers: { [EXCHANGE_HEADER]: name },
      })
      // The SDK may schedule a resumption instead of ending the stream; the adapter never resumes, so give it 1 s.
      if (exchange.sse) await Promise.race([exchange.streamEnd, exchange.bodyDone.then(() => sleep(1000, undefined))])
      if (exchange.abort.signal.aborted || stopped) return
      if (exchange.cut) failAll(exchange, (id) => adapterError(id, 'outcome-unknown'))
      else failAll(exchange, (id) => adapterError(id, 'bad-answer', { detail: 'the answer had no reply for this id' }))
    } catch (error) {
      sendFailed(exchange, error)
    } finally {
      for (const key of exchange.pending.keys()) if (pendingIds.get(key) === exchange) pendingIds.delete(key)
      exchanges.delete(name)
    }
  }

  /** A `notifications/cancelled` for a pending id settles it with no line, and aborts its POST when nothing else waits. */
  function cancel(message: unknown): void {
    if (!isObject(message) || message.method !== 'notifications/cancelled' || !isObject(message.params)) return
    const requestId = message.params.requestId
    if (!isId(requestId)) return
    const key = idKey(requestId)
    const exchange = pendingIds.get(key)
    if (exchange === undefined) return
    settle(exchange, key)
    exchange.cancelled.add(key)
    if (exchange.pending.size === 0) exchange.abort.abort()
  }

  function onLine(raw: string): void {
    if (stopped) return
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (line.trim() === '') return
    if (Buffer.byteLength(line, 'utf8') > LINE_LIMIT) {
      write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error', data: { detail: 'the line is larger than 16 MiB' } } })
      return
    }
    let message: unknown
    try {
      message = JSON.parse(line)
    } catch {
      write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
      return
    }
    if (message === null || typeof message !== 'object' || (Array.isArray(message) && message.length === 0)) {
      write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } })
      return
    }
    cancel(message)
    // Replies come back on one shared stream of messages, so an id may be pending on one POST only (JSON-RPC: unique ids).
    // The error for a duplicate has id null: with its own id, the client would settle its first request with it. In a
    // batch, nothing is sent, and each other request of the batch gets its own error, so no id waits forever.
    const requests = requestsOf(message)
    const duplicates = requests.filter(item => pendingIds.has(idKey(item.id)))
    if (duplicates.length > 0) {
      const detail = 'a request with this id is still pending; nothing of this line was sent'
      write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request', data: { detail, ids: duplicates.map(item => item.id) } } })
      for (const item of requests) {
        if (!pendingIds.has(idKey(item.id))) write({ jsonrpc: '2.0', id: item.id, error: { code: -32600, message: 'Invalid Request', data: { detail } } })
      }
      return
    }
    void exchangeLine(line, message as JSONRPCMessage | JSONRPCMessage[]).catch((error: unknown) => { log(`a message failed (${error instanceof Error ? error.name : 'error'})`) })
  }

  function shutdown(): void {
    if (stopped) return
    stopped = true
    stopAll.abort()
    void transport.close().catch(() => undefined)
    lines.reader?.close()
    // An empty write calls back after each earlier write went to the OS; a pipe on macOS writes later, not at once.
    const flushed = stdout.destroyed || stdout.writableEnded
      ? Promise.resolve()
      : new Promise<void>((done) => {
        const timer = setTimeout(done, FLUSH_MS)
        stdout.once('close', () => { clearTimeout(timer); done() })
        stdout.write('', () => { clearTimeout(timer); done() })
      })
    void flushed.then(() => { finish(0) })
  }

  const reader = createInterface({ input: stdin, crlfDelay: Infinity, terminal: false })
  lines.reader = reader
  reader.on('line', onLine)
  reader.on('close', shutdown)
  stdin.on('error', (error) => { log(`stdin failed: ${error.message}`); shutdown() })
  return finished
}

/** True when this file is the process entry (`node lib/adapter.js` or the fixed path script). */
function isEntry(): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isEntry()) {
  void runAdapter({ argv: process.argv.slice(2), env: process.env, stdin: process.stdin, stdout: process.stdout, stderr: process.stderr }).then((code) => {
    process.exit(code)
  })
}
