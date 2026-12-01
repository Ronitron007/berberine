const { app, BrowserWindow } = require('electron')
const os = require('node:os')
const path = require('node:path')

const SAMPLE_MS = 6000
const WARM_MS = 1500
const modes = ['raf-webgl', 'timer']
app.setPath('userData', path.join(os.tmpdir(), `throttle-spike-${process.pid}`))

const wait = (ms) => new Promise((done) => setTimeout(done, ms))

const cpuOf = (pids) => {
  const metrics = app.getAppMetrics()
  const pick = (type) => metrics.filter((m) => m.type === type).reduce((sum, m) => sum + m.cpu.percentCPUUsage, 0)
  return {
    renderer: metrics.filter((m) => pids.includes(m.pid)).reduce((sum, m) => sum + m.cpu.percentCPUUsage, 0),
    gpu: pick('GPU'),
    browser: pick('Browser'),
  }
}

async function measure(mode, throttling, state) {
  const win = new BrowserWindow({ show: false, x: -4000, y: -4000, width: 600, height: 450, frame: false, webPreferences: { backgroundThrottling: throttling } })
  await win.loadFile(path.join(__dirname, 'page.html'), { query: { mode } })
  win.showInactive()
  const bounds = win.getBounds()
  if (bounds.x > -1000) { win.destroy(); throw new Error(`the window came on screen at ${JSON.stringify(bounds)}`) }
  await wait(300)
  if (state === 'hidden') win.hide()
  await wait(WARM_MS)
  const pid = win.webContents.getOSProcessId()
  cpuOf([pid])
  const before = await win.webContents.executeJavaScript('[window.frames_, window.ticks_, document.visibilityState]')
  await wait(SAMPLE_MS)
  const cpu = cpuOf([pid])
  const after = await win.webContents.executeJavaScript('[window.frames_, window.ticks_, document.visibilityState]')
  win.destroy()
  await wait(500)
  const perSecond = (i) => Math.round(((after[i] - before[i]) / SAMPLE_MS) * 1000 * 10) / 10
  return {
    mode,
    window: state,
    throttling,
    visibility: after[2],
    frames_per_s: perSecond(0),
    timer_ticks_per_s: perSecond(1),
    renderer_cpu_pct: Math.round(cpu.renderer * 10) / 10,
    gpu_cpu_pct: Math.round(cpu.gpu * 10) / 10,
  }
}

app.on('window-all-closed', () => {})

app.whenReady().then(async () => {
  app.dock?.hide()
  console.log(JSON.stringify({ electron: process.versions.electron, sample_ms: SAMPLE_MS }))
  for (const state of ['shown off screen', 'hidden']) for (const mode of modes) for (const throttling of [true, false]) {
    try { console.log(JSON.stringify(await measure(mode, throttling, state))) } catch (e) { console.log(JSON.stringify({ error: String(e.message) })); app.exit(1) }
  }
  app.exit(0)
})
