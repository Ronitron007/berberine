// PNG export through the editor API (the toolbar item calls the same exportImage), and a check for an SVG export.
(async () => {
  const ed = window.__qb.editor
  const t = performance.now()
  const blob = await ed.exportImage({ background: true })
  const ms = Math.round(performance.now() - t)
  const head = blob ? [...new Uint8Array(await blob.slice(0, 8).arrayBuffer())] : null
  const bmp = blob ? await createImageBitmap(blob) : null
  const svgApis = Object.getOwnPropertyNames(Object.getPrototypeOf(ed)).filter((n) => /svg/i.test(n))
  return JSON.stringify({ type: blob?.type, size: blob?.size, ms, pngMagic: head?.slice(1, 4).map((b) => String.fromCharCode(b)).join(''), w: bmp?.width, h: bmp?.height, svgApis })
})()
