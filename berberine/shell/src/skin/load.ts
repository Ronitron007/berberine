import { type Palette, ROLE_NAMES, ROLES, type Skin, skinSchema } from './contract.ts'
import { colourMeasures, type Measure, type Mode, MODES, surfaceMeasures, type WholeSurface } from './measure.ts'
import { look, tokens } from './today.js'

const paletteOf = (mode: Mode) => Object.fromEntries(ROLE_NAMES.map((role) => [role, tokens[mode][ROLES[role].sets[0]]])) as Palette
const TODAY = { colours: { light: paletteOf('light'), dark: paletteOf('dark') }, surface: skinSchema.parse(look).surface as WholeSurface }

const keyOf = ({ path, what }: Measure) => `${path.join('.')} ${what}`
const shown = (score: number) => String(Math.floor(score * 100) / 100)

export function faultsOf({ colours, surface }: Pick<Skin, 'colours' | 'surface'>): string[] {
  const worn = { colours: colours ?? TODAY.colours, surface: { ...TODAY.surface, ...surface } }
  const against = (measure: (from: typeof TODAY) => Measure[]) => {
    const floors = new Map(colours === undefined ? measure(TODAY).map((one) => [keyOf(one), one.score]) : [])
    return measure(worn).filter((one) => one.score < Math.min(one.least, floors.get(keyOf(one)) ?? one.least)).map((one) => `${one.path.join('.')}: ${one.what} is ${shown(one.score)}. It must be ${String(one.least)} or more`)
  }
  const inColours = against((from) => MODES.flatMap((mode) => [...colourMeasures(from.colours[mode], mode)]))
  return inColours.length > 0 ? inColours : against((from) => MODES.flatMap((mode) => [...surfaceMeasures(from.surface, from.colours[mode], mode)]))
}

export function readSkin(data: unknown): Skin {
  const read = skinSchema.safeParse(data)
  if (!read.success) throw new Error(`skin: ${read.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`)
  const faults = faultsOf(read.data)
  if (faults.length > 0) throw new Error(`skin: ${faults.join('; ')}`)
  return read.data
}
