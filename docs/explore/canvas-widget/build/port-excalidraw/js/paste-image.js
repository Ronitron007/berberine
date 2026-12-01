// Paste a PNG file into the board, as a user does with Cmd+V of an image file.
(async () => {
  const c = document.createElement('canvas')
  c.width = 1600; c.height = 1200
  const g = c.getContext('2d')
  g.fillStyle = '#e03131'; g.fillRect(0, 0, 1600, 1200)
  g.fillStyle = '#ffffff'; g.font = 'bold 200px sans-serif'; g.fillText('IMG', 500, 700)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
  const file = new File([blob], 'pasted.png', { type: 'image/png' })
  const dt = new DataTransfer()
  dt.items.add(file)
  const before = window.__boardApi.getSceneElements().length
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  await new Promise((r) => setTimeout(r, 2500))
  const api = window.__boardApi
  const imgs = api.getSceneElements().filter((e) => e.type === 'image')
  const files = api.getFiles()
  return JSON.stringify({ before, after: api.getSceneElements().length, images: imgs.map((e) => ({ id: e.id, status: e.status, fileId: e.fileId, w: Math.round(e.width), h: Math.round(e.height) })), files: Object.values(files).map((f) => ({ id: f.id, mime: f.mimeType, kb: Math.round(f.dataURL.length / 1024) })), size: blob.size })
})()
