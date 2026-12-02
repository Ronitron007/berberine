/**
 * Self-hosted canvas fonts. Excalidraw builds font URLs as EXCALIDRAW_ASSET_PATH + "fonts/<Family>/<file>.woff2" and
 * falls back to esm.sh. The CSP blocks esm.sh (font-src falls back to default-src 'self'), and the page build has no
 * public folder, so the woff2 files only reach the build as Vite assets with hashed names. This module maps each
 * Excalidraw font URL to its Vite asset URL, in FontFace and in fetch (used to embed fonts in an export).
 * The query ?no-inline keeps Vite from turning a file under 4 KB into a data: URL, which the CSP also blocks.
 * localStorage "boardFontShim" = "off" turns the mapping off, to see the raw failure.
 */
declare global {
  // Vite's import.meta.glob. The page type gate has no vite/client types.
  interface ImportMeta { glob: (pattern: string, options: { query: string, import: string, eager: true }) => Record<string, unknown> }
}
const assets = import.meta.glob('./fonts/**/*.woff2', { query: '?no-inline', import: 'default', eager: true }) as Record<string, string>
const byName = new Map<string, string>()
for (const [path, url] of Object.entries(assets)) byName.set(path.replace(/^\.\//, ''), url)

let on = true
try { on = localStorage.getItem('boardFontShim') !== 'off' } catch { /* no storage */ }
export const fontShim = { on, mapped: 0, dropped: 0, files: byName.size }
;(window as unknown as { __boardFonts: typeof fontShim }).__boardFonts = fontShim

/** The local asset URL of an Excalidraw font URL, or null. */
function local(url: string): string | null {
  const m = /fonts\/([^/]+\/[^/?#)]+\.woff2)/.exec(url)
  return m === null ? null : byName.get(`fonts/${m[1]!}`) ?? null
}

if (on) {
  ;(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = `${location.origin}/`
  const Native = window.FontFace
  class LocalFontFace extends Native {
    constructor(family: string, source: string | BufferSource, descriptors?: FontFaceDescriptors) {
      if (typeof source === 'string') {
        const parts = source.split(/,\s*(?=url\()/)
        const kept: string[] = []
        for (const part of parts) {
          const url = /url\(([^)]+)\)/.exec(part)?.[1]?.replace(/^["']|["']$/g, '')
          const to = url === undefined ? null : local(url)
          if (to !== null) { kept.push(`url(${to}) format('woff2')`); fontShim.mapped++ } else fontShim.dropped++
        }
        // A family with no local file (Xiaolai, the CJK font, is 12 MB and not copied) keeps no source: it fails, and the text falls back.
        super(family, kept.length > 0 ? kept.join(', ') : 'local(__none__)', descriptors)
      } else super(family, source, descriptors)
    }
  }
  window.FontFace = LocalFontFace as typeof FontFace
  const nativeFetch = window.fetch.bind(window)
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const to = local(url)
    return nativeFetch(to ?? input, init)
  }
}
