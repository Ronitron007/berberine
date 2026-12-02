(() => {
  const faces = {}
  for (const f of document.fonts) { const k = `${f.family}:${f.status}`; faces[k] = (faces[k] ?? 0) + 1 }
  const api = window.__boardApi
  const els = api ? api.getSceneElements() : []
  return JSON.stringify({ fonts: window.__boardFonts, board: window.__board, w: innerWidth, h: innerHeight, faces, elements: els.map((e) => `${e.id}:${e.type}`), zoom: api?.getAppState().zoom.value, scroll: api ? [Math.round(api.getAppState().scrollX), Math.round(api.getAppState().scrollY)] : null, tool: api?.getAppState().activeTool.type, ready: window.__dw?.state })
})()
