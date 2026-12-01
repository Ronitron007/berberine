// Replace the native save picker with a recorder, so the export button runs to the end without a native dialog.
(() => {
  window.__saved = []
  const had = typeof window.showSaveFilePicker
  window.showSaveFilePicker = async (opts) => ({
    name: opts?.suggestedName ?? 'x',
    createWritable: async () => {
      const parts = []
      return { write: async (d) => { parts.push(d) }, close: async () => { const b = new Blob(parts); const head = new Uint8Array(await b.slice(0, 8).arrayBuffer()); window.__saved.push({ name: opts?.suggestedName, types: opts?.types?.map((t) => Object.keys(t.accept ?? {})).flat(), size: b.size, magic: [...head].map((x) => x.toString(16)).join(' ') }) } }
    },
  })
  const origOpen = window.open
  window.__opened = []
  window.open = (...a) => { window.__opened.push(String(a[0])); return origOpen.apply(window, a) }
  return JSON.stringify({ hadPicker: had })
})()
