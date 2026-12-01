// Evaluates one expression in the canvas window, and optionally saves a screenshot. Usage: node probe.mjs '<expr>' [png]
const targets = await (await fetch('http://127.0.0.1:47742/json/list')).json()
const page = targets.find((t) => t.url.startsWith('dsh-app://w-canvas.widget/'))
const ws = new WebSocket(page.webSocketDebuggerUrl); let id = 0; const wait = new Map()
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); const w = wait.get(m.id); if (w) { wait.delete(m.id); w(m) } })
await new Promise((r) => ws.addEventListener('open', r))
const send = (method, params = {}) => { id++; ws.send(JSON.stringify({ id, method, params })); return new Promise((r) => wait.set(id, r)) }
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result
console.log(JSON.stringify(await ev(process.argv[2])))
if (process.argv[3]) { const s = await send('Page.captureScreenshot', { format: 'png' }); (await import('node:fs')).writeFileSync(process.argv[3], Buffer.from(s.result.data, 'base64')) }
process.exit(0)
