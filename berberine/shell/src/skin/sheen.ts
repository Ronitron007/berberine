import { between, type Colour } from './colour.ts'

export interface Stop { at: number, colour: Colour }
export interface Sheen { angle: number, every?: number | undefined, stops: readonly Stop[] }
export interface DrawnSheen { shades: readonly Colour[], patches: readonly Colour[], pattern: readonly Colour[], at: (x: number, y: number) => Colour }

const STEPS = 8
const PATCH = 8
export interface Box { across: number, down: number }
export const BOX: Box = { across: 96, down: 32 }
export const NARROW: Box = { across: 24, down: 24 }

const CLEAR: Colour = [0, 0, 0, 0]
const upTo = (count: number) => Array.from({ length: count }, (_, at) => at)

export function average(colours: readonly Colour[]): Colour {
  const [red, green, blue, alpha] = colours.reduce(([r, g, b, a], [red, green, blue, own]) => [r + red * own, g + green * own, b + blue * own, a + own] as const, CLEAR)
  return alpha === 0 ? CLEAR : [red / alpha, green / alpha, blue / alpha, alpha / colours.length]
}

function placed(stops: readonly Stop[]): Stop[] {
  let farthest = 0
  return stops.map(({ at, colour }) => { farthest = Math.max(farthest, at); return { at: farthest, colour } })
}

function shadesOf(stops: readonly Stop[]): Colour[] {
  return stops.flatMap(({ at, colour }, index) => {
    const before = stops[index - 1]
    return before === undefined || before.at === at ? [colour] : [...upTo(STEPS - 1).map((step) => between(before.colour, colour, (step + 1) / STEPS)), colour]
  })
}

function colourAlong(stops: readonly Stop[], place: number): Colour {
  const next = stops.findIndex(({ at }) => at > place)
  const [from, to] = next === -1 ? [stops.at(-1), undefined] : [stops[next - 1], stops[next]]
  if (from === undefined || to === undefined) return (from ?? to)?.colour ?? CLEAR
  return between(from.colour, to.colour, (place - from.at) / (to.at - from.at))
}

export function drawn({ angle, every, stops: given }: Sheen, box = BOX): DrawnSheen {
  const stops = placed(given)
  const [first = 0, last = 0] = [stops[0]?.at, stops.at(-1)?.at]
  const [across, down] = [Math.sin(angle * Math.PI / 180), -Math.cos(angle * Math.PI / 180)]
  const long = Math.abs(box.across * across) + Math.abs(box.down * down)
  const period = last - first
  const inPeriod = (place: number) => period === 0 ? last : first + (((place - first) % period) + period) % period
  const at = (x: number, y: number) => {
    const share = ((x - box.across / 2) * across + (y - box.down / 2) * down) / long + 0.5
    return colourAlong(stops, every === undefined ? share * 100 : inPeriod(share * long / every * 100))
  }
  const pattern = every === undefined ? [] : upTo(PATCH * 2).map((step) => colourAlong(stops, inPeriod((step + 0.5) / (PATCH * 2) * Math.min(period, long / every * 100))))
  const patch = (index: number) => {
    const [left, top] = [index % (box.across / PATCH) * PATCH, Math.floor(index / (box.across / PATCH)) * PATCH]
    return average(upTo(PATCH * PATCH).map((point) => at(left + point % PATCH + 0.5, top + Math.floor(point / PATCH) + 0.5)))
  }
  const fine = every !== undefined && every * period / 100 <= PATCH ? average(pattern) : undefined
  return { shades: shadesOf(stops), patches: upTo(box.across / PATCH * (box.down / PATCH)).map((index) => fine ?? patch(index)), pattern, at }
}
