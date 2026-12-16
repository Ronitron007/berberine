#!/usr/bin/env node
/**
 * End-to-end spike check for OpenUI `widget_set_program` and `widget_describe.program`.
 * Boots a real CLI Host (web profile) on a free loopback port and verifies MCP program reads,
 * `mergeStatements` statement patching, full replacement, `/program` route, and change feed.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream, mkdirSync, rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(
  pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href,
)

const parseBody = (res) => res.structuredContent ?? JSON.parse(res.content?.[0]?.text ?? 'null')

async function pickPort() {
  const srv = createServer()
  await new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(0, '127.0.0.1', resolve) })
  const { port } = srv.address()
  await new Promise((resolve) => srv.close(resolve))
  return port
}

async function bootHost(home, port) {
  mkdirSync(home, { recursive: true })
  const log = createWriteStream(join(home, 'host.log'), { flags: 'a' })
  const proc = spawn(process.execPath, [BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home, BERBERINE_SEED: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  proc.stderr.pipe(log)
  const loginUrl = await new Promise((resolve, reject) => {
    let buf = ''
    const limit = setTimeout(() => reject(new Error('host startup timeout')), 90_000)
    proc.stdout.on('data', (chunk) => {
      log.write(chunk)
      buf += chunk
      const m = /http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.exec(buf)
      if (m !== null) { clearTimeout(limit); resolve(m[0]) }
    })
    proc.once('exit', (code) => { clearTimeout(limit); reject(new Error(`host exit ${String(code)}`)) })
  })
  const resp = await fetch(loginUrl, { redirect: 'manual' })
  const cookie = resp.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  return { proc, cookie }
}

async function connectMcp(base) {
  for (let i = 0; i < 60; i += 1) {
    const res = await fetch(`${base}/mcp/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agent: 'OpenUI Spike Agent', challenge: randomBytes(16).toString('base64url') }),
    })
    if (res.status !== 404) {
      const { token, agentId } = await res.json()
      const client = new Client({ name: 'openui-setprogram', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${String(token)}` } },
      }))
      return { client, agentId }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('mcp token endpoint never became ready')
}

async function verifyRoundTrip(client, agentId, base, cookie, record) {
  const { cursor } = parseBody(await client.callTool({ name: 'widget_list', arguments: {} }))
  const d0 = parseBody(await client.callTool({ name: 'widget_describe', arguments: { slug: 'sample' } }))
  record('describe returns program', typeof d0?.program === 'string' && d0.program.includes('root ='), `rev=${String(d0?.programRev)}`)

  const patch = 'banner = Alert("Live MCP patch", "Injected without reinstall", "info")\nroot = Card([banner, Stat("Count", s.count), Button("Add", Action([@Run(add), @Run(s)]))])'
  const t0 = performance.now()
  const p = parseBody(await client.callTool({ name: 'widget_set_program', arguments: { slug: 'sample', patch: true, text: patch } }))
  const ms = Number((performance.now() - t0).toFixed(2))
  record('patch merges statements & bumps rev', p?.programRev === d0.programRev + 1 && p?.text?.includes('banner = Alert(') && p?.text?.includes('s = Query('), `${ms}ms`)

  const httpProg = await (await fetch(`${base}/api/widgets/sample/program`, { headers: { cookie } })).json()
  record('HTTP /program serves merged text', httpProg.rev === d0.programRev + 1 && httpProg.text === p.text)

  const feed = parseBody(await client.callTool({ name: 'widget_changes', arguments: { since: cursor } }))
  const hit = feed?.changes?.find((c) => c.slug === 'sample' && c.kind === 'program' && c.rev === d0.programRev + 1)
  record('changes feed logs program event', hit?.by === agentId)

  const d1 = parseBody(await client.callTool({ name: 'widget_describe', arguments: { slug: 'sample' } }))
  record('describe reflects patched text', d1?.program === p.text && d1?.programRev === d0.programRev + 1)

  const restored = parseBody(await client.callTool({ name: 'widget_set_program', arguments: { slug: 'sample', patch: false, text: d0.program } }))
  record('full replace restores original', restored?.programRev === d0.programRev + 2 && restored?.text === d0.program)

  const blank = await client.callTool({ name: 'widget_set_program', arguments: { slug: 'sample', text: '   ' } })
  record('blank program refused', blank.isError === true && parseBody(blank)?.error?.code === 'bad-request')

  const mainRefused = await client.callTool({ name: 'widget_set_program', arguments: { slug: 'main', text: d0.program } })
  record('main slug refused', mainRefused.isError === true && parseBody(mainRefused)?.error?.code === 'unknown-widget')
}

const work = await mkdtemp(join(tmpdir(), 'openui-setprogram-'))
const results = []
const record = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}
const port = await pickPort()
const base = `http://127.0.0.1:${String(port)}`
const { proc, cookie } = await bootHost(join(work, 'home'), port)
try {
  const { client, agentId } = await connectMcp(base)
  try {
    await verifyRoundTrip(client, agentId, base, cookie, record)
  } finally {
    await client.close().catch(() => undefined) // ignore-error: teardown at end of check
  }
} finally {
  proc.kill('SIGTERM')
  await new Promise((resolve) => proc.once('exit', resolve))
  rmSync(work, { recursive: true, force: true })
}
if (results.some((r) => !r.ok)) process.exit(1)
console.log(`widgets-openui-setprogram: pass (${String(results.length)}/${String(results.length)})`)
