// Drives the canvas window over the renderer debug port with CDP Input events (Chromium input pipeline).
// Usage: node cdp.mjs <step>   steps: info | orbit | pan | zoom | preset:<Name> | reset | layout:<single|quad> | quadpan | quadorbit | pan2d | zoom2d
const PORT = 47742
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
const page = targets.find((t) => t.url.startsWith('dsh-app://w-canvas.widget/'))
if (!page) { console.log('no canvas target'); process.exit(2) }
const browserWs = (await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl

function open(url) {
  const ws = new WebSocket(url)
  let id = 0
  const wait = new Map()
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); const w = wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w.rej(new Error(JSON.stringify(m.error))) : w.res(m.result) } })
  const ready = new Promise((r) => ws.addEventListener('open', r))
  const send = async (method, params = {}) => { await ready; id++; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => wait.set(id, { res, rej })) }
  return { send, close: () => ws.close() }
}
const p = open(page.webSocketDebuggerUrl)
const evaluate = async (expr) => (await p.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.value
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const bounds = async () => { const r = await evaluate('({ left: screenX, top: screenY })'); return r }
const mouse = (type, x, y, extra = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra })
async function drag(x0, y0, x1, y1, button = 'left', modifiers = 0) {
  const buttons = button === 'left' ? 1 : button === 'right' ? 2 : 4
  await mouse('mouseMoved', x0, y0)
  await mouse('mousePressed', x0, y0, { button, buttons, clickCount: 1, modifiers })
  for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12, { button, buttons, modifiers }); await sleep(16) }
  await mouse('mouseReleased', x1, y1, { button, buttons: 0, clickCount: 1, modifiers })
}
async function wheel(x, y, deltaY, modifiers = 0) { await mouse('mouseMoved', x, y); for (let i = 0; i < 5; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers }); await sleep(30) } }
async function clickButton(label) {
  const r = await evaluate(`(() => { const b = document.querySelector('[data-btn="${label}"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  if (r === null) throw new Error(`no button ${label}`)
  await mouse('mouseMoved', r.x, r.y)
  await mouse('mousePressed', r.x, r.y, { button: 'left', buttons: 1, clickCount: 1 })
  await mouse('mouseReleased', r.x, r.y, { button: 'left', buttons: 0, clickCount: 1 })
}
const size = await evaluate('({ w: innerWidth, h: innerHeight, region: getComputedStyle(document.querySelector("canvas") ?? document.body).getPropertyValue("-webkit-app-region") || getComputedStyle(document.querySelector("canvas") ?? document.body).webkitAppRegion || "", diag: window.__canvas })')
const cx = size.w / 2, cy = size.h / 2
const step = process.argv[2]
const before = await bounds()
const diag0 = await evaluate('JSON.parse(JSON.stringify(window.__canvas))')
if (step === 'orbit') await drag(cx - 80, cy, cx + 80, cy - 40)
else if (step === 'pan') await drag(cx, cy, cx + 60, cy + 30, 'right')
else if (step === 'shiftpan') await drag(cx, cy, cx - 60, cy - 30, 'left', 8)
else if (step === 'zoom') await wheel(cx, cy, -120)
else if (step === 'pinch') await wheel(cx, cy, -20, 2)
else if (step.startsWith('preset:')) await clickButton(step.slice(7))
else if (step === 'reset') await clickButton('Reset view')
else if (step.startsWith('layout:')) await clickButton(step.slice(7) === 'quad' ? 'Quad' : 'Single')
else if (step === 'quadpan') await drag(size.w * 0.25, size.h * 0.75, size.w * 0.25 + 50, size.h * 0.75 - 30)
else if (step === 'quadzoom') await wheel(size.w * 0.25, size.h * 0.75, -120)
else if (step === 'quadorbit') await drag(size.w * 0.75 - 40, size.h * 0.25, size.w * 0.75 + 40, size.h * 0.25 + 20)
else if (step === 'pan2d') await drag(cx, cy, cx + 70, cy + 40)
else if (step === 'zoom2d') await wheel(cx, cy, -100)
else if (step === 'pinch2d') await wheel(cx, cy, -15, 2)
await sleep(800)
const after = await bounds()
const diag1 = await evaluate('JSON.parse(JSON.stringify(window.__canvas))')
console.log(JSON.stringify({ step, viewport: { w: size.w, h: size.h }, appRegion: size.region, windowBefore: before, windowAfter: after, windowMoved: before.left !== after.left || before.top !== after.top, diag0, diag1 }))
p.close()
process.exit(0)
