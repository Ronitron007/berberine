// Drop a PNG file on the board (a user drags an image file from Finder). Also stubs the open picker for the image tool.
(async () => {
  const c = document.createElement('canvas')
  c.width = 1600; c.height = 1200
  const g = c.getContext('2d')
  g.fillStyle = '#e03131'; g.fillRect(0, 0, 1600, 1200)
  g.fillStyle = '#ffffff'; g.font = 'bold 200px sans-serif'; g.fillText('IMG', 500, 700)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
  const file = new File([blob], 'dropped.png', { type: 'image/png', lastModified: Date.now() })
  window.__imgFile = file
  window.showOpenFilePicker = async () => [{ kind: 'file', name: file.name, getFile: async () => file }]
  const dt = new DataTransfer()
  dt.items.add(file)
  const target = document.querySelector('canvas.excalidraw__canvas.interactive')
  const r = target.getBoundingClientRect()
  const at = { clientX: r.left + r.width * 0.7, clientY: r.top + r.height * 0.7 }
  target.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, ...at }))
  target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, ...at }))
  await new Promise((res) => setTimeout(res, 3000))
  const api = window.__boardApi
  const imgs = api.getSceneElements().filter((e) => e.type === 'image')
  return JSON.stringify({ images: imgs.map((e) => ({ id: e.id, status: e.status, fileId: e.fileId, w: Math.round(e.width), h: Math.round(e.height) })), files: Object.values(api.getFiles()).map((f) => ({ id: f.id, mime: f.mimeType, kb: Math.round(f.dataURL.length / 1024) })), size: blob.size })
})()
