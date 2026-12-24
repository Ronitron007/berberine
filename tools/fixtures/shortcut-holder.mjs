import { app, BrowserWindow, globalShortcut } from 'electron'

const { key, x, y, width, height, fullScreen } = JSON.parse(process.env.BERBERINE_SMOKE_HOLDER ?? '{}')

app.whenReady().then(async () => {
  const held = typeof key === 'string' ? globalShortcut.register(key, () => {}) : null
  const window = new BrowserWindow({ x, y, width, height, show: false, frame: false, resizable: fullScreen === true, backgroundColor: '#00ff88' })
  await window.loadURL('data:text/html,<body style="margin:0;background:%2300ff88"></body>')
  app.focus({ steal: true })
  window.show()
  window.focus()
  if (fullScreen === true) {
    const entered = new Promise((resolve) => { window.once('enter-full-screen', resolve) })
    window.setFullScreen(true)
    await entered
  }
  const windowId = Number(window.getMediaSourceId().split(':')[1])
  process.stdout.write(`${JSON.stringify({ ready: true, held, pid: process.pid, windowId, bounds: window.getBounds() })}\n`)
}).catch((error) => {
  process.stdout.write(`${JSON.stringify({ ready: false, error: String(error) })}\n`)
  app.exit(1)
})
