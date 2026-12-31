import { z } from 'zod'
import { iconSize, type Range, size } from './sizes.ts'
import type { TextStyle } from './text.ts'

const GRID = 24
const FAINTEST_LINE = 0.75
const SIZES = { tiny: [10, 16], small: [12, 18], normal: [14, 24], large: [16, 32], huge: [20, 48] } as const satisfies Record<string, Range>
const NAMES = ['tiny', 'small', 'normal', 'large', 'huge'] as const
export const OWN = { line: 2, sizes: { tiny: 12, small: 14, normal: 16, large: 20, huge: 24 } } as const
const ENDS = { round: 'stroke-linecap: round; stroke-linejoin: round', square: 'stroke-linecap: square; stroke-linejoin: miter' } as const

const lineAt = (line: number, icon: number) => line * icon / GRID
const tidy = (value: number) => String(Math.round(value * 100) / 100)

export const icons = z.strictObject({
  line: size(1.25, 3).default(OWN.line),
  ends: z.enum(['round', 'square'], 'write round or square').default('round'),
  sizes: z.strictObject({ tiny: iconSize(SIZES.tiny), small: iconSize(SIZES.small), normal: iconSize(SIZES.normal), large: iconSize(SIZES.large), huge: iconSize(SIZES.huge) }).optional(),
}).superRefine(({ line, sizes = OWN.sizes }, context) => {
  if (lineAt(line, sizes.tiny) < FAINTEST_LINE) context.addIssue({ code: 'custom', path: ['line'], message: `the line of an icon of ${String(sizes.tiny)} fades away. Write ${tidy(Math.ceil(FAINTEST_LINE * GRID / sizes.tiny * 4) / 4)} or more` })
  for (const [at, name] of NAMES.entries()) {
    const below = NAMES[at - 1]
    if (below !== undefined && sizes[name] < sizes[below]) context.addIssue({ code: 'custom', path: ['sizes', name], message: `${name} can not be smaller than ${below} (${String(sizes[below])})` })
  }
})
export type Icons = z.output<typeof icons>

const STEM = { 400: 0.09, 800: 0.165 } as const
const stemOf = (weight: number) => STEM[400] + (STEM[800] - STEM[400]) * (weight - 400) / 400
const BESIDE_TEXT = [0.5, 1.6] as const

export function besideText({ line, sizes = OWN.sizes }: Icons, { size: letters, weight }: Pick<TextStyle, 'size'> & { weight: number }): string | undefined {
  const stem = letters * stemOf(weight)
  const [least, most] = BESIDE_TEXT.map((share) => share * stem * GRID / sizes.normal) as [number, number]
  if (line < least) return `an icon is too thin beside the words of a Button. Write ${tidy(Math.ceil(least * 4) / 4)} or more for letters of ${String(letters)} with the weight ${String(weight)}`
  if (line > most) return `an icon is too thick beside the words of a Button. Write ${tidy(Math.floor(most * 4) / 4)} or less for letters of ${String(letters)} with the weight ${String(weight)}`
  return undefined
}

export const iconRule = ({ line, ends }: Icons, scope: string) => `${scope} .lucide[stroke-width="${String(OWN.line)}"] { stroke-width: ${String(line)}; ${ENDS[ends]} }`
