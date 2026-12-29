export function resolve(value, vars, seen = []) {
  const text = value.trim()
  if (text === 'transparent') return [0, 0, 0, 0]
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(text)
  if (hex !== null) return [...[0, 2, 4].map((at) => parseInt(hex[1].slice(at, at + 2), 16)), hex[2] === undefined ? 1 : parseInt(hex[2], 16) / 255]
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(text)
  if (rgba !== null) return rgba.slice(1).map(Number)
  const ref = /^var\((--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(text)
  if (ref !== null) {
    if (seen.includes(ref[1])) throw new Error(`a var() loop: ${[...seen, ref[1]].join(' -> ')}`)
    if (vars[ref[1]] !== undefined) return resolve(vars[ref[1]], vars, [...seen, ref[1]])
    if (ref[2] !== undefined) return resolve(ref[2], vars, seen)
    throw new Error(`${ref[1]} has no berberine value (${[...seen, ref[1]].join(' -> ')})`)
  }
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*(.+)\)$/.exec(text)
  if (mix !== null) {
    const a = resolve(mix[1], vars, seen)
    const b = resolve(mix[3], vars, seen)
    const p = Number(mix[2]) / 100
    const alpha = a[3] * p + b[3] * (1 - p)
    return [...[0, 1, 2].map((at) => alpha === 0 ? 0 : (a[at] * a[3] * p + b[at] * b[3] * (1 - p)) / alpha), alpha]
  }
  throw new Error(`can not read the colour ${text}`)
}

export const over = (front, back) => [...[0, 1, 2].map((at) => front[at] * front[3] + back[at] * (1 - front[3])), 1]

function luminance(rgb) {
  const [r, g, b] = rgb.slice(0, 3).map((channel) => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return Math.round((hi + 0.05) / (lo + 0.05) * 100) / 100
}
