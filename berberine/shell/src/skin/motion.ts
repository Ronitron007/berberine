import { z } from 'zod'
import { size } from './sizes.ts'

const along = size(0, 1)
const across = size(-0.5, 1.6)
const curve = z.tuple([along, across, along, across], 'write a curve as four numbers, such as [0.2, 0, 0, 1]')
const step = (most: number) => z.strictObject({ time: size(0, most), curve })
const entry = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fade') }),
  z.strictObject({ kind: z.literal('slide'), by: size(2, 24) }),
  z.strictObject({ kind: z.literal('grow'), from: size(0.8, 0.98) }),
], 'write { "kind": "fade" }, { "kind": "slide", "by": 8 }, or { "kind": "grow", "from": 0.95 }')

export const motion = z.strictObject({ control: step(300), panel: step(400).extend({ entry }), leave: step(300) })
export type Motion = z.output<typeof motion>
export type Curve = Motion['control']['curve']
