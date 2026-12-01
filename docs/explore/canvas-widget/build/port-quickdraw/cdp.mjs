// CDP helper for the board window (renderer debug port 47762). Reuses the shape of the canvas spike's cdp.mjs.
// Usage:
//   node cdp.mjs console <out.json> [ms] [fontShim on|off]   reload the page and record console, log, exceptions, failed requests
//   node cdp.mjs eval '<expr>'                               evaluate (awaits promises)
//   node cdp.mjs shot <file.png>                             screenshot
//   node cdp.mjs draw <tool> x0 y0 x1 y1                      pick a tool by key and drag (mouse input events)
//   node cdp.mjs key <key> [modifiers]                        press a key (modifiers: 4 = meta, 8 = shift)
//   node cdp.mjs click x y | wheel x y dy [mods] | drag x0 y0 x1 y1 [button] | type '<text>'
import { writeFileSync } from 'node:fs'
const PORT = Number(process.env.CDP_PORT ?? 47772)
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
const page = targets.find((t) => t.type === 'page' && t.url.startsWith('dsh-app://w-quickboard.widget/'))
if (!page) { console.log('no quickboard target'); process.exit(2) }
const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const wait = new Map()
const events = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id !== undefined) { const w = wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w.rej(new Error(JSON.stringify(m.error))) : w.res(m.result) } }
  else events.push(m)
})
await new Promise((r) => ws.addEventListener('open', r))
const send = (method, params = {}) => { id++; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => wait.set(id, { res, rej })) }
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { exception: r.exceptionDetails.exception?.description ?? r.exceptionDetails.text } : r.result.value }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra })
async function drag(x0, y0, x1, y1, button = 'left', modifiers = 0, steps = 12) {
  const buttons = button === 'left' ? 1 : button === 'right' ? 2 : 4
  await mouse('mouseMoved', x0, y0)
  await mouse('mousePressed', x0, y0, { button, buttons, clickCount: 1, modifiers })
  for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, { button, buttons, modifiers }); await sleep(16) }
  await mouse('mouseReleased', x1, y1, { button, buttons: 0, clickCount: 1, modifiers })
}
async function click(x, y, clickCount = 1) {
  await mouse('mouseMoved', x, y)
  await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount })
  await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount })
}
async function key(k, modifiers = 0) {
  const code = k.length === 1 ? `Key${k.toUpperCase()}` : k
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, modifiers, text: modifiers === 0 && k.length === 1 ? k : undefined, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : undefined })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, modifiers })
}
const [cmd, ...a] = process.argv.slice(2)
if (cmd === 'console' || cmd === 'watch') {
  await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable')
  events.length = 0
  if (cmd === 'watch') {
    // watch <out> <ms> <action>: action is click:x,y or js:<file>
    const [kind, rest] = [a[2].slice(0, a[2].indexOf(':')), a[2].slice(a[2].indexOf(':') + 1)]
    if (kind === 'click') { const [x, y] = rest.split(',').map(Number); await click(x, y) }
    else { const { readFileSync } = await import('node:fs'); console.log('action:', JSON.stringify(await ev(readFileSync(rest, 'utf8')))) }
  } else {
    if (a[2] !== undefined) await ev(`localStorage.setItem('qbImagePatch', '${a[2]}')`)
    await send('Page.reload', { ignoreCache: true })
  }
  await sleep(Number(a[1] ?? 6000))
  const out = []
  const failed = new Map()
  for (const m of events) {
    if (m.method === 'Runtime.consoleAPICalled') out.push({ kind: `console.${m.params.type}`, text: m.params.args.map((x) => x.value ?? x.description ?? '').join(' ').slice(0, 600) })
    else if (m.method === 'Runtime.exceptionThrown') out.push({ kind: 'exception', text: (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 800) })
    else if (m.method === 'Log.entryAdded') out.push({ kind: `log.${m.params.entry.source}.${m.params.entry.level}`, text: m.params.entry.text.slice(0, 600), url: m.params.entry.url?.slice(0, 200) })
    else if (m.method === 'Network.requestWillBeSent') failed.set(m.params.requestId, m.params.request.url)
    else if (m.method === 'Network.loadingFailed') out.push({ kind: 'net.failed', text: `${m.params.errorText} ${m.params.blockedReason ?? ''} ${m.params.corsErrorStatus ? JSON.stringify(m.params.corsErrorStatus) : ''}`, url: (failed.get(m.params.requestId) ?? '').slice(0, 200) })
  }
  const requests = [...failed.values()]
  const summary = { total: out.length, byKind: out.reduce((acc, x) => { acc[x.kind] = (acc[x.kind] ?? 0) + 1; return acc }, {}), requests: requests.length, fontRequests: requests.filter((u) => u.includes('.woff2')).length }
  writeFileSync(a[0], JSON.stringify({ summary, entries: out, requests }, null, 1))
  console.log(JSON.stringify(summary))
} else if (cmd === 'js') { const { readFileSync } = await import('node:fs'); const expr = a[0].startsWith('@') ? readFileSync(a[0].slice(1), 'utf8') : a[0]; const v = await ev(expr); console.log(typeof v === 'string' ? v : JSON.stringify(v)) }
else if (cmd === 'shot') { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(a[0], Buffer.from(s.data, 'base64')); console.log('saved', a[0]) }
else if (cmd === 'draw') { await key(a[0]); await sleep(100); await drag(...a.slice(1, 5).map(Number)); await sleep(200); console.log('drew', a.join(' ')) }
else if (cmd === 'key') { await key(a[0], Number(a[1] ?? 0)); console.log('key', a[0]) }
else if (cmd === 'click') { await click(Number(a[0]), Number(a[1]), Number(a[2] ?? 1)); console.log('click') }
else if (cmd === 'drag') { await drag(Number(a[0]), Number(a[1]), Number(a[2]), Number(a[3]), a[4] ?? 'left', Number(a[5] ?? 0)); console.log('drag') }
else if (cmd === 'wheel') { await mouse('mouseMoved', Number(a[0]), Number(a[1])); for (let i = 0; i < 5; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Number(a[0]), y: Number(a[1]), deltaX: 0, deltaY: Number(a[2]), modifiers: Number(a[3] ?? 0) }); await sleep(30) } console.log('wheel') }
else if (cmd === 'type') { await send('Input.insertText', { text: a[0] }); console.log('typed') }
ws.close()
process.exit(0)
