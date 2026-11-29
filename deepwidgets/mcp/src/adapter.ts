/**
 * The stdio adapter `deepwidgets-mcp` (`connect.adapter`). A chat app starts it as a stdio MCP server. It reads
 * newline-delimited JSON-RPC messages from stdin, sends each one as one POST to `/mcp` of the deepWidgets MCP server,
 * and writes each JSON-RPC message of the answer to stdout, one line each. Logs go only to stderr.
 *
 * Before it sends any MCP message, it gets a token with the handshake of `mcp_readme.handshake` and checks the proof
 * with the nonce of the port file. After a restart of the host it does the handshake again (`connect.adapter`).
 * See README.md `mcp_readme.adapter` and `docs/explore/connect-adapter/task/connect-adapter.md`.
 *
 * It imports only Node built-ins, so `lib/adapter.js` runs on the app binary with `ELECTRON_RUN_AS_NODE=1`.
 * @module @deepwidgets/mcp/adapter
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { request, type ClientRequest, type IncomingHttpHeaders, type IncomingMessage } from 'node:http'
import { homedir as osHomedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { StringDecoder } from 'node:string_decoder'
import type { Readable, Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'

/** The largest stdin line and the largest SSE frame: 16 MiB. */
export const LINE_LIMIT = 16 * 1024 * 1024
/** The largest full (non-SSE) answer body the adapter reads. */
const BODY_LIMIT = 64 * 1024 * 1024
/** The largest token answer body. */
const TOKEN_BODY_LIMIT = 4096
/** The time limit of one token POST. */
const TOKEN_TIMEOUT_MS = 5_000
/** The hard time budget of one message while deepWidgets does not run or starts (`did not run` outcomes). */
export const SEND_BUDGET_MS = 10_000
/** The pause between two tries when the server gave no `Retry-After`, so a refused port is not a hot loop. */
const RETRY_FLOOR_MS = 100
/** How long the adapter waits to flush stdout after stdin ends. */
const FLUSH_MS = 2_000
/** The first protocol revision that is routed by the body claim and needs the standard headers. */
const MODERN_REVISION = '2026-07-28'
const PROTOCOL_VERSION_META = 'io.modelcontextprotocol/protocolVersion'
/** Electron main marks its own answers with this header (`apps/desktop/src/deepwidgets-mcp-port.ts`). */
const ANSWER_HEADER = 'x-deepwidgets-answer'
const APP_ID = /^[\x20-\x7e]{1,64}$/
const PROOF = /^[0-9a-f]{64}$/
const USAGE = 'usage: deepwidgets-mcp --app <id>\n  <id>: the chat app, 1 to 64 printable ASCII characters (for example claude-desktop)\n'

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
    case 'not-running': return 'deepWidgets is not running or is still starting. Start deepWidgets, then try again.'
    case 'proof-failed': return `The server on port ${String(port)} failed the deepWidgets proof check. No MCP message was sent to it.`
    case 'outcome-unknown': return 'The connection to deepWidgets dropped after the request was sent. The request may have run.'
    case 'bad-answer': return 'deepWidgets gave no usable answer to this request.'
  }
}

/** One JSON-RPC error line object of the adapter for request `id`. */
export function adapterError(id: JsonRpcId, reason: ErrorReason, options: { port?: number; detail?: string } = {}): Json {
  const data: Json = { reason }
  if (options.detail !== undefined) data.detail = options.detail
  return { jsonrpc: '2.0', id, error: { code: ERROR_CODES[reason], message: errorText(reason, options.port), data } }
}

/**
 * The value of `--app <id>` or `--app=<id>`, or undefined when it is missing, repeated with no value, or not 1 to 64
 * printable ASCII characters.
 */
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

/** The deepWidgets home: `DSH_HOME` (blank = unset; `~` and `~/` expanded; relative resolved), else `<home>/.deepwidgets`. */
export function adapterHome(env: Readonly<Record<string, string | undefined>>, home: string = osHomedir()): string {
  const configured = env.DSH_HOME
  if (configured === undefined || configured.trim() === '') return join(home, '.deepwidgets')
  if (configured === '~') return home
  if (configured.startsWith('~/')) return join(home, configured.slice(2))
  return resolve(configured)
}

/** The port file of the home (`widget_phase2.mcp_port`). */
export function portFilePath(home: string): string {
  return join(home, 'deepwidgets', 'mcp.json')
}

const BASE64_PREFIX = '=?base64?'
const BASE64_SUFFIX = '?='

/** The header value encoding of the SDK client (`encodeMcpParamValue` of `@modelcontextprotocol/client` 2.2.0). */
export function encodeMcpParamValue(value: string): string {
  let plain = value.length > 0 && !(value.startsWith(BASE64_PREFIX) && value.endsWith(BASE64_SUFFIX)) && value === value.trim()
  for (let i = 0; plain && i < value.length; i += 1) {
    const c = value.charCodeAt(i)
    if (!(c === 9 || (c >= 0x20 && c <= 0x7e))) plain = false
  }
  return plain ? value : `${BASE64_PREFIX}${Buffer.from(value, 'utf8').toString('base64')}${BASE64_SUFFIX}`
}

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const isId = (value: unknown): value is JsonRpcId => typeof value === 'string' || typeof value === 'number'

/** The body field that `Mcp-Name` mirrors for `method`, or undefined when the method has none. */
function nameSource(method: string): string | undefined {
  switch (method) {
    case 'tools/call':
    case 'prompts/get': return 'name'
    case 'resources/read': return 'uri'
    case 'tasks/get':
    case 'tasks/update':
    case 'tasks/cancel': return 'taskId'
    default: return undefined
  }
}

/**
 * The version headers of one POST, a copy of what the SDK client sends. For ONE request with a body claim
 * `params._meta["io.modelcontextprotocol/protocolVersion"]`: `MCP-Protocol-Version`, `Mcp-Method`, and `Mcp-Name` when
 * its source field is a string. Otherwise `MCP-Protocol-Version` = `legacyVersion` only when it is older than the
 * modern revision. Notifications, client responses, and batches get no `Mcp-Method` or `Mcp-Name`.
 * @param legacyVersion - the `protocolVersion` of the last relayed `initialize` result.
 */
export function versionHeaders(message: unknown, legacyVersion: string | undefined): Record<string, string> {
  if (isObject(message) && typeof message.method === 'string' && isId(message.id)) {
    const params = isObject(message.params) ? message.params : undefined
    const meta = params !== undefined && isObject(params._meta) ? params._meta : undefined
    const claim = meta?.[PROTOCOL_VERSION_META]
    if (typeof claim === 'string') {
      const headers: Record<string, string> = { 'MCP-Protocol-Version': claim, 'Mcp-Method': message.method }
      const field = nameSource(message.method)
      const value = field === undefined ? undefined : params?.[field]
      if (typeof value === 'string') headers['Mcp-Name'] = encodeMcpParamValue(value)
      return headers
    }
  }
  return legacyVersion !== undefined && legacyVersion < MODERN_REVISION ? { 'MCP-Protocol-Version': legacyVersion } : {}
}

/** The requests (messages with `method` and `id`) of one stdin message or batch, with their ids and methods. */
export function requestsOf(message: unknown): { id: JsonRpcId; method: string }[] {
  const items = Array.isArray(message) ? message : [message]
  const out: { id: JsonRpcId; method: string }[] = []
  for (const item of items) if (isObject(item) && typeof item.method === 'string' && isId(item.id)) out.push({ id: item.id, method: item.method })
  return out
}

/** A map key that keeps the string id "1" and the number id 1 apart. */
const idKey = (id: JsonRpcId): string => JSON.stringify(id)

/** The media type of a `content-type` value with no parameters, lower case. */
export function mediaType(value: string | undefined): string {
  return (value ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
}

export class SseFrameTooLarge extends Error {}

/**
 * An incremental parser of a `text/event-stream` body. It is safe for UTF-8 split across chunks and for LF, CRLF, and CR
 * line ends. It strips ONE space after `data:`, joins `data:` lines with `\n`, ignores comments, `id:`, and `retry:`,
 * and gives the data of each event with no `event:` field or `event: message`. Empty data is ignored.
 */
export class SseParser {
  private readonly decoder = new StringDecoder('utf8')
  private buffer = ''
  private data: string[] = []
  private dataSize = 0
  private event = ''

  /**
   * Parse one chunk.
   * @returns the data of each event that the chunk completes.
   * @throws SseFrameTooLarge when one frame grows over 16 MiB.
   */
  push(chunk: Buffer | string): string[] {
    this.buffer += typeof chunk === 'string' ? chunk : this.decoder.write(chunk)
    return this.drain(false)
  }

  /** The end of the body: an event with no blank line after it is discarded, as the SSE rules say. */
  end(): string[] {
    this.buffer += this.decoder.end()
    return this.drain(true)
  }

  private drain(final: boolean): string[] {
    const out: string[] = []
    let start = 0
    for (;;) {
      let i = start
      while (i < this.buffer.length && this.buffer[i] !== '\n' && this.buffer[i] !== '\r') i += 1
      if (i >= this.buffer.length) break
      // A CR at the very end may be the first half of a CRLF; wait for the next chunk unless this is the end.
      if (this.buffer[i] === '\r' && i === this.buffer.length - 1 && !final) break
      const line = this.buffer.slice(start, i)
      start = this.buffer[i] === '\r' && this.buffer[i + 1] === '\n' ? i + 2 : i + 1
      const data = this.line(line)
      if (data !== undefined) out.push(data)
    }
    this.buffer = this.buffer.slice(start)
    if (this.dataSize + this.buffer.length > LINE_LIMIT) throw new SseFrameTooLarge('an SSE frame is larger than 16 MiB')
    return out
  }

  private line(line: string): string | undefined {
    if (line === '') {
      const data = this.data.join('\n')
      const event = this.event
      this.data = []
      this.dataSize = 0
      this.event = ''
      return data !== '' && (event === '' || event === 'message') ? data : undefined
    }
    if (line.startsWith(':')) return undefined
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') {
      this.data.push(value)
      this.dataSize += value.length + 1
      if (this.dataSize > LINE_LIMIT) throw new SseFrameTooLarge('an SSE frame is larger than 16 MiB')
    } else if (field === 'event') {
      this.event = value
    }
    return undefined
  }
}

/** The proof check: `timingSafeEqual` of the lower case hex proof and HMAC-SHA256(key = nonce, challenge) in hex. */
export function proofMatches(nonce: string, challenge: string, proof: string): boolean {
  if (!PROOF.test(proof)) return false
  const expected = Buffer.from(createHmac('sha256', nonce).update(challenge).digest('hex'), 'utf8')
  const given = Buffer.from(proof, 'utf8')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/** The parsed port file, or undefined when it is missing or not valid. `text` tells a changed file apart. */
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

/** The outcome of a handshake that did not give a binding. `retry` = the server did not answer yet (did not run). */
type HandshakeFailure =
  | { kind: 'retry'; waitMs: number; detail: string }
  | { kind: 'proof-failed'; port: number }
  | { kind: 'bad-answer'; detail: string }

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

/** One raw HTTP answer as far as the adapter reads it before it decides. */
type SendOutcome =
  | { kind: 'not-connected'; detail: string }
  | { kind: 'after-connect'; detail: string }
  | { kind: 'aborted' }
  | { kind: 'response'; res: IncomingMessage; req: ClientRequest }

/** Seconds of `Retry-After` as ms; a missing or invalid value is 0. */
function retryAfterMs(headers: IncomingHttpHeaders): number {
  const value = headers['retry-after']
  return typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) * 1000 : 0
}

const sleep = (ms: number, signal: AbortSignal): Promise<void> => new Promise((done) => {
  if (signal.aborted) { done(); return }
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); done() }, ms)
  const stop = (): void => { clearTimeout(timer); done() }
  signal.addEventListener('abort', stop, { once: true })
})

/** Read a full body up to `limit` bytes. Rejects on a cut body or a body over the limit. */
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

/** Flatten one level: a batch answer gives each of its messages. */
const messagesOf = (value: unknown): unknown[] => Array.isArray(value) ? value : [value]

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
  const log = (text: string): void => { stderr.write(`deepwidgets-mcp[${app}]: ${text}\n`) }

  const stop = new AbortController()
  let stopped = false
  let finish!: (code: number) => void
  const finished = new Promise<number>((done) => { finish = done })

  // ---- stdout: one line writer with back pressure ----
  let paused = false
  const streams = new Set<IncomingMessage>()
  let reader: ReturnType<typeof createInterface> | undefined
  function write(message: unknown): void {
    if (stdout.writableEnded || stdout.destroyed) return
    const ok = stdout.write(`${JSON.stringify(message)}\n`)
    if (!ok && !paused) {
      paused = true
      reader?.pause()
      for (const res of streams) res.pause()
      stdout.once('drain', () => {
        paused = false
        if (!stopped) reader?.resume()
        for (const res of streams) res.resume()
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
  let recovery: Promise<Binding | HandshakeFailure> | undefined
  /** The `protocolVersion` of the last relayed `initialize` result. */
  let legacyVersion: string | undefined

  function dropBinding(failed: Binding): void {
    if (binding !== undefined && binding.generation === failed.generation) binding = undefined
  }

  function postToken(port: number, challenge: string, timeoutMs: number): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer } | { error: string; connected: boolean }> {
    return new Promise((done) => {
      let connected = false
      let settled = false
      const settle = (value: { status: number; headers: IncomingHttpHeaders; body: Buffer } | { error: string; connected: boolean }): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        done(value)
      }
      const req = request({ host: '127.0.0.1', port, path: '/mcp/token', method: 'POST', agent: false, signal: stop.signal, headers: { 'content-type': 'application/json' } })
      const timer = setTimeout(() => { req.destroy(new Error('the token request took longer than 5 s')) }, Math.max(1, timeoutMs))
      req.on('socket', (socket) => { socket.once('connect', () => { connected = true }) })
      req.on('error', (error) => { settle({ error: error.message, connected }) })
      req.on('response', (res) => {
        readBody(res, TOKEN_BODY_LIMIT).then(
          (body) => { settle({ status: res.statusCode ?? 0, headers: res.headers, body }) },
          (error: unknown) => { settle({ error: error instanceof Error ? error.message : String(error), connected: true }) },
        )
      })
      req.end(JSON.stringify({ agent: app, challenge }))
    })
  }

  /** One handshake; when the port file changed during a failed proof, read it again and try once more. */
  async function handshake(deadline: number): Promise<Binding | HandshakeFailure> {
    for (let attempt = 0; ; attempt += 1) {
      const info = await readPortFile(portFile)
      if (info === undefined) return { kind: 'retry', waitMs: 0, detail: `no valid port file at ${portFile}` }
      const challenge = randomBytes(16).toString('base64url')
      const answer = await postToken(info.port, challenge, Math.min(TOKEN_TIMEOUT_MS, deadline - Date.now()))
      if ('error' in answer) return { kind: 'retry', waitMs: 0, detail: `the token request to port ${String(info.port)} failed: ${answer.error}` }
      if (answer.status === 503 && answer.headers[ANSWER_HEADER] === 'electron-main') return { kind: 'retry', waitMs: retryAfterMs(answer.headers), detail: 'deepWidgets is starting (503)' }
      if (answer.status !== 200 || mediaType(answer.headers['content-type']) !== 'application/json') return { kind: 'bad-answer', detail: `the token step answered ${String(answer.status)}` }
      let parsed: unknown
      try {
        parsed = JSON.parse(answer.body.toString('utf8'))
      } catch {
        return { kind: 'bad-answer', detail: 'the token step answered a body that is not JSON' }
      }
      const token = isObject(parsed) ? parsed.token : undefined
      const proof = isObject(parsed) ? parsed.proof : undefined
      if (typeof token !== 'string' || token === '' || /\s/.test(token)) return { kind: 'bad-answer', detail: 'the token step answered no usable token' }
      if (typeof proof === 'string' && proofMatches(info.nonce, challenge, proof)) {
        generation += 1
        return { port: info.port, token, generation }
      }
      // The host may have restarted between the read of the file and the token POST.
      const again = await readPortFile(portFile)
      if (attempt === 0 && again !== undefined && again.text !== info.text && Date.now() < deadline) continue
      log(`the server on port ${String(info.port)} failed the proof check; no MCP message was sent to it`)
      return { kind: 'proof-failed', port: info.port }
    }
  }

  /** The current binding, or the result of the one recovery that runs; every waiter uses that result. */
  function bind(deadline: number): Promise<Binding | HandshakeFailure> {
    if (binding !== undefined) return Promise.resolve(binding)
    if (recovery === undefined) {
      recovery = handshake(deadline).then((result) => {
        if ('token' in result) binding = result
        return result
      }).finally(() => { recovery = undefined })
    }
    return recovery
  }

  // ---- one POST on /mcp ----
  function post(b: Binding, text: string, headers: Record<string, string>, signal: AbortSignal): Promise<SendOutcome> {
    return new Promise((done) => {
      let connected = false
      let settled = false
      const settle = (value: SendOutcome): void => { if (!settled) { settled = true; done(value) } }
      // A header value that Node refuses throws here, which rejects this promise for this message only.
      const req = request({
        host: '127.0.0.1', port: b.port, path: '/mcp', method: 'POST', agent: false, signal,
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${b.token}`, ...headers },
      })
      req.on('socket', (socket) => { socket.once('connect', () => { connected = true }) })
      req.on('error', (error: NodeJS.ErrnoException) => {
        if (signal.aborted) settle({ kind: 'aborted' })
        else settle(connected ? { kind: 'after-connect', detail: error.message } : { kind: 'not-connected', detail: error.message })
      })
      req.on('response', (res) => { settle({ kind: 'response', res, req }) })
      req.end(text)
    })
  }

  /** The pending requests of one exchange (one stdin line). */
  interface Exchange {
    pending: Map<string, { id: JsonRpcId; method: string }>
    cancelled: Set<string>
    abort: AbortController
  }
  const exchanges = new Set<Exchange>()
  /** Each pending request id and its exchange, for cancellation. */
  const pendingIds = new Map<string, Exchange>()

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

  /** Relay one answer message: a reply for a pending id settles it once; other messages are relayed as they are. */
  function relay(exchange: Exchange, message: unknown): void {
    if (isObject(message) && isId(message.id) && message.method === undefined && ('result' in message || 'error' in message)) {
      const key = idKey(message.id)
      if (exchange.cancelled.has(key)) return
      const item = exchange.pending.get(key)
      if (item !== undefined) {
        settle(exchange, key)
        if (item.method === 'initialize' && isObject(message.result) && typeof message.result.protocolVersion === 'string') legacyVersion = message.result.protocolVersion
      }
    }
    write(message)
  }

  function relayText(exchange: Exchange, text: string): void {
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      log('an answer message was not JSON; it was dropped')
      return
    }
    for (const message of messagesOf(parsed)) relay(exchange, message)
  }

  /** Read an SSE answer and write each message as it arrives. Resolves true for a full body, false for a cut one. */
  function streamSse(exchange: Exchange, res: IncomingMessage): Promise<boolean> {
    return new Promise((done) => {
      const parser = new SseParser()
      let ended = false
      streams.add(res)
      if (paused) res.pause()
      const close = (full: boolean): void => {
        streams.delete(res)
        done(full)
      }
      res.on('data', (chunk: Buffer) => {
        try {
          for (const data of parser.push(chunk)) relayText(exchange, data)
        } catch (error) {
          log(error instanceof Error ? error.message : String(error))
          res.destroy()
        }
      })
      res.on('end', () => {
        ended = true
        try {
          for (const data of parser.end()) relayText(exchange, data)
        } catch {
          // An unfinished frame at the end is discarded.
        }
        close(true)
      })
      res.on('error', () => { /* 'close' decides */ })
      res.on('close', () => { if (!ended) close(false) })
    })
  }

  /** Handle one full answer body (any status but 202 and SSE). */
  async function fullBody(exchange: Exchange, res: IncomingMessage, status: number): Promise<boolean> {
    let body: Buffer
    try {
      body = await readBody(res, BODY_LIMIT)
    } catch {
      return false
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(body.toString('utf8'))
    } catch {
      parsed = undefined
    }
    const isJson = mediaType(res.headers['content-type']) === 'application/json'
    for (const message of messagesOf(parsed)) {
      if (!isObject(message) || message.jsonrpc !== '2.0') continue
      if (status !== 200 && message.id === null && isObject(message.error) && exchange.pending.size > 0) {
        // An error with id null on a POST that carried request ids is the answer of each pending id.
        for (const [key, item] of [...exchange.pending]) {
          settle(exchange, key)
          write({ ...message, id: item.id })
        }
        continue
      }
      if (status === 200 && !isJson) continue
      relay(exchange, message)
    }
    if (exchange.pending.size > 0) {
      const detail = status === 200 ? 'the answer had no reply for this id' : `deepWidgets answered ${String(status)}`
      failAll(exchange, (id) => adapterError(id, 'bad-answer', { detail }))
    }
    return true
  }

  /** Send one stdin line and relay its answer, with the replay rule of `connect.adapter` (task §3). */
  async function exchangeLine(text: string, message: unknown): Promise<void> {
    const exchange: Exchange = { pending: new Map(), cancelled: new Set(), abort: new AbortController() }
    for (const item of requestsOf(message)) {
      const key = idKey(item.id)
      exchange.pending.set(key, item)
      pendingIds.set(key, exchange)
    }
    exchanges.add(exchange)
    const onStop = (): void => { exchange.abort.abort() }
    stop.signal.addEventListener('abort', onStop, { once: true })
    try {
      await sendWithReplay(exchange, text, message)
    } finally {
      stop.signal.removeEventListener('abort', onStop)
      for (const key of exchange.pending.keys()) if (pendingIds.get(key) === exchange) pendingIds.delete(key)
      exchanges.delete(exchange)
    }
  }

  async function sendWithReplay(exchange: Exchange, text: string, message: unknown): Promise<void> {
    const deadline = Date.now() + budgetMs
    let unauthorized = 0
    const notRunning = (detail: string): void => {
      log(`not sent: ${detail}`)
      failAll(exchange, (id) => adapterError(id, 'not-running'))
    }
    for (;;) {
      if (exchange.abort.signal.aborted || stopped) return
      if (Date.now() >= deadline) { notRunning('deepWidgets did not answer within 10 s'); return }
      const bound = await bind(deadline)
      if (exchange.abort.signal.aborted || stopped) return
      if (!('token' in bound)) {
        if (bound.kind === 'proof-failed') { failAll(exchange, (id) => adapterError(id, 'proof-failed', { port: bound.port })); return }
        if (bound.kind === 'bad-answer') { log(bound.detail); failAll(exchange, (id) => adapterError(id, 'bad-answer', { detail: bound.detail })); return }
        const left = deadline - Date.now()
        if (left <= 0) { notRunning(bound.detail); return }
        await sleep(Math.min(Math.max(bound.waitMs, RETRY_FLOOR_MS), left), exchange.abort.signal)
        continue
      }
      let headers: Record<string, string>
      let outcome: SendOutcome
      try {
        headers = versionHeaders(message, legacyVersion)
        outcome = await post(bound, text, headers, exchange.abort.signal)
      } catch (error) {
        // Node refused a header value: this message fails, the others go on.
        const detail = `the message can not be sent: ${error instanceof Error ? error.message : String(error)}`
        log(detail)
        failAll(exchange, (id) => ({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid Request', data: { detail } } }))
        return
      }
      if (outcome.kind === 'aborted') return
      if (outcome.kind === 'not-connected') {
        // The socket never connected, so the message did not run: hand shake again and resend.
        dropBinding(bound)
        const left = deadline - Date.now()
        if (left <= 0) { notRunning(outcome.detail); return }
        await sleep(Math.min(RETRY_FLOOR_MS, left), exchange.abort.signal)
        continue
      }
      if (outcome.kind === 'after-connect') {
        dropBinding(bound)
        log(`the connection dropped after the request was sent: ${outcome.detail}`)
        failAll(exchange, (id) => adapterError(id, 'outcome-unknown'))
        return
      }
      const { res } = outcome
      const status = res.statusCode ?? 0
      if (status === 503 && res.headers[ANSWER_HEADER] === 'electron-main') {
        res.resume()
        const left = deadline - Date.now()
        if (left <= 0) { notRunning('deepWidgets is starting (503)'); return }
        await sleep(Math.min(Math.max(retryAfterMs(res.headers), RETRY_FLOOR_MS), left), exchange.abort.signal)
        continue
      }
      if (status === 401) {
        res.resume()
        dropBinding(bound)
        unauthorized += 1
        if (unauthorized >= 2) { notRunning('deepWidgets refused the token twice (401)'); return }
        continue
      }
      if (status === 502) {
        res.resume()
        dropBinding(bound)
        log('deepWidgets answered 502; the request may have run')
        failAll(exchange, (id) => adapterError(id, 'outcome-unknown'))
        return
      }
      if (status === 202) { res.resume(); return }
      const full = status === 200 && mediaType(res.headers['content-type']) === 'text/event-stream'
        ? await streamSse(exchange, res)
        : await fullBody(exchange, res, status)
      if (exchange.abort.signal.aborted || stopped) return
      if (!full) {
        dropBinding(bound)
        log('the answer was cut; the request may have run')
        failAll(exchange, (id) => adapterError(id, 'outcome-unknown'))
        return
      }
      if (exchange.pending.size > 0) failAll(exchange, (id) => adapterError(id, 'bad-answer', { detail: 'the answer had no reply for this id' }))
      return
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
    void exchangeLine(line, message).catch((error: unknown) => { log(`a message failed: ${error instanceof Error ? error.message : String(error)}`) })
  }

  function shutdown(): void {
    if (stopped) return
    stopped = true
    stop.abort()
    reader?.close()
    const flushed = stdout.writableNeedDrain && !stdout.destroyed
      ? new Promise<void>((done) => {
        const timer = setTimeout(done, FLUSH_MS)
        stdout.once('drain', () => { clearTimeout(timer); done() })
        stdout.once('close', () => { clearTimeout(timer); done() })
      })
      : Promise.resolve()
    void flushed.then(() => { finish(0) })
  }

  reader = createInterface({ input: stdin, crlfDelay: Infinity, terminal: false })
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
