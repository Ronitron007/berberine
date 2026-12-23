import { createRequire } from 'node:module'
import { crc32, deflateSync } from 'node:zlib'

export async function capturePageRetry(source, attempts = 10, waitMs = 200) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await source.capturePage()
    } catch (error) {
      if (attempt >= attempts) throw error
      await new Promise((resolve) => { setTimeout(resolve, waitMs) })
    }
  }
}

export async function decodePng(data) {
  const sharp = createRequire(new URL('../apps/desktop/package.json', import.meta.url))('sharp')
  const bytes = Buffer.from(String(data), 'base64')
  const { format } = await sharp(bytes).metadata()
  const { data: pixels, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { format, width: info.width, height: info.height, pixels }
}

export function oneColor(image) {
  const { pixels } = image
  for (let at = 4; at < pixels.length; at += 1) if (pixels[at] !== pixels[at % 4]) return false
  return true
}

export function pixelDiff(a, b, rows) {
  const end = Math.min(a.height, b.height, rows ?? a.height) * a.width
  let differ = 0
  for (let pixel = 0; pixel < end; pixel += 1) {
    const at = pixel * 4
    if (Math.max(Math.abs(a.pixels[at] - b.pixels[at]), Math.abs(a.pixels[at + 1] - b.pixels[at + 1]), Math.abs(a.pixels[at + 2] - b.pixels[at + 2])) > 32) differ += 1
  }
  return end === 0 ? 1 : differ / end
}

export function composeShot(name, shot) {
  const decode = (raw) => {
    const data = Buffer.from(raw.data, 'base64')
    const ratio = raw.dip.height / raw.dip.width
    for (const width of new Set([raw.size.width, Math.round(raw.dip.width * raw.scale), raw.dip.width])) {
      const height = data.length / 4 / width
      if (Number.isInteger(height) && Math.abs(height / width - ratio) < 0.05) return { data, width, height }
    }
    throw new Error(`wm: the capture of ${name} has no size that matches its bitmap: ${JSON.stringify({ bytes: data.length, dip: raw.dip, size: raw.size, scale: raw.scale })}`)
  }
  const images = shot.layers.map((layer) => decode(layer))
  const bottom = shot.layers[0]
  const scale = bottom === undefined || bottom.bounds.width === 0 ? 1 : images[0].width / bottom.bounds.width
  const width = Math.round(shot.size.width * scale)
  const height = Math.round(shot.size.height * scale)
  const out = Buffer.alloc(width * height * 4)
  for (const [index, layer] of shot.layers.entries()) {
    const image = images[index]
    const left = Math.round(layer.bounds.x * scale)
    const top = Math.round(layer.bounds.y * scale)
    for (let y = 0; y < image.height; y += 1) {
      for (let x = 0; x < image.width; x += 1) {
        const tx = left + x
        const ty = top + y
        if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue
        const from = (y * image.width + x) * 4
        const to = (ty * width + tx) * 4
        const rest = 1 - image.data[from + 3] / 255
        for (let channel = 0; channel < 4; channel += 1) out[to + channel] = Math.min(255, Math.round(image.data[from + channel] + out[to + channel] * rest))
      }
    }
  }
  const stride = width * 4 + 1
  const rows = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4
      const to = y * stride + 1 + x * 4
      const alpha = out[from + 3]
      const straight = (value) => (alpha === 0 ? 0 : Math.min(255, Math.round(value * 255 / alpha)))
      rows[to] = straight(out[from + 2])
      rows[to + 1] = straight(out[from + 1])
      rows[to + 2] = straight(out[from])
      rows[to + 3] = alpha
    }
  }
  const chunk = (type, body) => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(body.length, 0)
    head.write(type, 4, 'ascii')
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0)
    return Buffer.concat([head, body, sum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
  return { png, width, height }
}
