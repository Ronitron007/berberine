/**
 * A CLI host with a new DSH_HOME and the pnpm of the app (tools/fixtures/kit-host.mjs), for the checks that need a real
 * widget kit (spec `kit`): tools/kit-charts.mjs and tools/react-copies.mjs. `startKitHost(work)` starts the host in
 * `work` and gives `kit(method, ...args)`, one call of the service `kit` over the Node inspector, and `stop()`.
 * A run starts a host, so the caller takes the machine lock of the smoke checks. A kit change needs the npm registry.
 */
import { spawn } from 'node:child_process'
import { createWriteStream, mkdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pinnedFunction } from '../in-host.mjs'

const HOST = fileURLToPath(new URL('./kit-host.mjs', import.meta.url))
/** The time limit of one call of the service `kit`. A change runs pnpm online, and the kit stops pnpm after 600 s. */
const CALL_LIMIT_MS = 300_000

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

/** Call `declaration` on the one Loader of the host over the inspector at `inspectPort`, with `arg`. */
async function onLoader(inspectPort, declaration, arg) {
  const targets = await (await fetch(`http://127.0.0.1:${String(inspectPort)}/json/list`)).json()
  const url = targets[0]?.webSocketDebuggerUrl
  if (typeof url !== 'string') throw new Error('the inspector of the kit host has no target')
  const socket = new WebSocket(url)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve)
    socket.addEventListener('error', () => reject(new Error('the inspector connection of the kit host failed')))
  })
  let next = 0
  const waiting = new Map()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data))
    const item = waiting.get(message.id)
    if (item === undefined) return
    waiting.delete(message.id)
    if (message.error) item.reject(new Error(message.error.message))
    else if (message.result?.exceptionDetails) item.reject(new Error(message.result.exceptionDetails.exception?.description ?? 'evaluate failed'))
    else item.resolve(message.result)
  })
  const send = (method, params) => new Promise((resolve, reject) => {
    next += 1
    waiting.set(next, { resolve, reject })
    socket.send(JSON.stringify({ id: next, method, params }))
  })
  try {
    const proto = await send('Runtime.evaluate', { expression: 'Function.prototype' })
    const functions = await send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId })
    const loaderProto = await send('Runtime.callFunctionOn', {
      objectId: functions.objects.objectId,
      functionDeclaration: 'function () { const found = this.filter((fn) => fn.name === "Loader" && typeof fn.prototype?.showLog === "function" && typeof fn.prototype?.locate === "function"); if (found.length !== 1) throw new Error("Loader functions " + found.length); return found[0].prototype }',
    })
    const loaders = await send('Runtime.queryObjects', { prototypeObjectId: loaderProto.result.objectId })
    const reply = await send('Runtime.callFunctionOn', {
      objectId: loaders.objects.objectId,
      awaitPromise: true,
      returnByValue: true,
      arguments: [{ value: arg }],
      functionDeclaration: pinnedFunction(declaration),
    })
    return reply.result.value
  } finally {
    socket.close()
  }
}

/**
 * Start a CLI host with the new DSH_HOME `<work>/home`. Its output goes to `<work>/host.log`.
 * @returns `{ home, logPath, kit, stop }`. `kit(method, ...args)` gives `{ ok: true, value }`, or `{ ok: false, code,
 * message }` for a refusal of the kit and for a call that gives no answer in time.
 */
export async function startKitHost(work) {
  const home = join(work, 'home')
  mkdirSync(home, { recursive: true })
  const logPath = join(work, 'host.log')
  const out = createWriteStream(logPath, { flags: 'a' })
  const inspectPort = await freePort()
  const port = await freePort()
  const child = spawn(process.execPath, [`--inspect=127.0.0.1:${String(inspectPort)}`, HOST, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], {
    cwd: home,
    env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home, OPENUI_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stderr.pipe(out)
  await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('the kit host did not print its URL in 90 s')), 90_000)
    child.stdout.on('data', (chunk) => {
      out.write(chunk)
      text += chunk
      if (/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+/.test(text)) { clearTimeout(timer); resolve() }
    })
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the kit host exited with ${String(code)}`)) })
  })

  function kit(method, ...args) {
    const call = onLoader(inspectPort, `async function (arg) {
      if (this.length !== 1) throw new Error("Loader instances " + this.length);
      const kit = this[0].ctx.get('kit');
      if (kit === undefined) return { ok: false, code: 'no-service' };
      try {
        return { ok: true, value: await kit[arg.method](...arg.args) };
      } catch (error) {
        return { ok: false, code: error.code, message: error.message };
      }
    }`, { method, args })
    let timer
    const late = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ ok: false, code: 'check-timeout', message: `kit.${method} gave no answer in ${String(CALL_LIMIT_MS)} ms` }), CALL_LIMIT_MS)
    })
    return Promise.race([call, late]).finally(() => clearTimeout(timer))
  }

  async function stop() {
    if (child.exitCode !== null) return
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 10_000)
    await exited
    clearTimeout(timer)
    out.end()
  }

  return { home, logPath, kit, stop }
}
