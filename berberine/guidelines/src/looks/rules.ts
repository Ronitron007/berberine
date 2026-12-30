import type { Box, ControlFact, Facts, PlateFact, TextFact } from './measure.ts'

export interface Fault { rule: string; what: string }
export interface Seen extends Facts { behind: string[] }
export interface LookRule { id: string; name: string; guidelines: string[]; says: string; page?: boolean; faults: (facts: Seen) => string[] }

const TARGET = 24
const SMALLEST_TEXT = 11
const LARGE_TEXT = 24
const LARGE_BOLD_TEXT = 18.66
const BOLD = 700
const MARGIN = 16
const MOST_SIZES = 5
const MOST_WEIGHTS = 3
const CONTROL_GAP = 8
const LONGEST_LINE = 75
const PASSAGE_LINES = 3
const PASSAGE_LEADING = 1.35
const SLOWEST = 200
const MOST_OUTLINES = 2
const CORNER_SLACK = 2
const SMALLEST_CORNER = 4
const SPACES = [2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48]
const LARGEST_SPACE = 48
const ROUNDING = 0.25

const widthOf = (box: Box): number => box.right - box.left
const heightOf = (box: Box): number => box.bottom - box.top
const round = (value: number): number => Math.round(value * 10) / 10
const crosses = (oneFrom: number, oneTo: number, otherFrom: number, otherTo: number): boolean => Math.min(oneTo, otherTo) - Math.max(oneFrom, otherFrom) > 4
const quoted = (text: TextFact): string => `"${text.text}"`
const inside = (facts: Seen, box: Box): boolean => box.right > 0 && box.left < facts.window.width && box.bottom > 0 && box.top < facts.window.height

function luminance(color: string): number {
  const [red, green, blue] = color.split(',').slice(0, 3).map((part) => {
    const share = Number(part) / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function over(front: string, back: string): string {
  const [front4, back3] = [front.split(',').map(Number), back.split(',').map(Number)]
  const share = (front4[3] ?? 255) / 255
  return [0, 1, 2].map((at) => (front4[at] as number) * share + (back3[at] as number) * (1 - share)).join(',')
}

export function contrast(front: string, back: string): number {
  const [one, other] = [luminance(over(front, back)), luminance(back)]
  return (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05)
}

const holds = (outer: Box, inner: Box): boolean => outer.left <= inner.left + 1 && outer.top <= inner.top + 1 && outer.right >= inner.right - 1 && outer.bottom >= inner.bottom - 1
const partOf = ({ name }: { name: string }): string => name.split(' ')[0] ?? name
const isClear = (color: string): boolean => color === '' || color.split(',')[3] === '0'
const isStacked = (a: Box, b: Box): boolean => Math.abs(a.left - b.left) < 1 && Math.abs(a.right - b.right) < 1

function* pairs(controls: ControlFact[]): Generator<[ControlFact, ControlFact, number]> {
  for (const [at, one] of controls.entries()) {
    for (const other of controls.slice(at + 1)) {
      if (one.layer !== other.layer) continue
      const [a, b] = [one.box, other.box]
      if (crosses(a.top, a.bottom, b.top, b.bottom)) yield [one, other, Math.max(b.left - a.right, a.left - b.right)]
      else if (crosses(a.left, a.right, b.left, b.right) && !(isStacked(a, b) && partOf(one) === partOf(other))) yield [one, other, Math.max(b.top - a.bottom, a.top - b.bottom)]
    }
  }
}

function wrongCorner(plate: PlateFact, outer: PlateFact): string | undefined {
  const gaps = [
    [plate.box.left - outer.box.left, plate.box.top - outer.box.top], [outer.box.right - plate.box.right, plate.box.top - outer.box.top],
    [outer.box.right - plate.box.right, outer.box.bottom - plate.box.bottom], [plate.box.left - outer.box.left, outer.box.bottom - plate.box.bottom],
  ] as const
  for (const [at, [across, down]] of gaps.entries()) {
    const [radius, own] = [outer.corners[at] as number, plate.corners[at] as number]
    const gap = (across + down) / 2
    if (radius < SMALLEST_CORNER || across < -0.5 || down < -0.5 || Math.abs(across - down) > 2 || gap >= radius) continue
    const right = radius - gap
    if (own > right + CORNER_SLACK && own > SMALLEST_CORNER || own < right - CORNER_SLACK) return `${plate.name} has a corner of ${round(own)}, ${round(gap)} inside a corner of ${round(radius)}: ${round(right)} fits`
  }
  return undefined
}

const starters = (facts: Seen): Array<{ name: string; box: Box; on: string }> => {
  const plateUnder = (box: Box): string => partOf(facts.plates.findLast((plate) => holds(plate.box, box)) ?? { name: '' })
  const things = [...facts.texts.filter((text) => text.starts && text.seen).map((text) => ({ name: quoted(text), box: text.box, on: plateUnder(text.box) })), ...facts.plates.filter((plate) => plate.starts && plate.inside === -1).map(({ name, box }) => ({ name, box, on: '' }))]
  return things.filter(({ box }) => inside(facts, box) && !things.some((other) => other.box !== box && other.box.right <= box.left + 0.5 && crosses(other.box.top, other.box.bottom, box.top, box.bottom)))
}

export const LOOK_RULES: LookRule[] = [
  {
    id: 'target-size', name: 'Click area', guidelines: ['both.pointer-target-size'], says: 'Each control can be clicked in an area of at least 24 by 24 points.',
    faults: ({ controls }) => controls.filter((control) => !control.off && !control.inText && (control.reach.width < TARGET || control.reach.height < TARGET)).map((control) => `${control.name} takes clicks in ${control.reach.width} by ${control.reach.height}`),
  },
  {
    id: 'text-contrast', name: 'Text contrast', guidelines: ['both.text-contrast-minimum'], says: 'Text has a contrast of 4.5 to 1, or 3 to 1 when it is large.',
    faults: (facts) => facts.texts.flatMap((text, at) => {
      const back = facts.behind[at]
      if (back === undefined || back === '' || text.off || !text.seen || !inside(facts, text.box)) return []
      const ratio = contrast(text.color, back)
      const enough = text.size >= LARGE_TEXT || (text.size >= LARGE_BOLD_TEXT && text.weight >= BOLD) ? 3 : 4.5
      return ratio < enough - 0.05 ? [`${quoted(text)} has ${round(ratio)} to 1`] : []
    }),
  },
  {
    id: 'text-size', name: 'Smallest text', guidelines: ['both.base-text-size'], says: 'No text is smaller than 11 points.',
    faults: ({ texts }) => texts.filter((text) => text.size < SMALLEST_TEXT).map((text) => `${quoted(text)} is ${round(text.size)}`),
  },
  {
    id: 'few-sizes', name: 'Few text sizes', guidelines: ['both.weight-size-colour-hierarchy', 'm3.type-few-sizes'], says: 'One window has at most five text sizes and three weights.', page: true,
    faults: ({ texts }) => {
      const [sizes, weights] = [new Set(texts.map((text) => round(text.size))), new Set(texts.map((text) => text.weight))]
      return [...(sizes.size > MOST_SIZES ? [`${sizes.size} sizes: ${[...sizes].sort((a, b) => a - b).join(', ')}`] : []), ...(weights.size > MOST_WEIGHTS ? [`${weights.size} weights: ${[...weights].join(', ')}`] : [])]
    },
  },
  {
    id: 'window-margin', name: 'Window margin', guidelines: ['both.window-margin-sixteen'], says: 'Text keeps 16 points to the window edge.', page: true,
    faults: (facts) => facts.texts.filter((text) => text.seen && inside(facts, text.box) && (text.box.left < MARGIN - 0.5 || text.box.right > facts.window.width - MARGIN + 0.5)).map((text) => `${quoted(text)} is ${round(Math.min(text.box.left, facts.window.width - text.box.right))} from the edge`),
  },
  {
    id: 'corner-in-corner', name: 'Corner in corner', guidelines: ['both.nested-corners-concentric'], says: 'An inner corner is the outer corner minus the space between them.',
    faults: ({ plates }) => plates.flatMap((plate) => {
      const outer = plates[plate.inside]
      const wrong = outer === undefined || outer.clips ? undefined : wrongCorner(plate, outer)
      return wrong === undefined ? [] : [wrong]
    }),
  },
  {
    id: 'one-main-button', name: 'One main button', guidelines: ['both.one-prominent-button'], says: 'One window has at most one button in the accent colour.', page: true,
    faults: (facts) => {
      if (isClear(facts.accent)) return []
      const main = facts.controls.filter((control) => !control.off && ['button', 'a'].includes(control.kind) && control.fill === facts.accent && inside(facts, control.box) && widthOf(control.box) > TARGET)
      return main.length > 1 ? [`${main.length} main buttons: ${main.map((control) => control.name).join(', ')}`] : []
    },
  },
  {
    id: 'outlines', name: 'No box in a box in a box', guidelines: ['both.no-nested-boxes'], says: 'At most two outlined or raised boxes sit inside each other.',
    faults: ({ plates }) => plates.filter((plate) => (plate.line || plate.shadow) && plate.levels > MOST_OUTLINES).map((plate) => `${plate.name} is outline ${plate.levels} from outside`),
  },
  {
    id: 'cut-text', name: 'Cut text', guidelines: ['both.truncate-last-resort'], says: 'Cut text shows its full words in a tooltip.',
    faults: ({ texts }) => texts.filter((text) => text.cut && !text.told).map((text) => `${quoted(text)} is cut with no way to read it`),
  },
  {
    id: 'control-gap', name: 'Space between controls', guidelines: ['both.space-between-targets'], says: 'Two separate controls have 8 points between them.',
    faults: ({ controls }) => [...pairs(controls.filter((control) => !control.inText && control.kind !== 'textarea'))].filter(([one, other, gap]) => !(one.group !== -1 && one.group === other.group) && gap >= 0 && gap < CONTROL_GAP - 0.5).map(([one, other, gap]) => `${one.name} and ${other.name} are ${round(gap)} apart`),
  },
  {
    id: 'same-height', name: 'Same height in a row', guidelines: ['both.same-size-in-set'], says: 'Buttons side by side have the same height.',
    faults: ({ controls }) => {
      const buttons = controls.filter((control) => control.kind === 'button' && !control.inText && heightOf(control.box) <= 48)
      return [...pairs(buttons)].filter(([one, other, gap]) => partOf(one) === partOf(other) && gap >= 0 && gap <= 12 && crosses(one.box.top, one.box.bottom, other.box.top, other.box.bottom) && Math.abs(heightOf(one.box) - heightOf(other.box)) > 0.5)
        .map(([one, other]) => `${one.name} is ${round(heightOf(one.box))} high beside ${other.name} with ${round(heightOf(other.box))}`)
    },
  },
  {
    id: 'almost-aligned', name: 'Almost aligned', guidelines: ['both.align-to-scan'], says: 'Left edges are the same or clearly different, never 1 to 3 points off.',
    faults: (facts) => {
      const edges = starters(facts).sort((one, other) => one.box.left - other.box.left)
      return edges.slice(1).flatMap((edge, at) => {
        const before = edges.slice(0, at + 1).findLast(({ on }) => on === edge.on)
        const step = before === undefined ? 0 : edge.box.left - before.box.left
        return before !== undefined && step > 0.75 && step < 3.5 ? [`${edge.name} starts ${round(step)} right of ${before.name}`] : []
      })
    },
  },
  {
    id: 'line-height', name: 'Room between lines', guidelines: ['both.line-height-long-text'], says: 'A passage of three or more lines has a line height of at least 1.35.',
    faults: ({ texts }) => texts.filter((text) => text.lines >= PASSAGE_LINES && text.lineHeight / text.size < PASSAGE_LEADING).map((text) => `${quoted(text)} has ${round(text.lineHeight / text.size)}`),
  },
  {
    id: 'line-length', name: 'Line length', guidelines: ['both.limit-line-length'], says: 'A line of running text has at most 75 characters.',
    faults: ({ texts }) => texts.filter((text) => text.lines > 1 && widthOf(text.box) / (text.size * 0.48) > LONGEST_LINE).map((text) => `${quoted(text)} has about ${Math.round(widthOf(text.box) / (text.size * 0.48))} characters in a line`),
  },
  {
    id: 'one-space-scale', name: 'One scale of spaces', guidelines: ['m3.spacing-base-eight'], says: 'Each padding and gap is 2, 4, 6, 8, 12, 16, 20, 24, 32, 40 or 48 points.',
    faults: ({ spaces }) => {
      const off = Map.groupBy(spaces.filter(({ size }) => size <= LARGEST_SPACE && !SPACES.some((space) => Math.abs(space - size) < ROUNDING)), ({ size }) => round(size))
      return [...off].map(([size, places]) => `${size} points in ${[...new Set(places.map((place) => partOf(place)))].slice(0, 3).join(', ')}`)
    },
  },
  {
    id: 'no-sideways', name: 'No scroll to the side', guidelines: ['both.layout-by-window-width'], says: 'Nothing is wider than the window.',
    faults: ({ window }) => window.scrollWidth > window.width + 0.5 ? [`the page is ${window.scrollWidth} wide in a window of ${window.width}`] : [],
  },
  {
    id: 'fast-controls', name: 'Fast controls', guidelines: ['both.short-animations'], says: 'A control changes its look in at most 200 ms.',
    faults: ({ controls }) => controls.filter((control) => control.slowest > SLOWEST).map((control) => `${control.name} takes ${control.slowest} ms`),
  },
]

export function look(facts: Seen, wholePage: boolean): Fault[] {
  return LOOK_RULES.filter((rule) => wholePage || rule.page !== true).flatMap((rule) => [...new Set(rule.faults(facts))].map((what) => ({ rule: rule.id, what })))
}

export interface Loudness { outlines: number; shadows: number; sizes: number; corners: number }
export function loudness({ plates, texts }: Facts): Loudness {
  return {
    outlines: plates.filter((plate) => plate.line).length, shadows: plates.filter((plate) => plate.shadow).length,
    sizes: new Set(texts.map((text) => round(text.size))).size, corners: new Set(plates.map((plate) => round(Math.max(...plate.corners)))).size,
  }
}
