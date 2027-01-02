import { z } from 'zod'
import { size } from './sizes.ts'

const along = size(0, 1)
const across = size(-0.5, 1.6)
const curve = z.tuple([along, across, along, across], 'write a curve as four numbers, such as [0.2, 0, 0, 1]')
const step = (most: number) => z.strictObject({ time: size(0, most), curve })
const fade = z.strictObject({ kind: z.literal('fade') })
const slide = z.strictObject({ kind: z.literal('slide'), by: size(2, 12) })
const entry = z.discriminatedUnion('kind', [
  fade,
  slide,
  z.strictObject({ kind: z.literal('grow'), from: size(0.8, 0.98) }),
], 'write { "kind": "fade" }, { "kind": "slide", "by": 8 }, or { "kind": "grow", "from": 0.95 }')
const arrival = z.discriminatedUnion('kind', [fade, slide], 'write { "kind": "fade" } or { "kind": "slide", "by": 8 }')
const inside = z.tuple([along, along, along, along], 'write a curve as four numbers from 0 to 1, because a bar that runs past its value tells a wrong number')

const BENDS = 0.05
const POINTS = Array.from({ length: 19 }, (_, at) => (at + 1) / 20)
function bend([x1, y1, x2, y2]: z.output<typeof curve>): number {
  const along = (one: number, two: number, t: number) => 3 * (1 - t) ** 2 * t * one + 3 * (1 - t) * t ** 2 * two + t ** 3
  return Math.max(...POINTS.map((t) => Math.abs(along(y1, y2, t) - along(x1, x2, t))))
}

export const motion = z.strictObject({
  control: step(300),
  panel: step(400).extend({ entry }),
  leave: step(300),
  arrive: step(400).extend({ entry: arrival }).optional(),
  chart: step(800).extend({ curve: inside }).optional(),
}).superRefine((steps, context) => {
  for (const [name, given] of Object.entries(steps)) {
    if (given !== undefined && given.time > 0 && bend(given.curve) < BENDS) context.addIssue({ code: 'custom', path: [name, 'curve'], message: 'a thing that moves at one speed looks like a machine part. Bend the curve, such as [0.2, 0, 0, 1], or write the time 0' })
  }
})
export type Motion = z.output<typeof motion>
export type Curve = Motion['control']['curve']
