import { apart, type Colour, fade, luminance, over, ratio, readColour } from './colour.ts'
import { type Change, type Looks, type Material, MATERIAL_NAMES, MATERIALS, mutedOf, type Palette, POPUPS, recipesOf, type Ref, type Role, seesThrough, type State, STATES, type Surface, type Tone, type ToneKey, TONES } from './contract.ts'

export const MODES = ['light', 'dark'] as const
export type Mode = (typeof MODES)[number]
export interface Measure { path: string[], what: string, score: number, least: number }
export type WholeSurface = Surface & Record<{ [Name in Material]: (typeof MATERIALS)[Name]['of'] extends undefined ? Name : never }[Material], Looks>
interface Ground { colour: Colour, ink: Ref }

const TEXT = 4.5
const MARK = 3
const ROW = 1.09
const APART = 0.07
const CHANGE = 0.03

const PAIRS: { least: number, front: Role[], back: Role[] }[] = [
  { least: TEXT, front: ['text', 'muted'], back: ['page', 'card', 'control', 'popover', 'well', 'fill', 'chosen'] },
  { least: TEXT, front: ['text'], back: ['hover'] },
  { least: TEXT, front: ['error', 'success', 'warning'], back: ['page', 'card', 'popover'] },
  { least: TEXT, front: ['error', 'muted'], back: ['errorNote'] },
  { least: TEXT, front: ['success', 'muted'], back: ['successFill'] },
  { least: TEXT, front: ['warning', 'muted'], back: ['warningFill'] },
  { least: TEXT, front: ['onAccent'], back: ['accent'] },
  { least: TEXT, front: ['onError'], back: ['errorFill'] },
  { least: MARK, front: ['focus'], back: ['page', 'card', 'popover', 'well'] },
]

const DIFFERENT: { roles: Role[], where: string, least?: number }[] = [
  { roles: ['accent', 'success', 'errorFill', 'muted'], where: 'the series of a chart' },
  { roles: ['text', 'success', 'warning', 'error'], where: 'the dots of a state' },
  { roles: ['accent', 'warning'], where: 'a warning beside the main Button' },
  { roles: ['warningFill', 'chosen'], where: 'a warning beside a chosen item', least: CHANGE },
]

export function* colourMeasures(palette: Palette, mode: Mode): Generator<Measure> {
  const colour = (role: Role) => readColour(palette[role])
  for (const { least, front, back } of PAIRS) {
    for (const role of front) for (const ground of back) yield { path: ['colours', mode, role], what: `the contrast on ${ground}`, score: ratio(colour(role), colour(ground)), least }
  }
  for (const { roles, where, least = APART } of DIFFERENT) {
    for (const [at, role] of roles.entries()) for (const other of roles.slice(at + 1)) yield { path: ['colours', mode, other], what: `the distance from ${role}, which shows in ${where},`, score: apart(colour(role), colour(other)), least }
  }
}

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
  const inkOn = ({ ink = 'inherit' }: Change, ground: Ground) => ink === 'inherit' ? ground.ink : ink
  const visible = (front: Colour, back: Colour) => apart(over(front, back), back) >= CHANGE
  const depth = (recipe: Change, under: Colour) => {
    const { shadow = [], sheen, shift = [0, 0], line: edge = 'none', lineWidth = 0, lineStyle, lineSides } = recipe
    const body = fill(recipe, under)
    return JSON.stringify([
      shadow.map(({ colour: of, ...place }) => ({ ...place, of: colour(of) })).filter(({ of, x, y, blur, spread, inset }) => visible(of, inset ? body : under) && (x !== 0 || y !== 0 || blur > 0 || spread > 0)),
      sheen?.stops.some((stop) => visible(colour(stop.colour), body)) === true ? { ...sheen, stops: sheen.stops.map((stop) => ({ at: stop.at, of: visible(colour(stop.colour), body) ? colour(stop.colour) : null })) } : null,
      shift, lineWidth > 0 && [body, under].some((back) => visible(colour(edge), back)) ? [lineStyle, lineSides] : null,
    ])
  }
  return {
    fill,
    faintest: (ink: Ref, recipe: Change, under: Colour) => Math.min(...fills(recipe, under).map((ground) => ratio(over(colour(ink), ground), ground))),
    inkOn,
    change: (from: Change, to: Change, ground: Ground) => depth(from, ground.colour) !== depth(to, ground.colour) ? 1 : Math.max(
      apart(fill(from, ground.colour), fill(to, ground.colour)),
      apart(line(from, ground.colour), line(to, ground.colour)),
      apart(over(colour(inkOn(from, ground)), ground.colour), over(colour(inkOn(to, ground)), ground.colour)),
    ),
    sees: (recipe: Change, under: Colour) => Math.max(ratio(fill(recipe, under), under), ratio(line(recipe, under), under)),
    shows: (recipe: Change, under: Colour) => depth({}, under) !== depth({ ...recipe, lineWidth: 0 }, under) ? 1 : Math.max(apart(fill(recipe, under), under), apart(line(recipe, under), under)),
  }
}

const NO_TEXT: readonly Material[] = ['track', 'check', 'thumb', 'knob', 'handle', 'meter']
const BY_ITS_TRACK: readonly Material[] = ['thumb', 'knob']
const PLAIN = ['raised', 'note'] as const satisfies Material[]
const MUST_SHOW = ['hover', 'chosen'] as const satisfies State[]

type Worn = Partial<Record<State, Change>> & { rest: Change }
const wear = (name: Material, looks: Looks) => Object.fromEntries(recipesOf(name, looks)) as Worn

export function* surfaceMeasures(surface: WholeSurface, palette: Palette, mode: Mode): Generator<Measure> {
  const { fill, change, sees, shows, faintest, inkOn } = painter(palette)
  const at = (material: Material, state: State) => ['surface', material, state]
  const own = (material: Material): Worn | undefined => surface[material] === undefined ? undefined : wear(material, surface[material])
  const given = MATERIAL_NAMES.flatMap((material) => { const looks = own(material); return looks === undefined ? [] : [{ material, looks }] })
  const card: Ground = { colour: readColour(palette.card), ink: 'text' }
  const page = readColour(palette.page)
  const groundOf = (recipe: Change): Ground => ({ colour: fill(recipe, card.colour), ink: recipe.ink === undefined || recipe.ink === 'inherit' ? card.ink : recipe.ink })
  const popups = POPUPS.flatMap((material) => { const looks = own(material); return looks === undefined ? [] : [{ material, ground: groundOf(looks.rest) }] })
  const boxes = popups.filter(({ material }) => material !== 'tip').map(({ ground }) => ground)
  const bar = wear('bar', surface.bar)
  const track = wear('track', surface.track)
  const mark = own('check') ?? track
  const markName = surface.check === undefined ? 'track' : 'check'
  const grounds: Partial<Record<Material, Ground[]>> = {
    flat: [card, ...boxes, groundOf(bar.rest), groundOf(bar.scrolled ?? bar.rest)],
    choice: [groundOf(track.rest)],
  }
  const groundsOf = (material: Material) => grounds[material] ?? [card]

  for (const { material, looks } of given) {
    const { tones } = MATERIALS[material]
    const recipes = STATES.flatMap((state) => looks[state] === undefined ? [] : [[state, looks[state]] as const])
    for (const tone of NO_TEXT.includes(material) ? [] : tones) {
      const { faintest, inkOn } = painter(palette, tone)
      const which = tones.length > 1 ? ` of the tone ${tone}` : ''
      const least = (recipe: Change, inkFor: (ink: Ref) => Ref) => Math.min(...groundsOf(material).map((ground) => faintest(inkFor(inkOn(recipe, ground)), recipe, ground.colour)))
      for (const [state, recipe] of recipes) {
        yield { path: at(material, state), what: `the contrast of the text${which} in the ${mode} mode`, score: least(recipe, (ink) => ink), least: TEXT }
        yield { path: at(material, state), what: `the contrast of the muted text${which} in the ${mode} mode`, score: least(recipe, mutedOf), least: TEXT }
      }
    }
    for (const state of MUST_SHOW) {
      const recipe = looks[state]
      if (recipe === undefined || BY_ITS_TRACK.includes(material)) continue
      yield { path: at(material, state), what: `the change from the look at rest in the ${mode} mode`, score: Math.min(...groundsOf(material).map((ground) => change(looks.rest, recipe, ground))), least: CHANGE }
    }
  }
  for (const material of PLAIN) {
    const { rest } = wear(material, surface[material])
    yield { path: at(material, 'rest'), what: `the distance of a plain one from the card or the popup below it in the ${mode} mode`, score: Math.min(...[card, ...boxes].map(({ colour }) => shows(rest, colour))), least: CHANGE }
  }
  for (const [material, looks] of [['well', wear('well', surface.well)], [markName, mark]] as const) for (const state of STATES) {
    const recipe = looks[state]
    if (recipe !== undefined) yield { path: at(material, state), what: `the contrast of its line or fill on a card in the ${mode} mode`, score: sees(recipe, card.colour), least: MARK }
  }
  const { chosen: on = mark.rest } = mark
  yield { path: at(markName, 'chosen'), what: `the contrast of the tick of a Checkbox in the ${mode} mode`, score: faintest(inkOn(on, card), on, card.colour), least: MARK }
  const thumbOf = (finer: 'knob' | 'handle') => ({ material: surface[finer] === undefined ? 'thumb' as const : finer, thumb: own(finer) ?? wear('thumb', surface.thumb) })
  for (const [name, finer, groove, state] of [['a Slider', 'handle', track, 'rest'], ['a Switch', 'knob', mark, 'rest'], ['a Switch', 'knob', mark, 'chosen']] as const) {
    const { material, thumb } = thumbOf(finer)
    yield { path: at(material, state), what: `the contrast of its line or fill on the track of ${name} in the ${mode} mode`, score: sees(thumb[state] ?? thumb.rest, fill(groove[state] ?? groove.rest, card.colour)), least: MARK }
  }
  const groove = fill(track.rest, card.colour)
  yield { path: at('meter', 'rest'), what: `the distance from the fill of the track in the ${mode} mode`, score: apart(fill(wear('meter', surface.meter).rest, groove), groove), least: APART }
  const row = wear('flat', surface.flat).hover
  if (row !== undefined) yield { path: at('flat', 'hover'), what: `the contrast of its fill on a popup in the ${mode} mode`, score: Math.min(...boxes.map(({ colour }) => ratio(fill(row, colour), colour))), least: ROW }
  if (mode === 'dark') {
    const ground = Math.max(luminance(fill(wear('plate', surface.plate).rest, page)), luminance(page))
    for (const { material, ground: popup } of popups) yield { path: at(material, 'rest'), what: 'the light of a popup against the light of the page and the card below it in the dark mode', score: (luminance(popup.colour) + 0.05) / (ground + 0.05), least: 1 }
  }
  const over = [{ path: at('bar', 'scrolled'), recipe: bar.scrolled ?? bar.rest }, ...POPUPS.flatMap((material) => { const looks = own(material); return looks === undefined ? [] : [{ path: at(material, 'rest'), recipe: looks.rest }] })]
  for (const { path, recipe } of over) {
    if (!seesThrough(recipe)) continue
    const ink = inkOn(recipe, card)
    for (const [what, of, least] of [['text', ink, TEXT], ['muted text', mutedOf(ink), MARK]] as const) {
      yield { path, what: `the contrast of its ${what} while text shows through it in the ${mode} mode`, score: faintest(of, recipe, readColour(palette.text)), least }
    }
  }
}
