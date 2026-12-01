(() => {
  const c = document.querySelector('canvas.excalidraw__canvas.interactive')
  c.dispatchEvent(new MouseEvent('contextmenu', { clientX: 242, clientY: 307, bubbles: true, cancelable: true, button: 2 }))
  return 'ctx'
})()
