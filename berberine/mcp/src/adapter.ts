import { randomBytes } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { request, type IncomingHttpHeaders, type IncomingMessage } from 'node:http'
import { homedir as osHomedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { StreamableHTTPClientTransport, type JSONRPCMessage } from '@modelcontextprotocol/client'
import { isObject, parseTokenAnswer, portFilePath, proofMatches, readPortFile, type Json } from './adapter-host.ts'

export const LINE_LIMIT = 16 * 1024 * 1024
const TOKEN_BODY_LIMIT = 4096
const TOKEN_TIMEOUT_MS = 5_000
export const SEND_BUDGET_MS = 10_000
const RETRY_FLOOR_MS = 100
const FLUSH_MS = 2_000
const MODERN_REVISION = '2026-07-28'
const ANSWER_HEADER = 'x-berberine-answer'
const EXCHANGE_HEADER = 'x-berberine-adapter-exchange'
const APP_ID = /^[\x20-\x7e]{1,64}$/
const USAGE = 'usage: berberine-mcp --app <id>\n  <id>: the chat app, 1 to 64 printable ASCII characters (for example claude-desktop)\n'

export type JsonRpcId = string | number

export type ErrorReason = 'not-running' | 'proof-failed' | 'outcome-unknown' | 'bad-answer'

export const ERROR_CODES: Readonly<Record<ErrorReason, number>> = {
  'not-running': -32000,
  'proof-failed': -32001,
  'outcome-unknown': -32002,
  'bad-answer': -32003,
}

export function errorText(reason: ErrorReason, port?: number): string {
  switch (reason) {
    case 'not-running': return 'berberine is not running or is still starting. Start berberine, then try again.'
    case 'proof-failed': return `The server on port ${String(port)} failed the berberine proof check. No MCP message was sent to it.`
    case 'outcome-unknown': return 'The connection to berberine dropped after the request was sent. The request may have run.'
    case 'bad-answer': return 'berberine gave no usable answer to this request.'
  }
}

export function adapterError(id: JsonRpcId, reason: ErrorReason, options: { port?: number; detail?: string } = {}): Json {
  const data: Json = { reason }
  if (options.detail !== undefined) data.detail = options.detail
  return { jsonrpc: '2.0', id, error: { code: ERROR_CODES[reason], message: errorText(reason, options.port), data } }
}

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

export function adapterHome(env: Readonly<Record<string, string | undefined>>, home: string = osHomedir()): string {
  const set = (value: string | undefined): value is string => value !== undefined && value.trim() !== ''
  const configured = set(env.BERBERINE_HOME) ? env.BERBERINE_HOME : env.DSH_HOME
  if (!set(configured)) return join(home, '.berberine')
  if (configured === '~') return home
  if (configured.startsWith('~/')) return join(home, configured.slice(2))
  return resolve(configured)
}

const isId = (value: unknown): value is JsonRpcId => typeof value === 'string' || typeof value === 'number'
const idKey = (id: JsonRpcId): string => JSON.stringify(id)

export function requestsOf(message: unknown): { id: JsonRpcId; method: string }[] {
  const out: { id: JsonRpcId; method: string }[] = []
  for (const item of Array.isArray(message) ? message : [message]) if (isObject(item) && typeof item.method === 'string' && isId(item.id)) out.push({ id: item.id, method: item.method })
  return out
}

const isAborted = (signal: AbortSignal | undefined): boolean => signal?.aborted === true
const mediaType = (value: string | null | undefined): string => (value ?? '').split(';')[0]?.trim().toLowerCase() ?? ''

export class AdapterFailure extends Error {
  constructor(readonly reason: ErrorReason, message: string, readonly port?: number) {
    super(message)
  }
}

interface Binding { port: number; token: string; generation: number; nonce: string }

type HandshakeResult = Binding | { kind: 'retry'; waitMs: number; detail: string } | AdapterFailure

export interface AdapterIo {
  argv: readonly string[]
  env: Readonly<Record<string, string | undefined>>
  stdin: Readable
  stdout: Writable
  stderr: Writable
  budgetMs?: number
  homedir?: string
}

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
      settle({ error: error instanceof Error ? error : new Error(String(error)), connected: false, refused: true })
      return
    }
    req.on('socket', (socket) => { socket.once('connect', () => { connected = true }) })
    req.on('error', (error) => { settle({ error, connected }) })
    req.on('response', (res) => { settle({ res }) })
    req.end(body)
  })
}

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

  let paused = false
  const bodies = new Set<IncomingMessage>()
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

  let binding: Binding | undefined
  let generation = 0
  let host: string | undefined
  let recovery: Promise<HandshakeResult> | undefined
  const dropBinding = (failed: Binding): void => { if (binding?.generation === failed.generation) binding = undefined }

  async function handshake(deadline: number): Promise<HandshakeResult> {
    for (let attempt = 0; ; attempt += 1) {
      const info = await readPortFile(portFile)
      if (info === undefined) return { kind: 'retry', waitMs: 0, detail: `no valid port file at ${portFile}` }
      const challenge = randomBytes(16).toString('base64url')
      const timeout = AbortSignal.timeout(Math.max(1, Math.min(TOKEN_TIMEOUT_MS, deadline - Date.now())))
      const answer = await rawRequest(info.port, '/mcp/token', 'POST', { 'content-type': 'application/json' }, JSON.stringify({ agent: app, challenge }), AbortSignal.any([timeout, stopAll.signal]))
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
      const step = parseTokenAnswer(body.toString('utf8'))
      if ('problem' in step) return new AdapterFailure('bad-answer', step.problem)
      if (step.proof !== undefined && proofMatches(info.nonce, challenge, step.proof)) {
        generation += 1
        return { port: info.port, token: step.token, generation, nonce: info.nonce }
      }
      const again = await readPortFile(portFile)
      if (attempt === 0 && again !== undefined && again.text !== info.text && Date.now() < deadline) continue
      log(`the server on port ${String(info.port)} failed the proof check; no MCP message was sent to it`)
      return new AdapterFailure('proof-failed', `proof check failed on port ${String(info.port)}`, info.port)
    }
  }

  function bind(deadline: number): Promise<HandshakeResult> {
    if (binding !== undefined) return Promise.resolve(binding)
    recovery ??= handshake(Date.now() + TOKEN_TIMEOUT_MS).then((result) => {
      if ('token' in result) {
        if (host !== undefined && host !== result.nonce && !stopped) write({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' })
        host = result.nonce
        binding = result
      }
      return result
    }).finally(() => { recovery = undefined })
    let timer: NodeJS.Timeout | undefined
    const ownBudget = new Promise<HandshakeResult>((done) => {
      timer = setTimeout(() => { done({ kind: 'retry', waitMs: 0, detail: 'the handshake did not end within the budget of this message' }) }, Math.max(0, deadline - Date.now()))
    })
    return Promise.race([recovery, ownBudget]).finally(() => { clearTimeout(timer) })
  }

  interface Exchange {
    pending: Map<string, { id: JsonRpcId; method: string }>
    cancelled: Set<string>
    abort: AbortController
    cut: boolean
    sse: boolean
    text: string
    streamEnd: Promise<void>
    endStream: () => void
    bodyDone: Promise<void>
    endBody: () => void
  }
  const exchanges = new Map<string, Exchange>()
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

  async function adapterFetch(_url: string | URL, init?: RequestInit): Promise<Response> {
    const headers = new Headers(init?.headers)
    const exchange = exchanges.get(headers.get(EXCHANGE_HEADER) ?? '')
    headers.delete(EXCHANGE_HEADER)
    const method = init?.method ?? 'GET'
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
        res.on('error', () => {})
        res.on('close', () => {
          bodies.delete(res)
          if (ended) return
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
    reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1000, maxReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1 },
  })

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
  transport.onerror = (error: Error): void => { if (!stopped && !(error instanceof AdapterFailure)) log(`the transport reported a ${error.name}`) }
  await transport.start()

  function sendFailed(exchange: Exchange, error: unknown): void {
    if (exchange.abort.signal.aborted || stopped) return
    if (error instanceof AdapterFailure) {
      log(error.message)
      failAll(exchange, (id) => adapterError(id, error.reason, error.port === undefined ? {} : { port: error.port }))
      return
    }
    const data = isObject(error) && isObject((error as { data?: unknown }).data) ? (error as { data: Json }).data : undefined
    const status = typeof data?.status === 'number' ? data.status : undefined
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
