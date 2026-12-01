const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const [judgeDir, outFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!judgeDir || !outFile) {
  console.error('usage: electron montage.cjs <judge-folder> <out.png>');
  process.exit(2);
}
if (fs.existsSync(outFile)) {
  console.error(`${outFile} exists. Give a new file name.`);
  process.exit(2);
}

app.setPath('userData', path.join(os.tmpdir(), `canvas-spike-${process.pid}`));
app.whenReady().then(async () => {
  app.dock?.hide();
  const map = JSON.parse(fs.readFileSync(path.join(judgeDir, 'mapping.json'), 'utf8')).filter((e) => e.rendered);
  const items = [];
  for (const run of [...new Set(map.map((e) => e.run))]) {
    const list = map.filter((e) => e.run === run);
    for (const which of ['first', 'last']) {
      const entry = which === 'first' ? list.find((x) => x.version === 'v0') : list.find((x) => x.last);
      const png = fs.readFileSync(path.join(judgeDir, `${entry.code}.png`)).toString('base64');
      const note = which === 'first' ? 'v0 blind' : list.length === 1 ? 'no fix made' : `${entry.version} after look`;
      items.push({ url: `data:image/png;base64,${png}`, label: `${run}  ${note}` });
    }
  }
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, 'montage.html'));
  const url = await win.webContents.executeJavaScript(`montage(${JSON.stringify(items)}, 4, 400)`);
  fs.writeFileSync(outFile, Buffer.from(url.split(',')[1], 'base64'));
  fs.rmSync(app.getPath('userData'), { recursive: true, force: true });
  app.exit(0);
});
