/**
 * A second app for the smoke check DSH_SMOKE_KEYS (`window_manager.shortcuts`). It runs with the Electron of the
 * repository, holds one global key, and shows one window at the place that the check gives, as the front app. Thus the
 * check can see that berberine refuses a key of another app (`in-use`), and that Bring all to front puts a widget window
 * over the window of the front app with no change of the front app. The check gives the key and the place in
 * BERBERINE_SMOKE_HOLDER as JSON: `{ key, x, y, width, height }`. The app writes one JSON line when it is ready, and it
 * ends when the check ends it.
 */
import { app, BrowserWindow, globalShortcut } from 'electron'

const { key, x, y, width, height } = JSON.parse(process.env.BERBERINE_SMOKE_HOLDER ?? '{}')

app.whenReady().then(async () => {
  const held = globalShortcut.register(key, () => {})
  const window = new BrowserWindow({ x, y, width, height, show: false, frame: false, resizable: false, backgroundColor: '#00ff88' })
  await window.loadURL('data:text/html,<body style="margin:0;background:%2300ff88"></body>')
  app.focus({ steal: true })
  window.show()
  window.focus()
  process.stdout.write(`${JSON.stringify({ ready: true, held, pid: process.pid, bounds: window.getBounds() })}\n`)
}).catch((error) => {
  process.stdout.write(`${JSON.stringify({ ready: false, error: String(error) })}\n`)
  app.exit(1)
})
