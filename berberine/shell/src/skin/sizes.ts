import { z } from 'zod'

export type Range = readonly [least: number, most: number]
export function size(least: number, most: number) {
  const message = `write a number from ${String(least)} to ${String(most)}`
  return z.number(message).min(least, message).max(most, message)
}
export const iconSize = (range: Range) => size(...range).refine(Number.isInteger, 'write a whole number, so that no edge of an icon is between two pixels')
const box = (height: Range, side: Range) => z.strictObject({ height: size(...height), side: size(...side) })

const inner = size(2, 12).optional()
const button = (height: Range, side: Range) => box(height, side).extend({ icon: iconSize([10, 32]).optional(), gap: size(2, 16).optional() })
const widest = size(160, 960).optional()

const SWITCH_MARK = 8
const BESIDE_AN_ICON = 2
const THICKEST_LINES = 6

export const sizes = z.strictObject({
  button: z.strictObject({ xs: button([24, 40], [6, 20]), sm: button([24, 44], [6, 24]), md: button([28, 56], [8, 32]), lg: button([32, 64], [8, 40]) }),
  field: box([28, 56], [6, 24]).extend({ most: widest, gap: inner }),
  chip: box([24, 36], [6, 20]).extend({ gap: inner }),
  badge: box([16, 32], [4, 16]).extend({ gap: inner }),
  tabs: box([32, 64], [6, 24]).extend({ gap: size(0, 12).optional(), most: widest, segment: size(2, 24).optional() }),
  checkbox: z.strictObject({ size: size(16, 28) }),
  switch: z.strictObject({ width: size(28, 64), height: size(16, 32), gap: size(0, 6), knob: z.strictObject({ off: size(SWITCH_MARK, 32), on: size(SWITCH_MARK, 32), pressed: size(SWITCH_MARK, 32) }).optional() }),
  slider: z.strictObject({ track: size(4, 16), thumb: z.strictObject({ width: size(4, 24), height: size(12, 44) }) }),
  progress: z.strictObject({ height: size(4, 16) }),
  row: box([28, 64], [6, 24]).extend({ start: size(0, 32).optional(), end: size(0, 32).optional(), corner: size(0, 28).optional(), outer: size(0, 28).optional(), gap: size(4, 24).optional(), trail: size(4, 24).optional(), lines: size(0, 8).optional() }),
  divider: z.strictObject({ thick: size(0, 4), inset: size(0, 64) }),
  option: box([24, 48], [6, 24]),
  card: z.strictObject({ side: size(8, 32), ends: size(8, 32), gap: size(4, 32) }),
  notice: z.strictObject({ side: size(8, 24), ends: size(4, 24), gap: size(4, 16) }),
  popup: z.strictObject({ width: size(200, 480), side: size(4, 32), ends: size(4, 32), bottom: size(4, 32).optional(), gap: size(0, 16) }),
  menu: z.strictObject({ least: size(0, 320), most: size(160, 640), side: size(0, 16) }),
  dialog: z.strictObject({ width: size(240, 640), side: size(12, 32), gap: size(8, 32), corner: size(0, 36).optional(), actions: size(4, 24).optional() }),
  tip: z.strictObject({ width: size(160, 400), side: size(4, 20).optional(), ends: size(2, 16).optional(), bottom: size(2, 16).optional(), gap: size(0, 16).optional(), bare: size(0, 16).optional() }),
  avatar: z.strictObject({ corner: size(0, 24), sm: size(20, 28).optional(), md: size(28, 40).optional(), lg: size(40, 64).optional() }),
  dot: z.strictObject({ size: size(6, 12), gap: size(4, 12) }),
  facts: z.strictObject({ across: size(8, 32), down: size(2, 16) }),
  stat: z.strictObject({ lines: size(0, 12), unit: size(2, 12) }),
  cell: z.strictObject({ size: size(12, 28), gap: size(0, 6) }),
  chart: z.strictObject({ corner: size(0, 12), mark: size(0, 5).optional() }),
  group: z.strictObject({ gap: size(0, 32) }),
  focus: z.strictObject({ width: size(2, 4), gap: size(1, 6) }),
  bar: z.strictObject({ side: size(5, 24), ends: size(5, 16) }),
  page: z.strictObject({ side: size(6, 32), width: size(480, 1600).optional(), gap: size(4, 32).optional() }),
}).partial().superRefine(({ button, switch: toggle, slider, menu }, context) => {
  const refuse = (path: string[], message: string) => { context.addIssue({ code: 'custom', path, message }) }
  const rising = button === undefined ? [] : (['xs', 'sm', 'md', 'lg'] as const).map((name) => ({ name, height: button[name].height }))
  for (const [at, { name, height }] of rising.entries()) {
    const below = rising[at - 1]
    if (below !== undefined && height < below.height) refuse(['button', name, 'height'], `${name} can not be lower than ${below.name} (${String(below.height)})`)
  }
  if (toggle !== undefined) {
    const thumb = toggle.height - 2 * toggle.gap - THICKEST_LINES
    if (thumb < SWITCH_MARK) refuse(['switch', 'gap'], `the gap leaves a thumb of ${String(thumb)}. Write a smaller gap or a bigger height, so that the thumb is ${String(SWITCH_MARK)} or more inside the thickest line`)
    const room = toggle.height - 2 * toggle.gap
    for (const [state, width] of Object.entries(toggle.knob ?? {})) {
      if (width > room) refuse(['switch', 'knob', state], `the Switch has room for a knob of ${String(room)} or less`)
    }
    if (toggle.width < toggle.height + SWITCH_MARK) refuse(['switch', 'width'], `write ${String(toggle.height + SWITCH_MARK)} or more, so that a person sees the thumb move`)
  }
  for (const name of ['xs', 'sm', 'md', 'lg'] as const) {
    const { height, icon = 0 } = button?.[name] ?? { height: 0 }
    if (icon > 0 && icon > height - 2 * BESIDE_AN_ICON) refuse(['button', name, 'icon'], `write ${String(height - 2 * BESIDE_AN_ICON)} or less, so that the icon has room in a height of ${String(height)}`)
  }
  if (menu !== undefined && menu.least > menu.most) refuse(['menu', 'least'], `the least width can not be more than the most (${String(menu.most)})`)
  if (slider !== undefined && slider.thumb.height < slider.track) refuse(['slider', 'thumb', 'height'], `the thumb can not be lower than the track (${String(slider.track)})`)
})

export function lengths(of: object, path: string): [name: string, value: string][] {
  return Object.entries(of).flatMap(([name, value]: [string, unknown]) => {
    const place = `${path}-${name}`
    return typeof value === 'object' && value !== null ? lengths(value, place) : value === undefined ? [] : [[place, `${String(value)}px`]]
  })
}

export type Sizes = z.output<typeof sizes>
