import type { z } from 'zod'
import { lookOf, MATERIAL_NAMES, MATERIALS, type Palette, ROLE_NAMES, ROLES, type Skin, skinSchema, type Surface } from './contract.ts'
import { roomFits, shownFits } from './fits.ts'
import { colourMeasures, type Measure, type Mode, MODES, surfaceMeasures, type WholeSurface } from './measure.ts'
import { look, tokens } from './today.js'

const paletteOf = (mode: Mode) => Object.fromEntries(ROLE_NAMES.map((role) => [role, tokens[mode][ROLES[role].sets[0]]])) as Palette
const TODAY = { colours: { light: paletteOf('light'), dark: paletteOf('dark') }, surface: skinSchema.parse(look).surface as WholeSurface }

const EACH_LOOK = { ...TODAY, surface: Object.fromEntries(MATERIAL_NAMES.map((name) => [name, lookOf(TODAY.surface, name)])) as WholeSurface }

function todayBelow(surface: Surface = {}): WholeSurface {
  const stays = MATERIAL_NAMES.filter((name) => { const { of } = MATERIALS[name]; return of === undefined || surface[of] === undefined })
  return Object.fromEntries(stays.map((name) => [name, TODAY.surface[name]])) as WholeSurface
}

const keyOf = ({ path, what }: Measure) => `${path.join('.')} ${what}`
const shown = (score: number) => String(Math.floor(score * 1000 + 1e-6) / 1000)

export function faultsOf({ colours, surface, shape, type }: Pick<Skin, 'colours' | 'surface' | 'shape' | 'type'>): string[] {
  const drawn = { sizes: shape?.sizes ?? {}, styles: type?.styles ?? {} }
  const worn = { colours: colours ?? TODAY.colours, surface: Object.assign(todayBelow(surface), surface) }
  const against = (measure: (from: typeof TODAY) => Measure[]) => {
    const floors = new Map(colours === undefined ? [EACH_LOOK, TODAY].flatMap(measure).map((one) => [keyOf(one), one.score]) : [])
    return measure(worn).filter((one) => !(one.score >= Math.min(one.least, floors.get(keyOf(one)) ?? one.least))).map((one) => `${one.path.join('.')}: ${one.what} is ${shown(one.score)}. It must be ${String(one.least)} or more`)
  }
  const inColours = against((from) => MODES.flatMap((mode) => [...colourMeasures(from.colours[mode], mode)]))
  return inColours.length > 0 ? inColours : against((from) => {
    const fit = { ...drawn, surface: from.surface }
    return [...MODES.flatMap((mode) => [...surfaceMeasures(from.surface, from.colours[mode], mode), ...shownFits(fit, from.colours[mode], mode)]), ...roomFits(fit)]
  })
}

const told = (issue: z.core.$ZodIssue) => issue.code === 'unrecognized_keys'
  ? issue.keys.map((key) => `${[...issue.path, key].join('.')}: this app does not know this field. Check the name, remove the field, or update the app`)
  : [`${issue.path.join('.')}: ${issue.message}`]

export function readSkin(data: unknown): Skin {
  const read = skinSchema.safeParse(data)
  if (!read.success) throw new Error(`skin: ${read.error.issues.flatMap(told).join('; ')}`)
  const faults = faultsOf(read.data)
  if (faults.length > 0) throw new Error(`skin: ${faults.join('; ')}`)
  return read.data
}
