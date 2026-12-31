export type Colour = readonly [red: number, green: number, blue: number, alpha: number]

const CLEAR: Colour = [0, 0, 0, 0]

export const fade = ([red, green, blue, alpha]: Colour, share: number): Colour => [red, green, blue, alpha * share]

export function readColour(value: string): Colour {
  const text = value.trim()
  if (text === 'transparent') return CLEAR
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i.exec(text)
  if (hex !== null) {
    const [red = 0, green = 0, blue = 0, alpha = 255] = hex.slice(1).filter((pair) => pair !== undefined).map((pair) => parseInt(pair, 16))
    return [red, green, blue, alpha / 255]
  }
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(text)
  if (rgba !== null) {
    const [red = 0, green = 0, blue = 0, alpha = 1] = rgba.slice(1).map(Number)
    return [red, green, blue, alpha]
  }
  const faded = /^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\)$/.exec(text)
  if (faded?.[1] !== undefined) return fade(readColour(faded[1]), Number(faded[2]) / 100)
  throw new Error(`can not read the colour ${text}`)
}

export function over([red, green, blue, alpha]: Colour, back: Colour): Colour {
  const mix = (front: number, behind: number) => front * alpha + behind * (1 - alpha)
  return [mix(red, back[0]), mix(green, back[1]), mix(blue, back[2]), 1]
}

export function between(one: Colour, two: Colour, share: number): Colour {
  const alpha = one[3] * (1 - share) + two[3] * share
  if (alpha === 0) return CLEAR
  const mix = (at: 0 | 1 | 2) => (one[at] * one[3] * (1 - share) + two[at] * two[3] * share) / alpha
  return [mix(0), mix(1), mix(2), alpha]
}

function linear(channel: number): number {
  const part = channel / 255
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
}

export const GLARE = 0.01

function oklab([red, green, blue]: Colour, glare = 0): readonly [number, number, number] {
  const lit = (channel: number) => (linear(channel) + glare) / (1 + glare)
  const [r, g, b] = [lit(red), lit(green), lit(blue)]
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b)
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b)
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b)
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]
}

export function apart(one: Colour, two: Colour, glare = 0): number {
  const [a, b] = [oklab(one, glare), oklab(two, glare)]
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

const HUES = { red: [-25, 50], orange: [35, 112], green: [95, 190] } as const

export function strengthOfHue(colour: Colour, name: keyof typeof HUES): number {
  const [from, to] = HUES[name]
  const [, green, yellow] = oklab(colour)
  const past = (Math.atan2(yellow, green) * 180 / Math.PI - from + 360) % 360
  return Math.hypot(green, yellow) * (past <= to - from ? 1 : -1)
}

export const luminance = ([red, green, blue]: Colour): number => 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)

export function ratio(one: Colour, two: Colour): number {
  const [a, b] = [luminance(one), luminance(two)]
  return Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 100) / 100
}
