import { apart, type Colour, fade, luminance, over, ratio, readColour } from './colour.ts'
import { type Change, type Looks, type Material, MATERIAL_NAMES, MATERIALS, mutedOf, type Palette, recipesOf, type Ref, type Role, ROLE_NAMES, ROLES, type Skin, skinSchema, type State, STATES, type Tone, type ToneKey, TONES } from './contract.ts'
import { look, tokens } from './today.js'

const MODES = ['light', 'dark'] as const
type Mode = (typeof MODES)[number]
type Look = Pick<Skin, 'colours' | 'surface'>
interface Measure { path: string[], what: string, score: number, least: number }

const TEXT = 4.5
const MARK = 3
const ROW = 1.09
const APART = 0.07
const CHANGE = 0.03

const paletteOf = (mode: Mode) => Object.fromEntries(ROLE_NAMES.map((role) => [role, tokens[mode][ROLES[role].sets[0]]])) as Palette
const TODAY = { colours: { light: paletteOf('light'), dark: paletteOf('dark') }, surface: skinSchema.parse(look).surface as Record<Material, Looks> }

const PAIRS: { least: number, front: Role[], back: Role[] }[] = [
  { least: TEXT, front: ['text', 'muted'], back: ['page', 'card', 'popover', 'well', 'fill'] },
  { least: TEXT, front: ['text'], back: ['hover'] },
  { least: TEXT, front: ['error', 'success', 'warning'], back: ['page', 'card', 'popover'] },
  { least: TEXT, front: ['success', 'muted'], back: ['successFill'] },
  { least: TEXT, front: ['warning', 'muted'], back: ['warningFill'] },
  { least: TEXT, front: ['onAccent'], back: ['accent'] },
  { least: TEXT, front: ['onError'], back: ['errorFill'] },
  { least: MARK, front: ['focus'], back: ['page', 'card', 'popover', 'well'] },
]

const DIFFERENT: { roles: Role[], where: string }[] = [
  { roles: ['accent', 'success', 'errorFill', 'muted'], where: 'the series of a chart' },
  { roles: ['text', 'success', 'warning', 'error'], where: 'the dots of a state' },
  { roles: ['accent', 'warning'], where: 'a warning beside the main Button' },
]

function* colourMeasures(palette: Palette, mode: Mode): Generator<Measure> {
  const colour = (role: Role) => readColour(palette[role])
  for (const { least, front, back } of PAIRS) {
    for (const role of front) for (const ground of back) yield { path: ['colours', mode, role], what: `the contrast on ${ground}`, score: ratio(colour(role), colour(ground)), least }
  }
  for (const { roles, where } of DIFFERENT) {
    for (const [at, role] of roles.entries()) for (const other of roles.slice(at + 1)) yield { path: ['colours', mode, other], what: `the distance from ${role}, which shows in ${where},`, score: apart(colour(role), colour(other)), least: APART }
  }
}

const NO_TEXT: readonly Material[] = ['track', 'thumb', 'meter']
const FIELDS = ['well', 'track'] as const satisfies Material[]
const BY_ITS_TRACK: readonly Material[] = ['thumb']
const MUST_SHOW = ['hover', 'chosen'] as const satisfies State[]

function painter(palette: Palette, tone: Tone = 'neutral') {
  const colour = (ref: Ref): Colour => {
    if (ref === 'none') return readColour('transparent')
    if (ref === 'inherit') return colour('text')
    const [name = '', strength = '100'] = ref.split('/')
    const full = name.startsWith('tone.') ? colour(TONES[tone][name.slice('tone.'.length) as ToneKey]) : readColour(palette[name as Role])
    return fade(full, Number(strength) / 100)
  }
  const fill = (recipe: Change, under: Colour) => over(colour(recipe.fill ?? 'none'), under)
  const fills = (recipe: Change, under: Colour) => [fill(recipe, under), ...(recipe.sheen?.stops ?? []).map((stop) => over(colour(stop.colour), fill(recipe, under)))]
  const line = (recipe: Change, under: Colour) => over(colour((recipe.lineWidth ?? 0) > 0 ? recipe.line ?? 'none' : 'none'), under)
  const faintest = (ink: Ref, recipe: Change, under: Colour) => Math.min(...fills(recipe, under).map((ground) => ratio(over(colour(ink), ground), ground)))
  const depth = ({ shadow = [], sheen, blur = 0, shift = [0, 0], lineStyle, lineSides, lineWidth = 0 }: Change) => JSON.stringify([
    shadow.map(({ colour: of, ...place }) => ({ ...place, of: colour(of) })).filter(({ of, x, y, blur: soft, spread }) => of[3] > 0 && [x, y, soft, spread].some((value) => value !== 0)),
    sheen === null || sheen === undefined ? null : { ...sheen, stops: sheen.stops.map((stop) => ({ at: stop.at, of: colour(stop.colour) })) },
    blur, shift, lineWidth > 0 ? [lineStyle, lineSides] : null,
  ])
  const change = (from: Change, to: Change, under: Colour) => depth(from) !== depth(to) ? 1 : Math.max(
    apart(fill(from, under), fill(to, under)),
    apart(line(from, under), line(to, under)),
    apart(over(colour(from.ink ?? 'inherit'), under), over(colour(to.ink ?? 'inherit'), under)),
  )
  return { fill, line, faintest, change, sees: (recipe: Change, under: Colour) => Math.max(ratio(fill(recipe, under), under), ratio(line(recipe, under), under)) }
}

function* surfaceMeasures(surface: Record<Material, Looks>, palette: Palette, mode: Mode): Generator<Measure> {
  const looks = Object.fromEntries(MATERIAL_NAMES.map((name) => [name, Object.fromEntries(recipesOf(name, surface[name]))])) as Record<Material, { rest: Change } & Partial<Record<State, Change>>>
  const { fill, change, sees } = painter(palette)
  const at = (material: Material, state: State) => ['surface', material, state]
  const card = readColour(palette.card)
  const page = readColour(palette.page)
  const popup = fill(looks.overlay.rest, card)
  const grooves = Object.fromEntries(STATES.map((state) => [state, fill(looks.track[state] ?? looks.track.rest, card)])) as Record<State, Colour>
  const grounds = (material: Material) => material === 'flat' ? [card, popup] : material === 'choice' ? [grooves.rest] : [card]

  for (const material of MATERIAL_NAMES) {
    const recipes = STATES.flatMap((state) => looks[material][state] === undefined ? [] : [[state, looks[material][state]] as const])
    if (!NO_TEXT.includes(material)) {
      const { tones } = MATERIALS[material]
      for (const tone of tones) {
        const { faintest } = painter(palette, tone)
        const which = tones.length > 1 ? ` of the tone ${tone}` : ''
        for (const [state, recipe] of recipes) for (const [name, ink] of [['text', recipe.ink ?? 'inherit'], ['muted text', mutedOf(recipe.ink ?? 'inherit')]] as const) {
          yield { path: at(material, state), what: `the contrast of the ${name}${which} in the ${mode} mode`, score: Math.min(...grounds(material).map((under) => faintest(ink, recipe, under))), least: TEXT }
        }
      }
    }
    for (const state of MUST_SHOW) {
      const recipe = looks[material][state]
      if (recipe === undefined || BY_ITS_TRACK.includes(material)) continue
      yield { path: at(material, state), what: `the change from the look at rest in the ${mode} mode`, score: Math.min(...grounds(material).map((under) => change(looks[material].rest, recipe, under))), least: CHANGE }
    }
  }
  for (const material of FIELDS) for (const state of STATES) {
    const recipe = looks[material][state]
    if (recipe !== undefined) yield { path: at(material, state), what: `the contrast of its line or fill on a card in the ${mode} mode`, score: sees(recipe, card), least: MARK }
  }
  for (const state of STATES) {
    const recipe = looks.thumb[state]
    if (recipe !== undefined) yield { path: at('thumb', state), what: `the contrast of its line or fill on the track in the ${mode} mode`, score: sees(recipe, grooves[state]), least: MARK }
  }
  yield { path: at('meter', 'rest'), what: `the distance from the fill of the track in the ${mode} mode`, score: apart(fill(looks.meter.rest, grooves.rest), grooves.rest), least: APART }
  yield { path: at('flat', 'hover'), what: `the contrast of its fill on a popup in the ${mode} mode`, score: ratio(fill(looks.flat.hover ?? looks.flat.rest, popup), popup), least: ROW }
  if (mode === 'dark') yield { path: at('overlay', 'rest'), what: 'the light of a popup against the light of the page and the card below it in the dark mode', score: (luminance(popup) + 0.05) / (Math.max(luminance(fill(looks.plate.rest, page)), luminance(page)) + 0.05), least: 1 }
}

const keyOf = ({ path, what }: Measure) => `${path.join('.')} ${what}`
const shown = (score: number) => String(Math.floor(score * 100) / 100)

export function faultsOf({ colours, surface }: Look): string[] {
  const worn = { colours: colours ?? TODAY.colours, surface: { ...TODAY.surface, ...surface } as Record<Material, Looks> }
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
