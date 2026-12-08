#!/usr/bin/env node
/**
 * Check of the fixed MCP port, the port file, and the token handshake (unit widget.mcp_port).
 * - setting: BERBERINE_MCP_PORT of Electron main and of a Host gives the default, a set port, or a loud error.
 * - port_file: a CLI host (web profile) on port P writes $DSH_HOME/berberine/mcp.json with
 *   { port: P, nonce, pid }, mode 0600. An agent reads the file, sends a random challenge to
 *   POST /mcp/token, and checks proof = HMAC-SHA256(nonce, challenge). The answer has no nonce.
 * - owner: a second CLI host on the same home does not overwrite the file of a live host, and its
 *   stop does not remove it.
 * - second_instance: the desktop app (tools/smoke-desktop.mjs with BERBERINE_MCP_PORT=P) starts
 *   while the first host holds P. Electron main fails with `listen EADDRINUSE` for P, and it keeps
 *   a port file whose owner is alive.
 * - restart (`safe_host.port`): the desktop app on a free fixed port Q runs the smoke mode
 *   DSH_SMOKE_HOST_RESTART=mcp-port. Electron main owns Q and mcp.json, MCP goes through it, it refuses
 *   Origin with 403, and a host restart keeps the port and the pid, gives 503 with Retry-After in the gap,
 *   then 200, a new nonce, and a bridge that reconnects. No host may bind Q: the mutant (the host binds
 *   the setting) fails the first host with `listen EADDRINUSE` for Q.
 * - proxy: the port owner of Electron main (`McpPortOwner`) with a fake host. A request that never reaches a
 *   host (no host, or the connect is refused) gets 503 with Retry-After: 1. When the host connection resets after
 *   the request was sent, a POST gets 502 with no Retry-After, and a GET gets 503 with Retry-After: 1. A WebSocket upgrade gets 400 and does not reach the host.
 *   Held cases (`turn_delivery.acceptance`): a fake host holds a POST for 45 s and answers, and the answer arrives;
 *   it holds another POST for 45 s and resets, and the POST gets 502 with no Retry-After, not before 45 s.
 * - clean_stop: SIGTERM of the host removes its port file.
 * - pid_reuse: a file whose pid is alive but whose start time differs is not owned; a new host replaces it.
 * - epoch: a token of an earlier host start gets 401 after a restart.
 * - replay: an attacker that never reads the file records a token answer; the host is SIGKILLed;
 *   the file stays; a fake server on P replays or echoes. The agent refuses each fake token. The
 *   mutant agent (no proof check) accepts it, so the check can fail.
 * - crash_cleanup: the desktop app fails on P while its home holds a port file of a dead host (its pid
 *   reused by a live process with another start time); Electron main removes the file at its start.
 * Prints `widgets-mcp-port: pass` and exits 0 only when every check passes.
 * WIDGETS_MCP_PORT_SKIP_DESKTOP=1 skips second_instance, restart, and crash_cleanup, so the run starts no desktop app
 * (for mutant runs; the held proxy cases still take about 45 s; the run then does not pass).
 * Needs `corepack pnpm run build:artifacts` and the desktop build first. It starts the desktop
 * app, so run it under the machine smoke lock.
 */
import { spawn } from 'node:child_process'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createServer as createHttpServer, request as httpRequest } from 'node:http'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = join(ROOT, 'apps/cli/lib/bin.js')
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)

// A smoke run sets TMPDIR to work/<label>, and tsx puts its IPC socket at $TMPDIR/tsx-<uid>/<pid>.pipe.
// macOS limits a socket path to 103 bytes, so a long default temp folder falls back to /tmp.
// WIDGETS_MCP_PORT_TMP sets the root as it is.
const SOCKET_TAIL = '/widgets-mcp-port-XXXXXX/second-instance/tsx-4294967295/4194304.pipe'
const tempRoot = process.env.WIDGETS_MCP_PORT_TMP ?? (tmpdir().length + SOCKET_TAIL.length <= 103 ? tmpdir() : '/tmp')
const work = await mkdtemp(join(tempRoot, 'widgets-mcp-port-'))
const home = join(work, 'home')
const logPath = join(work, 'host.log')
const portFile = join(home, 'berberine', 'mcp.json')
const skipDesktop = process.env.WIDGETS_MCP_PORT_SKIP_DESKTOP === '1'
const results = []
const children = new Set()

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const challenge = () => randomBytes(16).toString('base64url')
const proofOf = (nonce, text) => createHmac('sha256', nonce).update(text).digest('hex')
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return undefined } }

/** Start a CLI host (web profile) on `port` with DSH_HOME `home`. Resolves when the host prints its URL. */
async function startHost(port) {
  mkdirSync(home, { recursive: true })
  const out = createWriteStream(logPath, { flags: 'a' })
  const child = spawn(process.execPath, [BIN, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.add(child)
  child.once('exit', () => { children.delete(child) })
  child.stderr.pipe(out)
  await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('the host did not print its URL in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      out.write(chunk)
      text += chunk
      if (/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.test(text)) { clearTimeout(timer); resolve() }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the host exited with ${String(code)}`)) })
  })
  return child
}

function stopped(child) {
  return new Promise((resolve) => { if (child.exitCode !== null || child.signalCode !== null) resolve(); else child.once('exit', () => resolve()) })
}

/** Wait until `test()` is true, or `ms` pass. Gives the last value of `test()`. */
async function waitFor(test, ms) {
  const end = Date.now() + ms
  let value = test()
  while (!value && Date.now() < end) {
    await sleep(250)
    value = test()
  }
  return value
}

/**
 * POST /mcp/token on `port` with `body`; gives the status and the JSON answer. Each request uses a
 * new connection: the servers on the port change during the check, and a pooled keep-alive socket
 * of a closed server fails the next request.
 */
function postToken(port, body) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(`http://127.0.0.1:${String(port)}/mcp/token`, {
      method: 'POST', agent: false, timeout: 10_000,
      headers: { 'content-type': 'application/json', connection: 'close' },
    }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { text += chunk })
      res.on('end', () => {
        let parsed = null
        try { parsed = JSON.parse(text) } catch { /* not JSON */ }
        resolve({ status: res.statusCode, body: parsed })
      })
    })
    req.once('timeout', () => req.destroy(new Error('POST /mcp/token timed out')))
    req.once('error', reject)
    req.end(JSON.stringify(body))
  })
}

/**
 * The agent side of `standing.hard.port_squat`, as berberine/mcp/README.md tells it: read the port
 * file, send a random challenge, and check proof = HMAC-SHA256(nonce, challenge) before the token is used.
 * @param checkProof - false is the mutant: the agent trusts any server on the port.
 * @returns { token, port, answer } of the accepted answer.
 * @throws when the proof is wrong (with checkProof), or the request fails.
 */
async function agentToken(file, checkProof) {
  const { port, nonce } = JSON.parse(readFileSync(file, 'utf8'))
  if (!Number.isInteger(port) || typeof nonce !== 'string' || nonce === '') throw new Error(`the port file ${file} is not { port, nonce, pid }`)
  const sent = challenge()
  const { status, body } = await postToken(port, { agent: 'Port Check Agent', challenge: sent })
  if (status !== 200 || typeof body?.token !== 'string') throw new Error(`POST /mcp/token gave ${String(status)}`)
  if (checkProof) {
    const expected = Buffer.from(proofOf(nonce, sent))
    const got = Buffer.from(typeof body.proof === 'string' ? body.proof : '')
    if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
      throw new Error(`proof mismatch: the server on port ${String(port)} is not the host that wrote ${file}; the token was not used`)
    }
  }
  return { token: body.token, port, answer: body }
}

/** Run tools/smoke-desktop.mjs with `env`. `seed(home)` runs once the smoke home folder exists. */
async function runSmoke(env, smokeTmp, seed) {
  mkdirSync(smokeTmp, { recursive: true })
  const child = spawn(process.execPath, [join(ROOT, 'tools/smoke-desktop.mjs')], {
    cwd: ROOT,
    env: { ...process.env, ...env, TMPDIR: smokeTmp },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.add(child)
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  const exited = new Promise((resolve) => { child.once('exit', (exit) => { children.delete(child); resolve(exit) }) })
  const folderOf = () => readdirSync(smokeTmp).find((name) => name.startsWith('berberine-smoke-desktop-'))
  // The smoke makes its home before it starts the app; the Host starts many seconds later.
  const folder = await waitFor(() => { const name = folderOf(); return name !== undefined && existsSync(join(smokeTmp, name, 'home')) ? join(smokeTmp, name) : undefined }, 30_000)
  if (folder !== undefined) seed?.(join(folder, 'home'))
  const code = await exited
  const desktopLog = folder !== undefined && existsSync(join(folder, 'desktop.log')) ? readFileSync(join(folder, 'desktop.log'), 'utf8') : ''
  return { code, output: output.trim(), folder, desktopLog }
}

/** The desktop app with BERBERINE_MCP_PORT=port while that port is taken. Gives the EADDRINUSE line and the smoke home. */
async function desktopOnTakenPort(port, label, seed) {
  // The default smoke bound (240 s): a first launch of a fresh worktree prepares its runtime first.
  const smoke = await runSmoke({ BERBERINE_MCP_PORT: String(port) }, join(work, label), seed)
  const inUse = smoke.desktopLog.split('\n').find((line) => /\blisten EADDRINUSE\b/u.test(line) && line.includes(`:${String(port)}`))
  const started = /desktop development: DSH_HOME=|Electron|dsh desktop/u.test(smoke.desktopLog)
  console.log(`  desktop ${label}: exit ${String(smoke.code)}, ${smoke.output.split('\n').at(-1) ?? ''}, app started ${String(started)}, log ${smoke.folder === undefined ? 'missing' : join(smoke.folder, 'desktop.log')}`)
  return { smoke, inUse, started }
}

/** The port setting of Electron main and of a Host with no Electron main: default, `0`, a number, and bad values that must stop the app. */
async function settingChecks() {
  const host = await import(pathToFileURL(join(ROOT, 'apps/desktop-host/src/mcp-port.ts')).href)
  const main = await import(pathToFileURL(join(ROOT, 'apps/desktop/src/berberine-mcp-port.ts')).href)
  const good = [[undefined, 47615], ['', 47615], ['0', 0], ['48000', 48000], [' 47615 ', 47615]]
  const bad = ['abc', '-1', '1.5', '65536', '0x10', '1e3']
  for (const [label, { resolveMcpPort, DEFAULT_MCP_PORT }] of [['Electron main', main], ['a Host with no Electron main', host]]) {
    const throws = (value) => { try { resolveMcpPort({ BERBERINE_MCP_PORT: value }); return false } catch { return true } }
    check(`BERBERINE_MCP_PORT of ${label}: unset gives the default 47615, numbers give that port, bad values throw`,
      DEFAULT_MCP_PORT === 47615 && good.every(([value, port]) => resolveMcpPort(value === undefined ? {} : { BERBERINE_MCP_PORT: value }) === port) && bad.every(throws),
      JSON.stringify(bad.map((value) => [value, throws(value)])))
  }
  // The .env layers of the Host: the environment, then the profile folder, then $DSH_HOME.
  const envDir = join(work, 'env-layers')
  mkdirSync(join(envDir, 'profile'), { recursive: true })
  writeFileSync(join(envDir, 'profile', '.env'), 'BERBERINE_MCP_PORT=48001\n')
  writeFileSync(join(envDir, '.env'), 'BERBERINE_MCP_PORT=48002\n')
  const files = [join(envDir, 'profile', '.env'), join(envDir, '.env')]
  const layered = [
    main.resolveLayeredMcpPort({ BERBERINE_MCP_PORT: '48000' }, files),
    main.resolveLayeredMcpPort({}, files),
    main.resolveLayeredMcpPort({}, files.slice(1)),
    main.resolveLayeredMcpPort({}, [join(envDir, 'missing.env')]),
  ]
  check('Electron main reads BERBERINE_MCP_PORT from the environment, then the profile .env, then $DSH_HOME/.env', layered.join() === '48000,48001,48002,47615', layered.join())
}

/** One raw request to `port`. Gives status, headers, and the body text, or the error text. `timeout` is the idle time limit of the socket. */
function rawAsk(port, { method = 'POST', path = '/mcp', headers = {}, body = '{}', timeout = 10_000 } = {}) {
  return new Promise((resolve) => {
    const req = httpRequest({ host: '127.0.0.1', port, method, path, agent: false, timeout, headers: { 'content-type': 'application/json', connection: 'close', ...headers } }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { text += chunk })
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
    })
    req.once('timeout', () => req.destroy(new Error('timed out')))
    req.once('error', (error) => resolve({ error: error.message }))
    req.end(body)
  })
}

/** The port owner of Electron main with a fake host: 503 only before a host connection, 502 after it, and no upgrade. */
async function proxyChecks() {
  const { McpPortOwner } = await import(pathToFileURL(join(ROOT, 'apps/desktop/src/berberine-mcp-port.ts')).href)
  const owner = new McpPortOwner({ port: 0, portFile: join(work, 'proxy', 'mcp.json'), log: () => {} })
  const port = await owner.listen()
  const seen = []
  // The fake host reads the whole request, then resets the connection with no answer: a crash after the request ran.
  const fake = createServer((socket) => {
    let text = ''
    socket.on('data', (chunk) => {
      text += chunk
      if (text.includes('\r\n\r\n')) { seen.push(text.split('\r\n')[0]); socket.resetAndDestroy() }
    })
    socket.on('error', () => {})
  })
  await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve))
  const fakePort = fake.address().port
  const refusedPort = await freePort()
  const mcp = (hostPort) => ({ port: hostPort, nonce: randomBytes(16).toString('base64url'), secret: randomBytes(32).toString('base64url') })
  try {
    const link = owner.link()
    const none = await rawAsk(port)
    link.update(mcp(refusedPort))
    const refused = await rawAsk(port)
    link.update(mcp(fakePort))
    const reset = await rawAsk(port)
    const resetGet = await rawAsk(port, { method: 'GET', body: '' })
    const before = seen.length
    const upgrade = await rawAsk(port, { method: 'GET', body: undefined, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': randomBytes(16).toString('base64') } })
    const retry = (answer) => answer.headers?.['retry-after']
    check('proxy: with no host, a request gets 503 with Retry-After: 1', none.status === 503 && retry(none) === '1', JSON.stringify(none.status ?? none.error))
    check('proxy: when the host connect is refused, the request never reached a host and gets 503 with Retry-After: 1', refused.status === 503 && retry(refused) === '1', JSON.stringify(refused.status ?? refused.error))
    check('proxy: when the host connection resets after a POST was sent, the POST gets 502 with no Retry-After',
      reset.status === 502 && retry(reset) === undefined && seen[0]?.startsWith('POST ') === true, `${JSON.stringify(reset.status ?? reset.error)} retry-after ${String(retry(reset))}, host saw ${JSON.stringify(seen[0])}`)
    check('proxy: when the host connection resets after a GET was sent, the GET gets 503 with Retry-After: 1',
      resetGet.status === 503 && retry(resetGet) === '1' && seen[1]?.startsWith('GET ') === true, `${JSON.stringify(resetGet.status ?? resetGet.error)} retry-after ${String(retry(resetGet))}, host saw ${JSON.stringify(seen[1])}`)
    check('proxy: a WebSocket upgrade gets 400 from Electron main and does not reach the host',
      upgrade.status === 400 && upgrade.headers?.['x-berberine-answer'] === 'electron-main' && seen.length === before, `${JSON.stringify(upgrade.status ?? upgrade.error)}, host saw ${String(seen.length - before)}`)
    await heldProxyChecks(port, link, mcp)
  } finally {
    owner.close()
    await new Promise((resolve) => fake.close(resolve))
  }
}

/** turn_delivery.tool: the largest `timeoutMs` of `widget_await`. Each held case holds a POST this long. */
const HELD_MS = 45_000

/**
 * turn_delivery.acceptance, the rows of the forwarder: a fake host holds a POST for 45 s, then answers or resets the
 * connection. The two cases run at the same time on one held host; the header `x-held` names the end of each one.
 */
async function heldProxyChecks(port, link, mcp) {
  const heldSeen = []
  const answerText = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { status: 'timeout', cursor: 'held:1' } })
  const heldSockets = new Set()
  const held = createServer((socket) => {
    heldSockets.add(socket)
    socket.once('close', () => { heldSockets.delete(socket) })
    let text = ''
    let started = false
    socket.on('data', (chunk) => {
      text += chunk
      if (started || !text.includes('\r\n\r\n')) return
      started = true
      const head = text.split('\r\n\r\n')[0]
      const end = /^x-held: *(\S+)/imu.exec(head)?.[1]
      heldSeen.push({ line: head.split('\r\n')[0], end })
      setTimeout(() => {
        if (end === 'answer') {
          socket.end(`HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: ${String(Buffer.byteLength(answerText))}\r\nconnection: close\r\n\r\n${answerText}`)
        } else {
          socket.resetAndDestroy()
        }
      }, HELD_MS)
    })
    socket.on('error', () => {})
  })
  await new Promise((resolve) => held.listen(0, '127.0.0.1', resolve))
  try {
    link.update(mcp(held.address().port))
    const timed = async (end) => {
      const started = Date.now()
      const answer = await rawAsk(port, { headers: { 'x-held': end }, timeout: HELD_MS + 30_000 })
      return { ...answer, ms: Date.now() - started }
    }
    const [answered, reset] = await Promise.all([timed('answer'), timed('reset')])
    const sawPost = (end) => heldSeen.some((item) => item.end === end && item.line.startsWith('POST '))
    check('proxy: a fake host holds a POST for 45 s and then answers, and the answer arrives',
      answered.status === 200 && answered.text === answerText && answered.ms >= HELD_MS - 50 && sawPost('answer'),
      `${JSON.stringify(answered.status ?? answered.error)} after ${String(answered.ms)} ms, body ${JSON.stringify(answered.text?.slice(0, 120))}`)
    check('proxy: a fake host holds a POST for 45 s and then resets the connection, and the POST gets 502 with no Retry-After, not before 45 s',
      reset.status === 502 && reset.headers?.['retry-after'] === undefined && reset.headers?.['x-berberine-answer'] === 'electron-main' && reset.ms >= HELD_MS - 50 && sawPost('reset'),
      `${JSON.stringify(reset.status ?? reset.error)} after ${String(reset.ms)} ms, retry-after ${String(reset.headers?.['retry-after'])}`)
  } finally {
    // A failed case must not wait for the 45 s timers of the fake host.
    for (const socket of heldSockets) socket.destroy()
    await new Promise((resolve) => held.close(resolve))
  }
}

async function main() {
  await settingChecks()
  await proxyChecks()
  const port = await freePort()
  console.log(`widgets-mcp-port: work folder ${work}, port ${String(port)}`)

  // port_file
  const first = await startHost(port)
  const file = await waitFor(() => readJson(portFile), 60_000)
  let mode
  try { mode = statSync(portFile).mode & 0o777 } catch { mode = undefined }
  check('the host writes $DSH_HOME/berberine/mcp.json as { port, nonce, pid, started } with mode 0600',
    file?.port === port && file?.pid === first.pid && typeof file?.nonce === 'string' && file.nonce.length >= 16 && Math.abs((file?.started ?? 0) - Date.now()) < 300_000 && Object.keys(file).sort().join() === 'nonce,pid,port,started' && mode === 0o600,
    `${JSON.stringify(file === undefined ? null : { ...file, nonce: file.nonce === undefined ? undefined : '<set>' })} mode ${mode === undefined ? 'missing' : mode.toString(8)}`)
  let issued
  try { issued = await agentToken(portFile, true) } catch (error) { console.log(`  agent: ${error.message}`) }
  check('an agent reads mcp.json, sends a challenge, and the answer proof is HMAC-SHA256(nonce, challenge)', issued !== undefined && issued.port === port)
  check('the token answer has no nonce: it is only { token, agentId, proof }', issued !== undefined && Object.keys(issued.answer).sort().join() === 'agentId,proof,token' && !JSON.stringify(issued.answer).includes(file?.nonce ?? '\0'), JSON.stringify(Object.keys(issued?.answer ?? {})))
  const noChallenge = await postToken(port, { agent: 'No Challenge' })
  const shortChallenge = await postToken(port, { agent: 'Short Challenge', challenge: 'abc' })
  check('POST /mcp/token without a challenge of at least 16 bytes gets 400', noChallenge.status === 400 && shortChallenge.status === 400, `${String(noChallenge.status)} ${String(shortChallenge.status)}`)
  if (issued !== undefined) {
    const client = new Client({ name: 'widgets-mcp-port-check', version: '0.0.0' })
    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${String(port)}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } })
    let tools = []
    try {
      await client.connect(transport)
      tools = (await client.listTools()).tools.map((tool) => tool.name)
    } catch (error) {
      console.log(`  /mcp failed: ${error.message}`)
    } finally {
      await client.close().catch(() => {})
    }
    check('the agent uses /mcp with that token', tools.includes('widget_list'), JSON.stringify(tools))
  }

  // owner: a second host on the same home and another port.
  const before = readFileSync(portFile, 'utf8')
  const second = await startHost(await freePort())
  await sleep(3_000)
  check('a second host on the same home does not overwrite the file of the live host', readFileSync(portFile, 'utf8') === before)
  second.kill('SIGTERM')
  await stopped(second)
  check('the stop of the second host leaves the file of the live host', readFileSync(portFile, 'utf8') === before)

  // second_instance: the desktop app on the same port while the first host holds it.
  if (!skipDesktop) {
    const live = readFileSync(portFile, 'utf8')
    let seeded
    const run = await desktopOnTakenPort(port, 'second-instance', (smokeHome) => {
      mkdirSync(join(smokeHome, 'berberine'), { recursive: true, mode: 0o700 })
      seeded = join(smokeHome, 'berberine', 'mcp.json')
      writeFileSync(seeded, live, { mode: 0o600 })
    })
    check('the desktop app reached its Host start', run.started, run.started ? '' : 'no app output in the desktop log')
    check('a second app instance on the same fixed port fails loudly with listen EADDRINUSE for that port', run.smoke.code !== 0 && run.inUse !== undefined, run.inUse?.trim().slice(0, 200) ?? 'no EADDRINUSE line in the desktop log')
    check('Electron main keeps a port file whose owner is alive', seeded !== undefined && existsSync(seeded) && readFileSync(seeded, 'utf8') === live)
    let after
    try { after = await agentToken(portFile, true) } catch (error) { console.log(`  first host after the second start: ${error.message}`) }
    check('the first host still serves with a valid proof', after !== undefined && first.exitCode === null)
  }

  // restart: the port owner of `safe_host.port`, on its own free port.
  if (!skipDesktop) {
    const owned = await freePort()
    const run = await runSmoke({ BERBERINE_MCP_PORT: String(owned), DSH_SMOKE_HOST_RESTART: 'mcp-port' }, join(work, 'restart'))
    const inUse = run.desktopLog.split('\n').find((line) => /\blisten EADDRINUSE\b/u.test(line) && line.includes(`:${String(owned)}`))
    const last = run.output.split('\n').at(-1) ?? ''
    console.log(`  desktop restart: exit ${String(run.code)}, ${last}, log ${run.folder === undefined ? 'missing' : join(run.folder, 'desktop.log')}`)
    check('restart: no host binds the port of Electron main (the first host has no listen EADDRINUSE)', inUse === undefined, inUse?.trim().slice(0, 200) ?? '')
    check('restart: MCP goes through Electron main, Origin gets 403 from it, and a host restart keeps the port and pid, gives 503 with Retry-After, then 200, a new nonce, and a bridge that reconnects',
      run.code === 0 && last === 'smoke-desktop: pass', last)
  }

  // clean_stop
  first.kill('SIGTERM')
  await stopped(first)
  check('SIGTERM of the host removes its port file', await waitFor(() => !existsSync(portFile), 10_000))

  // pid_reuse: a live pid (this check process) with another start time does not own the file.
  writeFileSync(portFile, `${JSON.stringify({ port: 1, nonce: 'reused-pid-file-nonce', pid: process.pid, started: 1 })}\n`, { mode: 0o600 })
  // replay: the reviewer's case. The attacker never reads the file.
  const third = await startHost(port)
  check('a file whose pid is alive with another start time is replaced by the new host', await waitFor(() => readJson(portFile)?.pid === third.pid, 60_000), JSON.stringify(readJson(portFile)?.pid))
  // epoch: the token of the first host start is void on this start.
  if (issued !== undefined) {
    const auth = (token) => new Promise((resolve, reject) => {
      const req = httpRequest(`http://127.0.0.1:${String(port)}/mcp`, {
        method: 'POST', agent: false,
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`, connection: 'close' },
      }, (res) => { res.resume(); resolve({ status: res.statusCode }) })
      req.once('error', reject)
      req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'epoch', version: '0' } } }))
    })
    const old = await auth(issued.token)
    let fresh
    try { fresh = await agentToken(portFile, true) } catch (error) { console.log(`  new handshake: ${error.message}`) }
    const now = fresh === undefined ? undefined : await auth(fresh.token)
    check('after a restart a token of the earlier start gets 401, and a new handshake gives a working token', old.status === 401 && now?.status === 200, `old ${String(old.status)}, new ${String(now?.status)}`)
  }
  const recorded = await postToken(port, { agent: 'Attacker', challenge: challenge() })
  third.kill('SIGKILL')
  await stopped(third)
  const stale = readFileSync(portFile, 'utf8')
  check('after SIGKILL the port file stays (stale)', readJson(portFile)?.pid === third.pid)
  const fakes = [
    ['that replays a recorded answer (and any nonce it leaked)', (sent) => ({ ...recorded.body, token: 'fake-token', ...(typeof recorded.body?.nonce === 'string' ? { proof: proofOf(recorded.body.nonce, sent) } : {}) })],
    ['that echoes the challenge as the proof', (sent) => ({ token: 'fake-token', agentId: 'fake', proof: sent, nonce: sent, challenge: sent })],
    ['with no proof', () => ({ token: 'fake-token', agentId: 'fake' })],
  ]
  for (const [label, answer] of fakes) {
    const fake = createHttpServer(async (req, res) => {
      let text = ''
      for await (const chunk of req) text += chunk
      let sent = ''
      try { sent = String(JSON.parse(text).challenge ?? '') } catch { /* no body */ }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(answer(sent)))
    })
    await new Promise((resolve, reject) => { fake.once('error', reject); fake.listen(port, '127.0.0.1', resolve) })
    try {
      let refused
      try { await agentToken(portFile, true) } catch (error) { refused = error.message }
      check(`a fake server ${label}: the agent refuses its token`, refused?.startsWith('proof mismatch') === true, refused ?? 'accepted')
      let mutant
      try { mutant = await agentToken(portFile, false) } catch (error) { mutant = { error: error.message } }
      check(`mutant (proof not checked) against the fake server ${label}: the fake token is accepted, so the check can fail`, mutant?.token === 'fake-token', JSON.stringify(mutant?.token ?? mutant))
    } finally {
      await new Promise((resolve) => fake.close(resolve))
    }
  }
  check('the stale port file stayed in place for the replay checks', readFileSync(portFile, 'utf8') === stale)

  // crash_cleanup: the desktop app fails on a taken port while its home holds a dead host's file.
  if (!skipDesktop) {
    const squatter = createServer()
    await new Promise((resolve, reject) => { squatter.once('error', reject); squatter.listen(port, '127.0.0.1', resolve) })
    let seeded
    try {
      const run = await desktopOnTakenPort(port, 'crash-cleanup', (smokeHome) => {
        mkdirSync(join(smokeHome, 'berberine'), { recursive: true, mode: 0o700 })
        seeded = join(smokeHome, 'berberine', 'mcp.json')
        // The dead host's pid, as if reused by a live process (this check) with another start time.
        writeFileSync(seeded, `${JSON.stringify({ ...JSON.parse(stale), pid: process.pid, started: 1 })}\n`, { mode: 0o600 })
      })
      check('crash_cleanup: the app fails with listen EADDRINUSE', run.smoke.code !== 0 && run.inUse !== undefined, run.inUse?.trim().slice(0, 200) ?? `app started ${String(run.started)}`)
      check('Electron main removes a port file whose owner is dead (pid reused, start time differs) at its start', seeded !== undefined && !existsSync(seeded))
    } finally {
      await new Promise((resolve) => squatter.close(resolve))
    }
  } else {
    check('desktop checks skipped (WIDGETS_MCP_PORT_SKIP_DESKTOP=1)', false)
  }
}

let exitCode = 1
try {
  await main()
  const failed = results.filter((r) => !r.ok).length
  if (failed === 0 && results.length > 0) {
    console.log('widgets-mcp-port: pass')
    exitCode = 0
  } else {
    console.log(`widgets-mcp-port: fail: ${String(failed)} of ${String(results.length)} checks failed (host log ${logPath})`)
  }
} catch (error) {
  console.log(`widgets-mcp-port: fail: ${error instanceof Error ? error.stack : String(error)} (host log ${logPath})`)
} finally {
  for (const child of children) child.kill('SIGKILL')
}
process.exit(exitCode)
