{ const PTS = [[170,160],[170,360]];
// Viewport coordinates of page points. Set PTS before this file: an array of [x, y] in page px.
(() => {
  const ed = window.__qb.editor
  const r = ed.container.getBoundingClientRect()
  return JSON.stringify(PTS.map(([x, y]) => { const s = ed.pageToScreen(x, y); return [Math.round(r.left + s.x), Math.round(r.top + s.y)] }))
})()

}
