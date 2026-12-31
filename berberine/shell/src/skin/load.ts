import type { z } from 'zod'
import { LAST_WAY, leftOut, nameOf, type Place, withLooks } from './left-out.ts'
import { lookOf, type Material, MATERIAL_NAMES, MATERIALS, type Palette, type ReadSkin, ROLE_NAMES, ROLES, type Skin, skinSchema, type Surface } from './contract.ts'
import { drawnIn, roomFits, shownFits } from './fits.ts'
import { colourMeasures, type Measure, type Mode, MODES, surfaceMeasures, type WholeSurface } from './measure.ts'
import { look, tokens } from './today.js'

const paletteOf = (mode: Mode) => Object.fromEntries(ROLE_NAMES.map((role) => [role, tokens[mode][ROLES[role].sets[0]]])) as Palette
type Worn = Pick<Skin, 'shape' | 'type'> & { colours: Record<Mode, Palette>, surface: WholeSurface }
const TODAY: Worn = { colours: { light: paletteOf('light'), dark: paletteOf('dark') }, surface: skinSchema.parse(look).surface as WholeSurface }

const EACH_LOOK: Worn = { ...TODAY, surface: Object.fromEntries(MATERIAL_NAMES.map((name) => [name, lookOf(TODAY.surface, name)])) as WholeSurface }

function todayBelow(surface: Surface = {}): WholeSurface {
  const stays = MATERIAL_NAMES.filter((name) => { const { of } = MATERIALS[name]; return of === undefined || surface[of] === undefined })
  return Object.fromEntries(stays.map((name) => [name, TODAY.surface[name]])) as WholeSurface
}

const keyOf = ({ path, what }: Measure) => `${path.join('.')} ${what}`
const shown = (score: number) => String(Math.floor(score * 1000 + 1e-6) / 1000)

export function faultsOf({ colours, surface, shape, type }: Pick<Skin, 'colours' | 'surface' | 'shape' | 'type'>, only: readonly Material[] = MATERIAL_NAMES): string[] {
  const worn = { colours: colours ?? TODAY.colours, surface: Object.assign(todayBelow(surface), surface), shape, type }
  const against = (measure: (from: Worn) => Measure[]) => {
    const floors = new Map(colours === undefined ? [EACH_LOOK, TODAY].flatMap(measure).map((one) => [keyOf(one), one.score]) : [])
    return measure(worn).filter((one) => !(one.score >= Math.min(one.least, floors.get(keyOf(one)) ?? one.least))).map((one) => `${one.path.join('.')}: ${one.what} is ${shown(one.score)}. It must be ${String(one.least)} or more`)
  }
  const inColours = against((from) => MODES.flatMap((mode) => [...colourMeasures(from.colours[mode], mode)]))
  return inColours.length > 0 ? inColours : against((from) => {
    const fit = { sizes: from.shape?.sizes ?? {}, styles: from.type?.styles ?? {}, density: from.shape?.density ?? 1, surface: from.surface }
    const drawn = { ...drawnIn(from), only }
    return [...MODES.flatMap((mode) => [...surfaceMeasures(from.surface, from.colours[mode], mode, drawn), ...shownFits(fit, from.colours[mode], mode)]), ...roomFits(fit)]
  })
}

const told = (issue: z.core.$ZodIssue) => issue.code === 'unrecognized_keys'
  ? issue.keys.map((key) => `${[...issue.path, key].join('.')}: this app does not know this field. Check the name, remove the field, or update the app`)
  : [`${issue.path.join('.')}: ${issue.message}`]

function refuse(faults: readonly string[]): never {
  throw new Error(`skin: ${faults.join('; ')}`)
}

function toChange(places: readonly Place[], faults: readonly string[], canChange: (place: Place) => boolean): readonly Place[] {
  const blamed = (path: string) => faults.some((fault) => fault.startsWith(path))
  const named = places.filter((place) => blamed(`${nameOf(place)}: `))
  const beside = places.filter((place) => canChange(place) && blamed(`surface.${place.material}.`) && !named.some(({ material }) => material === place.material))
  const picked = [...named, ...beside]
  return picked.length > 0 ? picked : places.filter(canChange)
}

function lookFor(skin: Skin & { surface: Surface }, places: readonly Place[]): Surface {
  const ways = new Map(places.map((place) => [nameOf(place), 0]))
  let changed: readonly Material[] | undefined
  for (;;) {
    const surface = withLooks(skin.surface, places, ways)
    const faults = faultsOf({ ...skin, surface }, changed)
    if (faults.length === 0) return surface
    const own = changed === undefined ? faultsOf(skin) : []
    if (own.length > 0) refuse(own)
    const again = toChange(places, faults, (place) => ways.get(nameOf(place)) !== LAST_WAY)
    if (again.length === 0) refuse(faults)
    const next = again.map(nameOf)
    const none = next.filter((name) => ways.get(name) === LAST_WAY)
    if (none.length > 0) refuse(none.map((name) => `${name}: the skin gives no look for this state, and berberine can not make one that a person sees. Write one`))
    for (const name of next) ways.set(name, (ways.get(name) ?? 0) + 1)
    changed = again.map(({ material }) => material)
  }
}

export function readSkin(data: unknown): ReadSkin {
  const read = skinSchema.safeParse(data)
  if (!read.success) return refuse(read.error.issues.flatMap(told))
  const { surface, ...skin } = read.data
  const places = leftOut(surface)
  if (surface !== undefined && places.length > 0) return { ...read.data, made: lookFor({ ...skin, surface }, places) }
  const faults = faultsOf(read.data)
  return faults.length > 0 ? refuse(faults) : read.data
}
