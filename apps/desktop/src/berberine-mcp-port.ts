import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { Agent, createServer, request as httpRequest } from 'node:http'
import type { IncomingHttpHeaders, IncomingMessage, OutgoingHttpHeaders, Server, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { pipeline, type Duplex } from 'node:stream'
import { parseEnv } from 'node:util'
import { mcpPortFileOwnerAlive, mcpPortFilePath, removeDeadMcpPortFile } from './berberine-port-file.ts'

export const DEFAULT_MCP_PORT = 47615

export const MCP_FORWARDED_ENV = 'BERBERINE_MCP_FORWARDED'

export const MCP_FORWARD_HEADER = 'x-berberine-forward'

export const MCP_ANSWER_HEADER = 'x-berberine-answer'

export const RETRY_AFTER_SECONDS = 1

export function resolveMcpPort(env: NodeJS.ProcessEnv): number {
  const raw = env.BERBERINE_MCP_PORT
  if (raw === undefined || raw.trim() === '') return DEFAULT_MCP_PORT
  const port = Number(raw)
  if (!/^\d+$/u.test(raw.trim()) || !Number.isSafeInteger(port) || port > 65535) {
    throw new Error(`berberine: BERBERINE_MCP_PORT=${JSON.stringify(raw)} is not a port; set an integer from 0 to 65535, or remove it to use ${String(DEFAULT_MCP_PORT)}`)
  }
  return port
}

export function resolveLayeredMcpPort(env: NodeJS.ProcessEnv, envFiles: readonly string[]): number {
  if (env.BERBERINE_MCP_PORT !== undefined) return resolveMcpPort(env)
  for (const file of envFiles) {
    let text: string
    try { text = readFileSync(file, 'utf8') } catch { continue }
    const value = parseEnv(text).BERBERINE_MCP_PORT
    if (value !== undefined) return resolveMcpPort({ BERBERINE_MCP_PORT: value })
  }
  return DEFAULT_MCP_PORT
}

const LOOPBACK_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/iu
const LOOPBACK_V4 = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/u

export function isLoopbackHost(host: string | undefined): boolean {
  if (host === undefined || !LOOPBACK_HOST.test(host)) return false
  const port = /:(\d+)$/u.exec(host)?.[1]
  return port === undefined || Number(port) <= 65535
}

export function isLoopbackAddress(address: string | undefined): boolean {
  if (address === undefined) return false
  if (address === '::1') return true
  const v4 = address.toLowerCase().startsWith('::ffff:') ? address.slice(7) : address
  return LOOPBACK_V4.test(v4) && v4.split('.').every(part => Number(part) <= 255)
}

export function fenceRefusal(
  request: { socket: { remoteAddress?: string | undefined }; headers: IncomingHttpHeaders },
): string | undefined {
  if (!isLoopbackAddress(request.socket.remoteAddress)) return 'only loopback clients may use this port'
  if (request.headers.origin !== undefined || request.headers['sec-fetch-site'] !== undefined) return 'browser requests are refused'
  if (!isLoopbackHost(request.headers.host)) return 'the Host must be 127.0.0.1, localhost, or [::1]'
  return undefined
}

export interface HostMcp {
  readonly port: number
  readonly nonce: string
  readonly secret: string
}

export function isHostMcp(value: unknown): value is HostMcp {
  if (typeof value !== 'object' || value === null) return false
  const { port, nonce, secret } = value as Record<string, unknown>
  return typeof port === 'number' && Number.isSafeInteger(port) && port > 0 && port <= 65535
    && typeof nonce === 'string' && nonce.length >= 16 && typeof secret === 'string' && secret.length >= 32
}

export interface McpHostLink {
  update(mcp: HostMcp | null): void
}

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'])

function endToEnd(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  const named = new Set((headers.connection ?? '').split(',').map(name => name.trim().toLowerCase()).filter(name => name !== ''))
  const out: OutgoingHttpHeaders = {}
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined || HOP_BY_HOP.has(name) || named.has(name)) continue
    out[name] = value
  }
  return out
}

function answer(res: ServerResponse, status: number, body: Record<string, unknown>, headers: OutgoingHttpHeaders = {}): void {
  if (res.headersSent) { res.destroy(); return }
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', [MCP_ANSWER_HEADER]: 'electron-main', ...headers })
  res.end(JSON.stringify(body))
}

function unavailable(res: ServerResponse): void {
  answer(res, 503, { error: 'the berberine host is not ready; retry after the Retry-After seconds' }, { 'retry-after': String(RETRY_AFTER_SECONDS) })
}

const UPGRADE_REFUSAL = [
  'HTTP/1.1 400 Bad Request',
  'content-type: application/json',
  `${MCP_ANSWER_HEADER}: electron-main`,
  'connection: close',
  '',
  JSON.stringify({ error: 'this port does not take a WebSocket upgrade' }),
].join('\r\n')

interface PortFile {
  port: number
  nonce: string
  pid: number
  started: number
}

export interface McpPortOwnerOptions {
  readonly port: number
  readonly portFile: string
  readonly log?: (line: string) => void
}

export class McpPortOwner {
  private readonly server: Server
  private readonly agent = new Agent({ keepAlive: false })
  private readonly log: (line: string) => void
  private current: { link: McpHostLink; mcp: HostMcp } | undefined
  private listening: number | undefined
  private written: string | undefined
  private closed = false
  private readonly started = Math.round(performance.timeOrigin)
  private readonly options: McpPortOwnerOptions

  constructor(options: McpPortOwnerOptions) {
    this.options = options
    this.log = options.log ?? ((line) => { console.log(line) })
    this.server = createServer((req, res) => { this.handle(req, res) })
    this.server.on('upgrade', (_req: IncomingMessage, socket: Duplex) => {
      socket.on('error', () => {})
      socket.end(UPGRADE_REFUSAL)
    })
  }

  get port(): number | undefined { return this.listening }

  listen(): Promise<number> {
    return new Promise((resolve, reject) => {
      const failed = (error: Error): void => { reject(error) }
      this.server.once('error', failed)
      this.server.listen(this.options.port, '127.0.0.1', () => {
        this.server.off('error', failed)
        this.server.on('error', (error) => { this.event('error', { message: error.message }) })
        const address = this.server.address()
        this.listening = typeof address === 'object' && address !== null ? address.port : this.options.port
        this.event('listen', { port: this.listening })
        resolve(this.listening)
      })
    })
  }

  link(): McpHostLink {
    const link: McpHostLink = {
      update: (mcp) => {
        if (this.closed) return
        if (mcp === null) {
          if (this.current?.link !== link) return
          this.current = undefined
          this.event('host-gone')
          return
        }
        this.writePortFile(mcp.nonce)
        this.current = { link, mcp }
        this.event('host-ready', { hostPort: mcp.port })
      },
    }
    return link
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.current = undefined
    this.removePortFile()
    this.server.close()
    this.server.closeAllConnections()
    this.agent.destroy()
  }

  private event(name: string, detail: Record<string, unknown> = {}): void {
    this.log(`berberine-mcp-port ${JSON.stringify({ at: Date.now(), event: name, ...detail })}`)
  }

  private handle(req: IncomingMessage, res: ServerResponse): void {
    const refusal = fenceRefusal(req)
    if (refusal !== undefined) {
      req.resume()
      answer(res, 403, { error: refusal })
      return
    }
    const target = this.current?.mcp
    if (target === undefined) {
      req.resume()
      unavailable(res)
      return
    }
    const headers = endToEnd(req.headers)
    headers[MCP_FORWARD_HEADER] = target.secret
    const upstream = httpRequest({ host: '127.0.0.1', port: target.port, method: req.method, path: req.url, headers, agent: this.agent })
    let connected = false
    upstream.on('socket', (socket) => {
      if (!socket.connecting) connected = true
      else socket.once('connect', () => { connected = true })
    })
    upstream.on('response', (response) => {
      res.writeHead(response.statusCode ?? 502, endToEnd(response.headers))
      res.flushHeaders()
      pipeline(response, res, () => {})
    })
    upstream.on('error', (error: NodeJS.ErrnoException) => {
      if (res.headersSent) { res.destroy(); return }
      if (!connected) { unavailable(res); return }
      if (req.method === 'GET' || req.method === 'HEAD') { unavailable(res); return }
      answer(res, 502, { error: `the berberine host did not answer; the request may have run: ${error.message}` })
    })
    res.on('close', () => { if (!res.writableFinished) upstream.destroy() })
    pipeline(req, upstream, () => {})
  }

  private readPortFile(): Partial<PortFile> | undefined {
    try {
      return JSON.parse(readFileSync(this.options.portFile, 'utf8')) as Partial<PortFile>
    } catch {
      return undefined
    }
  }

  private writePortFile(nonce: string): void {
    const port = this.listening
    if (port === undefined) return
    const file = this.options.portFile
    const current = this.readPortFile()
    const pid = current?.pid
    if (typeof pid === 'number' && pid !== process.pid && mcpPortFileOwnerAlive(pid, current?.started)) {
      this.event('port-file-kept', { owner: pid })
      return
    }
    const content: PortFile = { port, nonce, pid: process.pid, started: this.started }
    try {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
      const temp = join(dirname(file), `.mcp.json.${randomBytes(4).toString('hex')}.tmp`)
      writeFileSync(temp, `${JSON.stringify(content)}\n`, { mode: 0o600 })
      chmodSync(temp, 0o600)
      renameSync(temp, file)
      this.written = nonce
    } catch (error) {
      this.event('port-file-failed', { message: error instanceof Error ? error.message : String(error) })
    }
  }

  private removePortFile(): void {
    if (this.written === undefined || !existsSync(this.options.portFile)) return
    const current = this.readPortFile()
    if (current?.pid !== process.pid || current.nonce !== this.written) return
    try {
      unlinkSync(this.options.portFile)
      this.event('port-file-removed')
    } catch (error) {
      this.event('port-file-failed', { message: error instanceof Error ? error.message : String(error) })
    }
  }
}

export async function startMcpPortOwner(environment: NodeJS.ProcessEnv, projectDir: string): Promise<McpPortOwner> {
  removeDeadMcpPortFile(undefined, environment)
  const portFile = mcpPortFilePath(environment)
  const home = dirname(dirname(portFile))
  const envFiles = [join(projectDir, '.env'), ...(home === projectDir ? [] : [join(home, '.env')])]
  const owner = new McpPortOwner({ port: resolveLayeredMcpPort(environment, envFiles), portFile })
  await owner.listen()
  return owner
}
