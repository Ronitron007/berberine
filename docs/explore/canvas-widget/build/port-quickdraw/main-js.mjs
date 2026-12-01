// Runs one expression in Electron main over its Node inspector (port 47773). Usage: node main-js.mjs '<expr>'
const list = await (await fetch('http://127.0.0.1:47773/json/list')).json()
const ws = new WebSocket(list[0].webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const send = (method, params = {}) => new Promise((res) => { id++; const my = id; ws.addEventListener('message', function on(e) { const m = JSON.parse(e.data); if (m.id === my) { ws.removeEventListener('message', on); res(m) } }); ws.send(JSON.stringify({ id: my, method, params })) })
await send('Runtime.enable')
const r = await send('Runtime.evaluate', { expression: process.argv[2], returnByValue: true, awaitPromise: true, includeCommandLineAPI: true })
console.log(JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description ?? r))
ws.close()
process.exit(0)
