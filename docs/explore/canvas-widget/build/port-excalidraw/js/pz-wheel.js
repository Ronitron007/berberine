const STEP="wheel";
// Synthetic DOM input (the window is hidden, so CDP Input events wait for a frame). STEP is set by the caller:
// wheel pans, ctrl zooms with ctrl+wheel, hand drags with the hand tool. Returns the zoom and scroll before and after.
(() => {
  const api = window.__boardApi
  const st = () => { const s = api.getAppState(); return { zoom: Math.round(s.zoom.value * 1000) / 1000, scroll: [Math.round(s.scrollX), Math.round(s.scrollY)], tool: s.activeTool.type } }
  const canvas = document.querySelector('canvas.excalidraw__canvas.interactive')
  const r = canvas.getBoundingClientRect()
  const x = r.left + r.width / 2, y = r.top + r.height / 2
  const before = st()
  if (STEP === 'wheel') for (let i = 0; i < 5; i++) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, deltaX: 10, clientX: x, clientY: y, bubbles: true, cancelable: true }))
  if (STEP === 'ctrl') for (let i = 0; i < 5; i++) canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -20, clientX: x, clientY: y, ctrlKey: true, bubbles: true, cancelable: true }))
  if (STEP === 'hand') {
    const pe = (type, px, py, buttons) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons, clientX: px, clientY: py, bubbles: true, cancelable: true }))
    pe('pointerdown', x, y, 1)
    for (let i = 1; i <= 10; i++) pe('pointermove', x - 10 * i, y - 6 * i, 1)
    pe('pointerup', x - 100, y - 60, 0)
  }
  return JSON.stringify({ step: STEP, before, after: st() })
})()
