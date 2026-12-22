/**
 * A second app for the smoke check DSH_SMOKE_KEYS (`window_manager.shortcuts`). It runs with the Electron of the
 * repository and shows one window at the place that the check gives, and it tries to take the front. Thus the check can
 * see that Bring all to front puts a widget window over the window of another app with no change of the front app. The
 * check gives the place, and the spike of wm.shortcuts also a key to hold, in BERBERINE_SMOKE_HOLDER as JSON:
 * `{ key?, x, y, width, height, fullScreen? }`. With `fullScreen`, the window makes a full-screen Space of its own. The
 * app writes one JSON line when it is ready, and it ends when the check ends it. The line gives `windowId`, the
 * CGWindowID of the window from getMediaSourceId(), which the check finds in the window list.
 */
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
