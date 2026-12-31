import { z } from 'zod'
import { type Range, size } from './sizes.ts'

interface Own { size: number, line?: number, strong?: boolean }
interface About { about: string, font: 'text' | 'title', bounds: { size: Range, line?: Range }, own: Own, smallest?: number }
const reads = (about: string, bounds: About['bounds'], own: Own): About => ({ about, font: 'text', bounds, own })
const leads = (about: string, bounds: About['bounds'], own: Own): About => ({ about, font: 'title', bounds, own: { ...own, strong: true } })

export const SMALL_INITIALS = 5 / 6

export const TEXTS = {
  title: leads('the title of a box: Card, StatusCard, Dialog, Empty', { size: [12, 24], line: [14, 32] }, { size: 14, line: 20 }),
  heading: reads('a small title in a box: Alert, Message, the month of a DatePicker', { size: [11, 17], line: [14, 24] }, { size: 12, line: 16, strong: true }),
  body: reads('the text that a person reads, and the text of the page itself', { size: [12, 18], line: [16, 28] }, { size: 14, line: 20 }),
  caption: reads('a quiet line beside the body: the note of a List row, the label of a Stat, a Tooltip', { size: [10, 15], line: [12, 22] }, { size: 12, line: 16 }),
  label: reads('the label, the help, and the error of a field', { size: [10, 14], line: [12, 20] }, { size: 11 }),
  field: reads('the value in a field, and the options of its list', { size: [12, 17], line: [14, 22] }, { size: 14, line: 20 }),
  control: reads('the words on a Button, and the head of a Collapsible', { size: [12, 17], line: [14, 22] }, { size: 14, line: 20, strong: true }),
  controlSmall: reads('the words on a small Button, a tab, a Toggle, and a chip', { size: [11, 14], line: [12, 18] }, { size: 12, line: 16, strong: true }),
  tag: reads('a Badge', { size: [10, 12], line: [12, 16] }, { size: 11, line: 16, strong: true }),
  number: leads('the number of a Stat', { size: [18, 36], line: [20, 44] }, { size: 24, line: 32 }),
  numberLarge: leads('the number of a large Stat', { size: [24, 52], line: [28, 64] }, { size: 36, line: 40 }),
  numberHero: leads('the number of the biggest Stat', { size: [36, 80], line: [40, 96] }, { size: 60, line: 75 }),
  axis: reads('the words and the numbers of a chart, and the names beside a Heatmap', { size: [10, 13], line: [12, 18] }, { size: 12, line: 16 }),
  initials: { ...reads('the letters in an Avatar', { size: [12, 15] }, { size: 12, strong: true }), smallest: SMALL_INITIALS },
} satisfies Record<string, About>
export type TextName = keyof typeof TEXTS
export const TEXT_NAMES = Object.keys(TEXTS) as TextName[]
export const textClass = (name: TextName) => `brne-text-${name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`

const RATIO_STEPS = 10_000
export const ratioOf = (line: number, size: number) => String(Math.ceil(line / size * RATIO_STEPS) / RATIO_STEPS)

interface Exception { size?: number | 'inherit', line?: string, weight?: number, spacing?: number, font?: 'title' }
export const EXCEPTIONS = {
  card: { size: 'inherit', line: ratioOf(13, 13) },
  status: { line: ratioOf(11, 8) },
  dialog: { font: 'title' },
  empty: { weight: 500 },
  alert: { weight: 500, spacing: -0.025 },
  tip: { size: 11, line: ratioOf(16, 11) },
  hint: { line: ratioOf(16, 11) },
  option: { size: 12, line: ratioOf(16, 12) },
  chip: { size: 11, line: 'inherit' },
  heat: { size: 10, line: '0.75rem' },
  key: { size: 10, line: 'inherit' },
} satisfies Record<string, Exception>

const LONG: readonly TextName[] = ['body', 'caption', 'field']
const SMALL = 11
const HEAVY = 700
const tooHeavy = (name: TextName, size: number, weight: number) => {
  const { smallest = 1 }: About = TEXTS[name]
  return size * smallest <= SMALL && weight > HEAVY
}
const THIN_FROM = 20
const PLAIN_WEIGHT = 400
const RISING: readonly (readonly [smaller: TextName, bigger: TextName])[] = [['body', 'title'], ['caption', 'body'], ['label', 'body'], ['axis', 'body'], ['controlSmall', 'control'], ['number', 'numberLarge'], ['numberLarge', 'numberHero']]
const LIGHTEST = { text: 400, title: 200 } as const

const styleOf = ({ font, bounds }: About) => z.strictObject({
  size: size(...bounds.size),
  line: bounds.line === undefined ? z.never('these letters stand alone, so they have no line').optional() : size(...bounds.line),
  weight: size(LIGHTEST[font], 800).optional(),
  spacing: size(-0.05, 0.12).optional(),
})
export type TextStyle = z.output<ReturnType<typeof styleOf>>

export const styles = z.strictObject(Object.fromEntries(TEXT_NAMES.map((name) => [name, styleOf(TEXTS[name]).optional()])) as Record<TextName, z.ZodOptional<ReturnType<typeof styleOf>>>).superRefine((given, context) => {
  for (const name of TEXT_NAMES) {
    const style = given[name]
    if (style?.line === undefined) continue
    const least = style.size * (LONG.includes(name) ? 1.2 : 1)
    if (style.line < least) context.addIssue({ code: 'custom', path: [name, 'line'], message: `the lines are too near to each other. Write ${String(Math.ceil(least))} or more for a size of ${String(style.size)}` })
  }
  for (const name of TEXT_NAMES) {
    const { size, weight } = given[name] ?? {}
    if (size === undefined || weight === undefined) continue
    if (tooHeavy(name, size, weight)) context.addIssue({ code: 'custom', path: [name, 'weight'], message: `the holes of small letters fill up. Write ${String(HEAVY)} or less for a size of ${String(size)}` })
    if (size < THIN_FROM && weight < PLAIN_WEIGHT) context.addIssue({ code: 'custom', path: [name, 'weight'], message: `thin small letters fade away. Write ${String(PLAIN_WEIGHT)} or more for a size below ${String(THIN_FROM)}` })
  }
  for (const [smaller, bigger] of RISING) {
    if (given[smaller] === undefined && given[bigger] === undefined) continue
    const [low, high] = [smaller, bigger].map((name) => given[name]?.size ?? TEXTS[name].own.size) as [number, number]
    if (low > high) context.addIssue({ code: 'custom', path: [given[bigger] === undefined ? smaller : bigger, 'size'], message: `${bigger} (${String(high)}) can not be smaller than ${smaller} (${String(low)}). Give both` })
  }
})

export function crowdedBy(strong: number, given: z.output<typeof styles> = {}): string | undefined {
  const name = TEXT_NAMES.find((one) => {
    const own: Own = TEXTS[one].own
    return own.strong === true && given[one]?.weight === undefined && tooHeavy(one, given[one]?.size ?? own.size, strong)
  })
  return name && `the holes of small letters fill up in the text style ${name}, which takes this weight. Write ${String(HEAVY)} or less, or give that style a weight of its own`
}

const TWO_WIDE_LETTERS = 1.7
const SMALL_AVATAR = { size: 24, line: 1 }
interface Avatars { density: number, sizes?: { avatar?: { sm?: number | undefined } | undefined } | undefined }
export function initialsIn(letters: number, { density, sizes }: Avatars = { density: 1 }): string | undefined {
  const avatar = sizes?.avatar?.sm ?? SMALL_AVATAR.size * density
  const most = (avatar - 2 * SMALL_AVATAR.line) / TWO_WIDE_LETTERS / SMALL_INITIALS
  return letters <= most ? undefined : `two wide letters do not fit in a small Avatar of ${String(avatar)}. Write ${String(Math.floor(most))} or less, or a bigger shape.sizes.avatar.sm`
}
