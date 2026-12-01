// Makes a 120x80 PNG in the page and inserts it as a pasted image does (Editor.importImageBlobs).
(async () => {
  const qb = window.__qb
  const c = document.createElement('canvas')
  c.width = 120; c.height = 80
  const g = c.getContext('2d')
  g.fillStyle = '#e8590c'; g.fillRect(0, 0, 120, 80)
  g.fillStyle = '#fff'; g.font = '20px sans-serif'; g.fillText('IMG', 38, 48)
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
  const before = qb.store.size
  let thrown = null
  try { await qb.editor.importImageBlobs([blob], { x: 760, y: 120 }) } catch (e) { thrown = String(e) }
  await new Promise((r) => setTimeout(r, 300))
  const assets = qb.store.all().filter((r) => r.typeName === 'asset')
  return JSON.stringify({ patch: qb.imagePatch.on, before, after: qb.store.size, thrown, patchErrors: qb.imagePatch.errors, imports: qb.imagePatch.imports, assets: assets.map((a) => ({ id: a.id, w: a.w, h: a.h, src: a.src.slice(0, 30) })) })
})()
