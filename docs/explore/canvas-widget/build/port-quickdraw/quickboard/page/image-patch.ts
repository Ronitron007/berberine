/**
 * Image import under the page policy. Quickdraw 0.3.0 reads a pasted or dropped image with
 * `img.src = URL.createObjectURL(blob)` (src/editor.js, readImage), and `img-src 'self' data:` blocks `blob:`.
 * This replaces Editor.prototype.importImageBlobs with the same steps on a FileReader data URL.
 * localStorage "qbImagePatch" = "off" keeps the original, to see the raw failure.
 */
import { Editor, newId } from '@quickdrawjs/react'

export const imagePatch = { on: true, imports: 0, errors: [] as string[] }

async function readImage(blob: Blob): Promise<{ src: string, w: number, h: number }> {
  const data = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => { resolve(fr.result as string) }
    fr.onerror = () => { reject(fr.error ?? new Error('read failed')) }
    fr.readAsDataURL(blob)
  })
  const img = new Image()
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = data })
  const k = Math.min(1, 2048 / Math.max(img.width, img.height))
  if (k < 1) {
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
    const photo = blob.type === 'image/jpeg' || blob.size > 600_000
    return { src: c.toDataURL(photo ? 'image/jpeg' : 'image/png', 0.85), w: c.width, h: c.height }
  }
  return { src: data, w: img.width, h: img.height }
}

try { imagePatch.on = localStorage.getItem('qbImagePatch') !== 'off' } catch { /* no storage */ }

if (imagePatch.on) {
  Editor.prototype.importImageBlobs = async function importImageBlobs(this: Editor, blobs: Blob[] | File[], at?: { x: number, y: number }) {
    let place = at
    for (const blob of blobs) {
      try {
        const { src, w, h } = await readImage(blob)
        const vp = this.viewportPageBounds()
        const scale = Math.min(1, (vp.w * 0.6) / w, (vp.h * 0.6) / h)
        const pw = Math.max(8, w * scale)
        const ph = Math.max(8, h * scale)
        const cx = place ? place.x : vp.x + vp.w / 2
        const cy = place ? place.y : vp.y + vp.h / 2
        const assetId = newId('asset')
        this.store.transact(() => {
          this.store.put({ id: assetId, typeName: 'asset', src, w, h })
          this.store.put({ id: newId(), typeName: 'shape', type: 'image', x: cx - pw / 2, y: cy - ph / 2, rot: 0, z: this.store.maxZ() + 1, props: { w: pw, h: ph, assetId } })
        })
        imagePatch.imports++
        if (place) place = { x: place.x + 24, y: place.y + 24 }
      } catch (error) {
        imagePatch.errors.push(String(error))
      }
    }
  }
}
