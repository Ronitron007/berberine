// Records editor edit events and focus changes in window.__qbLog, to see why a placed text ends.
(() => {
  const ed = window.__qb.editor
  window.__qbLog = []
  const log = (k) => window.__qbLog.push(`${Math.round(performance.now())} ${k} editing=${ed.editing ? ed.editing.id : 'none'} active=${document.activeElement?.tagName}.${document.activeElement?.className} focus=${document.hasFocus()}`)
  ed.on('edit', () => log('edit'))
  document.addEventListener('focusout', (e) => log(`focusout ${e.target?.tagName}`), true)
  document.addEventListener('focusin', (e) => log(`focusin ${e.target?.tagName}`), true)
  window.addEventListener('blur', () => log('window-blur'))
  return 'watching'
})()
