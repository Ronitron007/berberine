/**
 * Image import under the page policy (`canvas.page`). Quickdraw 0.3.0 reads a pasted or dropped image with
 * `img.src = URL.createObjectURL(blob)` (its `readImage`), and the policy `img-src 'self' data:` blocks `blob:`.
 * This replaces `Editor.prototype.importImageBlobs` with the same steps on a `FileReader` data URL.
 */
import { Editor, newId } from '@quickdrawjs/react'

/** The longest side of an imported image, in pixels. A larger image is scaled down before it goes into the record. */
const MAX_SIDE = 2048

async function readImage(blob: Blob): Promise<{ src: string, w: number, h: number }> {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => { resolve(reader.result as string) }
    reader.onerror = () => { reject(reader.error ?? new Error('the image could not be read')) }
    reader.readAsDataURL(blob)
  })
  const img = new Image()
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = data })
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
  if (k === 1) return { src: data, w: img.width, h: img.height }
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * k)
  canvas.height = Math.round(img.height * k)
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
  const photo = blob.type === 'image/jpeg' || blob.size > 600_000
  return { src: canvas.toDataURL(photo ? 'image/jpeg' : 'image/png', 0.85), w: canvas.width, h: canvas.height }
}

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
      if (place) place = { x: place.x + 24, y: place.y + 24 }
    } catch (error) {
      console.warn('canvas: an image could not be imported', error)
    }
  }
}
