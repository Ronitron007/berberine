(async () => {
  const qb = window.__qb
  const raf = await new Promise((r) => { let done = false; requestAnimationFrame(() => { done = true; r('raf') }); setTimeout(() => { if (!done) r('no-raf') }, 1500) })
  const st = qb.store
  return JSON.stringify({
    visibility: document.visibilityState, hasFocus: document.hasFocus(), raf, dw: window.__dw?.state,
    size: st?.size, ids: st?.ids(), applied: qb.applied, remotePuts: qb.remotePuts, syncs: qb.syncs, userDiffs: qb.userDiffs,
    errors: qb.errors, camera: qb.editor?.camera, tool: qb.editor?.tool, canUndo: st?.canUndo,
    font: document.fonts.check("500 20px 'Quickdraw Hand'"), fontStatus: [...document.fonts].map((f) => `${f.family}:${f.status}`),
    imagePatch: { on: qb.imagePatch.on, imports: qb.imagePatch.imports, errors: qb.imagePatch.errors }, saves: qb.saves,
    view: [innerWidth, innerHeight],
  })
})()
