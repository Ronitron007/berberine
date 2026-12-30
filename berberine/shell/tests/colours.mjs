import { readColour } from '../src/skin/colour.ts'

export { apart, ratio } from '../src/skin/colour.ts'

export function resolve(value, vars, seen = []) {
  const text = value.trim()
  const ref = /^var\((--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(text)
  if (ref !== null) {
    if (seen.includes(ref[1])) throw new Error(`a var() loop: ${[...seen, ref[1]].join(' -> ')}`)
    if (vars[ref[1]] !== undefined) return resolve(vars[ref[1]], vars, [...seen, ref[1]])
    if (ref[2] !== undefined) return resolve(ref[2], vars, seen)
    throw new Error(`${ref[1]} has no berberine value (${[...seen, ref[1]].join(' -> ')})`)
  }
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*(.+)\)$/.exec(text)
  if (mix === null) return readColour(text)
  const a = resolve(mix[1], vars, seen)
  const b = resolve(mix[3], vars, seen)
  const p = Number(mix[2]) / 100
  const alpha = a[3] * p + b[3] * (1 - p)
  return [...[0, 1, 2].map((at) => alpha === 0 ? 0 : (a[at] * a[3] * p + b[at] * b[3] * (1 - p)) / alpha), alpha]
}
