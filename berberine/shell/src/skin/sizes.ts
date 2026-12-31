import { z } from 'zod'

export type Range = readonly [least: number, most: number]
export function size(least: number, most: number) {
  const message = `write a number from ${String(least)} to ${String(most)}`
  return z.number(message).min(least, message).max(most, message)
}
const box = (height: Range, side: Range) => z.strictObject({ height: size(...height), side: size(...side) })

const SWITCH_MARK = 8
const THICKEST_LINES = 6

export const sizes = z.strictObject({
  button: z.strictObject({ xs: box([24, 40], [6, 20]), sm: box([24, 44], [6, 24]), md: box([28, 56], [8, 32]), lg: box([32, 64], [8, 40]) }),
  field: box([28, 56], [6, 24]),
  chip: box([24, 36], [6, 20]),
  tabs: box([32, 48], [6, 24]),
  checkbox: z.strictObject({ size: size(16, 28) }),
  switch: z.strictObject({ width: size(28, 64), height: size(16, 32), gap: size(0, 6) }),
  slider: z.strictObject({ track: size(4, 16), thumb: z.strictObject({ width: size(4, 24), height: size(12, 24) }) }),
  progress: z.strictObject({ height: size(4, 16) }),
  row: box([28, 64], [6, 24]),
  option: box([24, 44], [6, 24]),
  card: z.strictObject({ side: size(8, 32), ends: size(8, 32), gap: size(4, 32) }),
  notice: z.strictObject({ side: size(8, 24), ends: size(4, 24), gap: size(4, 16) }),
  dialog: z.strictObject({ width: size(240, 640), side: size(12, 32), gap: size(8, 32) }),
  tip: z.strictObject({ width: size(160, 400) }),
  group: z.strictObject({ gap: size(4, 16) }),
  focus: z.strictObject({ width: size(2, 4), gap: size(1, 6) }),
  bar: z.strictObject({ side: size(5, 24), ends: size(5, 16) }),
  page: z.strictObject({ side: size(6, 32), width: size(480, 1600).optional() }),
}).partial().superRefine(({ button, switch: toggle, slider }, context) => {
  const refuse = (path: string[], message: string) => { context.addIssue({ code: 'custom', path, message }) }
  const rising = button === undefined ? [] : (['xs', 'sm', 'md', 'lg'] as const).map((name) => ({ name, height: button[name].height }))
  for (const [at, { name, height }] of rising.entries()) {
    const below = rising[at - 1]
    if (below !== undefined && height < below.height) refuse(['button', name, 'height'], `${name} can not be lower than ${below.name} (${String(below.height)})`)
  }
  if (toggle !== undefined) {
    const thumb = toggle.height - 2 * toggle.gap - THICKEST_LINES
    if (thumb < SWITCH_MARK) refuse(['switch', 'gap'], `the gap leaves a thumb of ${String(thumb)}. Write a smaller gap or a bigger height, so that the thumb is ${String(SWITCH_MARK)} or more inside the thickest line`)
    if (toggle.width < toggle.height + SWITCH_MARK) refuse(['switch', 'width'], `write ${String(toggle.height + SWITCH_MARK)} or more, so that a person sees the thumb move`)
  }
  if (slider !== undefined && slider.thumb.height < slider.track) refuse(['slider', 'thumb', 'height'], `the thumb can not be lower than the track (${String(slider.track)})`)
})

export function lengths(of: object, path: string): [name: string, value: string][] {
  return Object.entries(of).flatMap(([name, value]: [string, unknown]) => {
    const place = `${path}-${name}`
    return typeof value === 'object' && value !== null ? lengths(value, place) : value === undefined ? [] : [[place, `${String(value)}px`]]
  })
}
