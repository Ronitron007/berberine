const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const [scenePath, outPrefix] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!scenePath || !outPrefix) {
  console.error('usage: electron render.cjs <scene.json|scene.js> <out-prefix> [--focus=id,id] [--no-labels] [--software]');
  process.exit(2);
}
const focus = flags.find((f) => f.startsWith('--focus='))?.slice(8).split(',').filter(Boolean);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
app.setPath('userData', path.join(os.tmpdir(), `canvas-spike-${process.pid}`));
if (flags.includes('--software')) app.disableHardwareAcceleration();
if (flags.includes('--swiftshader')) app.commandLine.appendSwitch('enable-unsafe-swiftshader');

const server = http.createServer((req, res) => {
  const file = path.join(__dirname, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(__dirname) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const finish = (code) => {
  server.close();
  fs.rmSync(app.getPath('userData'), { recursive: true, force: true });
  app.exit(code);
};

app.whenReady().then(async () => {
  app.dock?.hide();
  setTimeout(() => { console.log(JSON.stringify({ error: 'timeout after 20 s (a loop in the scene code?)' })); finish(1); }, 20000);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const win = new BrowserWindow({ show: false, width: 1280, height: 1280 });
  const started = Date.now();
  await win.loadURL(`http://127.0.0.1:${server.address().port}/page.html`);
  const text = fs.readFileSync(scenePath, 'utf8');
  const scene = scenePath.endsWith('.js') ? { units: 'm', code: text } : JSON.parse(text);
  scene.view = { ...(scene.view || {}), ...(focus ? { focus } : {}), ...(flags.includes('--no-labels') ? { labels: false } : {}) };
  const result = await win.webContents.executeJavaScript(`renderScene(${JSON.stringify(scene)})`);
  if (result.error) { console.log(JSON.stringify({ error: result.error })); finish(1); return; }
  fs.writeFileSync(`${outPrefix}.png`, Buffer.from(result.sheet.split(',')[1], 'base64'));
  fs.writeFileSync(`${outPrefix}.readback.json`, JSON.stringify(result.readback, null, 1));
  console.log(JSON.stringify({ png: `${outPrefix}.png`, readback: `${outPrefix}.readback.json`, gpu: result.gpu, ms: Date.now() - started, parts: result.readback.parts.length, checks: result.readback.checks }));
  finish(0);
}).catch((error) => { console.log(JSON.stringify({ error: String(error.message || error).slice(0, 700) })); finish(1); });
