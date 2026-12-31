import { apart, between, type Colour, fade, GLARE, luminance, over, ratio, readColour, strengthOfHue } from './colour.ts'
import { average, type Box, BOX, drawn, type DrawnSheen, NARROW } from './sheen.ts'
import { buildsOn, BY_ITS_TRACK, type Change, FADE, HALF, isChosen, laidOf, type Looks, marksInItsInk, type Material, MATERIAL_NAMES, MATERIALS, type Moment, momentOf, mutedOf, type Palette, POPUPS, recipesOf, type Ref, type Role, seesThrough, type State, STATES, type Surface, type Tone, type ToneKey, TONES, toneShareOf } from './contract.ts'

export const MODES = ['light', 'dark'] as const
export type Mode = (typeof MODES)[number]
export interface Measure { path: string[], what: string, score: number, least: number }
export type WholeSurface = Surface & Record<{ [Name in Material]: (typeof MATERIALS)[Name]['of'] extends undefined ? Name : never }[Material], Looks>
export interface Ground { colour: Colour, ink: Ref }
export interface Room { side: number, ends: number, sideHoldsTheLine?: boolean }
export interface Drawn { text: Partial<Record<Material, Room>>, icon: Partial<Record<Material, Room>>, focus: { width: number, gap: number } }

const TEXT = 4.5
const MARK = 3
const ROW = 1.09
const ROW_ON_A_SHEEN = 1.05
const APART = 0.07
export const CHANGE = 0.03
const HELPS_TO_READ = 0.012
const MESSAGE = 0.028
const BOX_SHOWS = 0.02
const QUIETER = 1.2
const RED = 0.07
const HUE = 0.04
const SAFE_HUES = [['success', 'green'], ['warning', 'orange']] as const
const OTHER_HUE = -0.03
const DIMS = 0.2
const LOUD = 0.1
const LOUDER_BODY = 0.3
const FAINT_TEXT = 1.5
const FADES_ENOUGH = 70

const PAIRS: { least: number, front: Role[], back: Role[] }[] = [
  { least: TEXT, front: ['text', 'muted'], back: ['page', 'card', 'control', 'popover', 'well', 'fill', 'chosen'] },
  { least: TEXT, front: ['text'], back: ['hover'] },
  { least: TEXT, front: ['error', 'success', 'warning', 'info', 'link'], back: ['page', 'card', 'popover'] },
  { least: TEXT, front: ['info', 'muted'], back: ['infoFill'] },
  { least: TEXT, front: ['error', 'muted'], back: ['errorNote'] },
  { least: TEXT, front: ['success', 'muted'], back: ['successFill'] },
  { least: TEXT, front: ['warning', 'muted'], back: ['warningFill'] },
  { least: TEXT, front: ['onAccent'], back: ['accent'] },
  { least: TEXT, front: ['onError'], back: ['errorFill'] },
  { least: MARK, front: ['focus'], back: ['page', 'card', 'popover', 'well'] },
]

const SERIES = ['series1', 'series2', 'series3', 'series4', 'series5'] as const satisfies Role[]
const DIFFERENT: { roles: Role[], where: string, least?: number }[] = [
  { roles: [...SERIES], where: 'the series of a chart' },
  { roles: ['info', 'success', 'warning', 'error'], where: 'the dots of a state' },
  { roles: ['accent', 'warning'], where: 'a warning beside the main Button' },
  { roles: ['accent', 'success'], where: 'a success beside the main Button' },
  { roles: ['warningFill', 'chosen'], where: 'a warning beside a chosen item', least: CHANGE },
]

export function* colourMeasures(palette: Palette, mode: Mode): Generator<Measure> {
  const colour = (role: Role) => readColour(palette[role])
  for (const { least, front, back } of PAIRS) {
    for (const role of front) for (const ground of back) yield { path: ['colours', mode, role], what: `the contrast on ${ground}`, score: ratio(colour(role), colour(ground)), least }
  }
  for (const { roles: all, where, least = APART } of DIFFERENT) {
    const roles = all.filter((role) => role !== 'series3' || palette.series3 !== palette.accentPressed)
    for (const [at, role] of roles.entries()) for (const other of roles.slice(at + 1)) yield { path: ['colours', mode, other], what: `the distance from ${role}, which shows in ${where},`, score: apart(colour(role), colour(other)), least }
  }
  const against = (role: Role, ground: Colour) => ratio(over(colour(role), ground), ground)
  const strongerThan = (role: Role, ground: Role) => against('text', colour(ground)) / against(role, colour(ground))
  for (const ground of ['page', 'card', 'popover'] as const) yield { path: ['colours', mode, 'muted'], what: `the strength of the text compared with muted on ${ground}`, score: strongerThan('muted', ground), least: QUIETER }
  for (const ground of ['page', 'card'] as const) yield { path: ['colours', mode, 'divider'], what: `the strength of the text compared with a divider on ${ground}`, score: strongerThan('divider', ground), least: 1 }
  const [text, page] = [colour('text'), colour('page')]
  yield { path: ['colours', mode, 'veil'], what: 'the share of the page that it takes away', score: 1 - apart(over(colour('veil'), text), over(colour('veil'), page)) / apart(text, page), least: DIMS }
  const reds = (fill: Role, ink: Role) => {
    const [body, letters] = [strengthOfHue(colour(fill), 'red'), strengthOfHue(colour(ink), 'red')]
    return apart(colour(fill), colour('card')) < CHANGE ? letters : body < OTHER_HUE ? body : Math.max(body, letters)
  }
  for (const [role, ink, where] of [['error', 'error', 'error text'], ['errorFill', 'onError', 'a danger Button'], ['errorNote', 'error', 'an error message']] as const) yield { path: ['colours', mode, role], what: `the strength of the red of ${where}`, score: reds(role, ink), least: RED }
  for (const [role, hue] of SAFE_HUES) yield { path: ['colours', mode, role], what: `the strength of the ${hue} of its text`, score: strengthOfHue(colour(role), hue), least: HUE }
}

const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const
const EDGES = SIDES.flatMap(([x, y]) => [0.5, 2.5, 6.5].map((away) => [x, y, away] as const))
const AWAY = Array.from({ length: 72 }, (_, at) => at + 0.5)
const FAINT_SHADE = 0.01
const DOUBLE_NEEDS = 3
const FROM_THE_EDGE: Room = { side: 8, ends: 8 }
const LINE_LEFT = { solid: 1, double: 2 / 3, dashed: 3 / 5, dotted: 1 / 2 } as const
export const linesAbove = ({ lineWidth = 0, lineSides = 'all' }: Change) => lineWidth * (lineSides === 'facing' ? 1 : 2)
const covered = (gap: number, blur: number) => blur === 0 ? Number(gap < 0) : 1 / (1 + Math.exp(3.4 * gap / blur))
const farthest = (from: readonly Colour[], to: readonly Colour[], glare = 0) => Math.max(...to.map((one, at) => apart(one, from[at] ?? one, glare)))
const sumOf = (parts: readonly number[]) => parts.reduce((sum, one) => sum + one, 0)
const rootMean = (of: readonly number[]) => Math.sqrt(sumOf(of.map((one) => one * one)) / Math.max(of.length, 1))

function paints(palette: Palette, tone: Tone) {
  const [sheens, narrow] = [new Map<Change['sheen'], DrawnSheen>(), new Map<Change['sheen'], DrawnSheen>()]
  const mixed = (ref: Ref): Colour => {
    if (ref === 'none') return readColour('transparent')
    if (ref === 'inherit') return colour('text')
    const laid = laidOf(ref)
    if (laid !== undefined) return between(colour(laid.below), colour(laid.top), laid.share / 100)
    const [name = '', strength = '100'] = ref.split('/')
    const full = name.startsWith('tone.') ? colour(TONES[tone][name.slice('tone.'.length) as ToneKey]) : readColour(palette[name as Role])
    return fade(full, Number(strength) / 100)
  }
  const known = new Map<Ref, Colour>()
  const colour = (ref: Ref): Colour => {
    const one = known.get(ref) ?? mixed(ref)
    known.set(ref, one)
    return one
  }
  const sheenOf = ({ sheen = null }: Change, box = BOX) => {
    if (sheen === null) return undefined
    const all = box === NARROW ? narrow : sheens
    const one = all.get(sheen) ?? drawn({ ...sheen, stops: sheen.stops.map((stop) => ({ at: stop.at, colour: colour(stop.colour) })) }, box)
    all.set(sheen, one)
    return one
  }
  return { colour, sheenOf }
}

export function painter(palette: Palette, tone: Tone = 'neutral', boxes: readonly Box[] = [BOX]) {
  const { colour, sheenOf } = paints(palette, tone)
  const fill = (recipe: Change, under: Colour) => over(colour(recipe.fill ?? 'none'), under)
  const seen = (recipe: Change, under: Colour) => { const body = fill(recipe, under); return sheenOf(recipe)?.shades.map((shade) => over(shade, body)) ?? [body] }
  const line = (recipe: Change, under: Colour) => over(colour((recipe.lineWidth ?? 0) > 0 ? recipe.line ?? 'none' : 'none'), under)
  const edge = (recipe: Change, under: Colour) => {
    const { lineWidth = 0, lineStyle = 'solid', line: of = 'none' } = recipe
    const left = lineWidth === 0 ? 0 : lineStyle === 'double' && lineWidth < DOUBLE_NEEDS ? 1 : LINE_LEFT[lineStyle]
    return over(fade(colour(of), left), fill(recipe, under))
  }
  const edges = (recipe: Change, under: Colour) => (['bottom', 'facing', 'other'] as const).map((side) => [side, 'all'].includes(recipe.lineSides ?? 'all') ? edge(recipe, under) : fill(recipe, under))
  const inkOn = ({ ink = 'inherit', fill: own = 'none' }: Change, ground: Ground) => ink === 'inherit' ? ground.ink : ink === 'muted' && own === 'none' ? mutedOf(ground.ink) : ink
  const shadeAt = (shadow: Change['shadow'], inside: boolean, [x, y, away]: readonly [number, number, number], ground: Colour) => (shadow ?? []).filter(({ inset }) => inset === inside).reduceRight((back, one) => {
    const moved = one.x * x + one.y * y
    return over(fade(colour(one.colour), covered(away - one.spread + (inside ? moved : -moved), one.blur)), back)
  }, ground)
  const behindText = (recipe: Change, under: Colour, room: Room) => seen(recipe, under).flatMap((body) => [body, ...(recipe.shadow?.some(({ inset }) => inset) === true ? SIDES.map(([x, y]) => shadeAt(recipe.shadow, true, [x, y, (x === 0 ? room.ends : room.side) - (x === 0 || room.sideHoldsTheLine === true ? linesAbove(recipe) / 2 : 0)], body)) : [])])
  const shadesAt = (shadow: Change['shadow'], body: Change, under: Colour) => [true, false].flatMap((inside) => EDGES.map(([x, y, away]) => shadeAt(shadow, inside, [x, y, away], inside ? over(sheenOf(body)?.at(BOX.across / 2 + x * (BOX.across / 2 - away), BOX.down / 2 + y * (BOX.down / 2 - away)) ?? readColour('transparent'), fill(body, under)) : under)))
  const shades = (from: Change, to: Change, under: Colour, glare = 0) => farthest(shadesAt(from.shadow, to, under), shadesAt(to.shadow, to, under), glare)
  const grain = (sheen: DrawnSheen | undefined, body: Colour, glare: number) => {
    const shown = (sheen?.pattern ?? []).map((one) => over(one, body))
    return rootMean(shown.map((one) => apart(one, average(shown), glare)))
  }
  const bodies = (from: Change, to: Change, under: Colour, glare = 0) => {
    const [before, after] = [fill(from, under), fill(to, under)]
    const patch = (of: DrawnSheen | undefined, at: number, body: Colour) => { const part = of?.patches[at]; return part === undefined ? body : over(part, body) }
    const inBox = (box: Box) => {
      const [mine, others] = [sheenOf(from, box), sheenOf(to, box)]
      const patches = mine?.patches ?? others?.patches
      if (patches === undefined) return apart(before, after, glare)
      return Math.max(rootMean(patches.map((_, at) => apart(patch(mine, at, before), patch(others, at, after), glare))), Math.abs(grain(mine, before, glare) - grain(others, after, glare)))
    }
    return [from, to].some(({ sheen }) => sheen?.every !== undefined) ? Math.min(...boxes.map(inBox)) : inBox(BOX)
  }
  const shows = (recipe: Change, under: Colour, glare = 0) => Math.max(bodies({}, recipe, under, glare), apart(line(recipe, under), under, glare), shades({}, recipe, under, glare))
  const wordsStand = (recipe: Change, ground: Ground) => { const body = fill(recipe, ground.colour); return apart(over(colour(inkOn(recipe, ground)), body), body) }
  const moves = ({ shift: [x, y] = [0, 0] }: Change, { shift: [across, down] = [0, 0] }: Change) => x !== across || y !== down
  return {
    colourIn: colour,
    fill,
    seen,
    faintest: (ink: Ref, recipe: Change, under: Colour, strength = 1, room = FROM_THE_EDGE) => {
      const faded = (of: Colour) => over(fade(of, strength), under)
      return Math.min(...behindText(recipe, under, room).map((ground) => ratio(faded(over(colour(ink), ground)), faded(ground))))
    },
    inkOn,
    change: (from: Change, to: Change, ground: Ground) => moves(from, to) || from.underline !== to.underline ? 1 : Math.max(
      bodies(from, to, ground.colour),
      farthest(edges(from, ground.colour), edges(to, ground.colour)),
      shades(from, to, ground.colour),
      apart(over(colour(inkOn(from, ground)), ground.colour), over(colour(inkOn(to, ground)), ground.colour)),
    ),
    rim: (recipe: Change, under: Colour) => {
      const body = fill(recipe, under)
      const inside = (shadow: Change['shadow']) => shadesAt(shadow, recipe, under).filter((_, at) => EDGES[at]?.[1] === 0)
      return Math.max((recipe.lineSides ?? 'all') === 'all' ? apart(edge(recipe, under), body) : 0, farthest(inside([]), inside(recipe.shadow)))
    },
    around: ({ shadow }: Change, away: number, under: Colour) => SIDES.map(([x, y]) => shadeAt(shadow, away < 0, [x, y, Math.abs(away)], under)),
    reach: ({ shadow }: Change, under: Colour) => Math.max(0, ...SIDES.flatMap(([x, y]) => AWAY.filter((away) => apart(shadeAt(shadow, false, [x, y, away], under), under) >= FAINT_SHADE))),
    parts: (recipe: Change, { colour: under, ink }: Ground) => [fill(recipe, under), line(recipe, under), over(colour(inkOn(recipe, { colour: under, ink })), under)],
    sees: (recipe: Change, under: Colour) => Math.max(ratio(fill(recipe, under), under), ratio(line(recipe, under), under)),
    shows,
    stands: (recipe: Change, ground: Ground, words: boolean) => { const parts = [shows(recipe, ground.colour), words ? wordsStand(recipe, ground) : 0]; return { body: parts[0] ?? 0, most: Math.max(...parts), whole: sumOf(parts) } },
  }
}

const NO_TEXT: readonly Material[] = ['track', 'check', 'thumb', 'knob', 'handle', 'meter']
const PLAIN = ['raised', 'note'] as const satisfies Material[]
const TOLD_APART = [['accent', 'neutral'], ['accent', 'quiet'], ['accent', 'danger'], ['danger', 'neutral'], ['danger', 'quiet']] as const satisfies [Tone, Tone][]
const MESSAGES = ['error', 'success', 'warning'] as const satisfies Tone[]
const TURNS_OFF: readonly Material[] = ['raised', 'flat', 'well', 'choice', 'meter', 'note', 'track']
const SMALL: readonly Material[] = ['raised', 'flat', 'link', 'choice', 'check', 'note', 'thumb', 'knob', 'handle']
const MARKED_AROUND: readonly Material[] = ['plate', 'raised', 'flat', 'link', 'well', 'note', 'thumb', 'handle']
const ONLY_NEUTRAL: readonly Tone[] = ['neutral']
const MARKED_INSIDE: readonly Material[] = ['flat', 'choice']
const onTwoSides = (sides: readonly number[]) => sides.toSorted((one, other) => other - one)[1] ?? 0
const LASTS: readonly Moment[] = ['inactive', 'focus', 'disabled']

function toneShare({ fill = 'none', sheen = null }: Change): number {
  const stops = sheen?.stops.map(({ at, colour }) => ({ at, colour: [0, 0, 0, toneShareOf(colour)] as const })) ?? []
  const over = sheen === null ? 0 : average(drawn({ ...sheen, stops }).patches)[3]
  return 1 - (1 - toneShareOf(fill)) * (1 - over)
}

const oneOfEach = (grounds: readonly Ground[]) => [...new Map(grounds.map((ground) => [JSON.stringify(ground), ground])).values()]
type Worn = Partial<Record<State, Change>> & { rest: Change }
export const wear = (name: Material, looks: Looks) => Object.fromEntries(recipesOf(name, looks)) as Worn

export function* surfaceMeasures(surface: WholeSurface, palette: Palette, mode: Mode, { text = {}, icon = {}, focus = { width: 2, gap: 3 } }: Partial<Drawn> = {}): Generator<Measure> {
  const painters = new Map<string, ReturnType<typeof painter>>()
  const painted = (tone: Tone = 'neutral', small = false) => {
    const name = `${tone} ${String(small)}`
    const one = painters.get(name) ?? painter(palette, tone, small ? [BOX, NARROW] : [BOX])
    painters.set(name, one)
    return one
  }
  const { fill, seen, sees, shows, faintest, inkOn, reach, colourIn } = painted()
  const at = (material: Material, state: State) => ['surface', material, state]
  const own = (material: Material): Worn | undefined => surface[material] === undefined ? undefined : wear(material, surface[material])
  const given = MATERIAL_NAMES.flatMap((material) => { const looks = own(material); return looks === undefined ? [] : [{ material, looks }] })
  const card: Ground = { colour: readColour(palette.card), ink: 'text' }
  const faded = (surface.fade ?? FADE) / 100
  const page = readColour(palette.page)
  const plate = wear('plate', surface.plate).rest
  const groundsIn = (recipe: Change, below = card): Ground[] => seen(recipe, below.colour).map((colour) => ({ colour, ink: inkOn(recipe, below) }))
  const popups = POPUPS.flatMap((material) => { const looks = own(material); return looks === undefined ? [] : [{ material, rest: looks.rest, body: fill(looks.rest, card.colour), grounds: groundsIn(looks.rest) }] })
  const boxes = popups.filter(({ material }) => material !== 'tip').flatMap(({ grounds }) => grounds)
  const below = [card, ...groundsIn(plate), ...boxes].map(({ colour }) => colour)
  const bar = wear('bar', surface.bar)
  const track = wear('track', surface.track)
  const mark = own('check') ?? track
  const markName = surface.check === undefined ? 'track' : 'check'
  const strips = STATES.flatMap((state) => bar[state] === undefined ? [] : [bar[state]])
  const around = oneOfEach([{ colour: page, ink: 'text' }, card, ...groundsIn(plate), ...boxes, ...strips.flatMap((recipe) => groundsIn(recipe))])
  const grounds: Partial<Record<Material, Ground[]>> = { overlay: [card], dialog: [card], tip: [card], bar: [card], plate: [card, ...boxes], choice: oneOfEach(around.flatMap((below) => groundsIn(track.rest, below))), knob: [mark.rest, mark.chosen ?? mark.rest].flatMap((groove) => groundsIn(groove)) }
  const groundsOf = (material: Material) => grounds[material] ?? around

  for (const { material, looks } of given) {
    const { tones } = MATERIALS[material]
    const { change } = painted('neutral', SMALL.includes(material))
    const recipes = STATES.flatMap((state) => looks[state] === undefined ? [] : [[state, looks[state]] as const])
    const leftOff = ([['disabled', looks.rest], ['chosen.disabled', looks.chosen]] as const).flatMap(([state, shown]) => shown === undefined || looks[state] !== undefined || !MATERIALS[material].may.includes(state) ? [] : [[state, shown] as const])
    for (const tone of NO_TEXT.includes(material) ? [] : tones) {
      const { faintest, inkOn } = painted(tone)
      const which = tones.length > 1 ? ` of the tone ${tone}` : ''
      const least = (recipe: Change, inkFor: (ink: Ref) => Ref, strength: number, room = text[material]) => Math.min(...groundsOf(material).map((ground) => faintest(inkFor(inkOn(recipe, ground)), recipe, ground.colour, strength, room)))
      for (const [state, recipe] of [...recipes, ...leftOff]) {
        const off = momentOf(state) === 'disabled'
        const [strength, needed] = off ? [faded, FAINT_TEXT] : [1, TEXT]
        yield { path: at(material, state), what: `the contrast of the text${which} in the ${mode} mode`, score: least(recipe, (ink) => ink, strength), least: needed }
        yield { path: at(material, state), what: `the contrast of the muted text${which} in the ${mode} mode`, score: least(recipe, mutedOf, strength), least: needed }
        if (!off && icon[material] !== undefined && recipe.shadow?.some(({ inset }) => inset) === true) yield { path: at(material, state), what: `the contrast of an icon${which} in the ${mode} mode`, score: least(recipe, (ink) => ink, 1, icon[material]), least: MARK }
      }
    }
    for (const [on, off] of [['rest', 'disabled'], ['chosen', 'chosen.disabled']] as const) {
      const [shown, dimmed] = [looks[on], looks[off]]
      if (shown === undefined || dimmed === undefined || material === 'meter') continue
      const words = !NO_TEXT.includes(material)
      const louder = tones.flatMap((tone) => groundsOf(material).map((ground) => { const [off, before] = [painted(tone).stands(dimmed, ground, words), painted(tone).stands(shown, ground, words)]; return Math.max(Math.min(faded * off.most - before.most, faded * off.whole - before.whole), faded * off.body - before.body - LOUDER_BODY) }))
      yield { path: at(material, off), what: `how much less it stands out than at ${on} in the ${mode} mode`, score: -Math.max(...louder), least: -CHANGE }
    }
    for (const [state, recipe] of recipes) {
      if (['disabled', 'inactive'].includes(momentOf(state) ?? '')) continue
      const own = marksInItsInk(material, state, recipe) || (looks.chosen !== undefined && isChosen(state) && marksInItsInk(material, 'chosen', looks.chosen))
      const mark = (below: Ground) => over(colourIn(own ? inkOn(recipe, below) : 'focus'), below.colour)
      const shadowTones = JSON.stringify(recipe.shadow ?? []).includes('"tone.') ? tones : ONLY_NEUTRAL
      const seenOn = (away: number, bodies: (below: Ground) => readonly Colour[]) => Math.min(...shadowTones.flatMap((tone) => groundsOf(material).flatMap((below) => bodies(below).map((body) => onTwoSides(painted(tone).around(recipe, away, body).map((side) => ratio(mark(below), side)))))))
      const shadowed = (inside: boolean) => recipe.shadow?.some(({ inset }) => inset === inside) === true
      if ([...MARKED_AROUND, markName].includes(material) && !own && shadowed(false)) yield { path: at(material, state), what: `the contrast of the focus mark on the shadow around it in the ${mode} mode`, score: seenOn(focus.gap + focus.width / 2, ({ colour }) => [colour]), least: MARK }
      if (MARKED_INSIDE.includes(material) && shadowed(true)) yield { path: at(material, state), what: `the contrast of the focus mark on the shadow inside it in the ${mode} mode`, score: seenOn(-focus.width / 2, ({ colour }) => seen(recipe, colour)), least: MARK }
    }
    const between = (state: State, from: Change, to: Change) => {
      const looksOf = material === 'raised' && !isChosen(state) ? tones.map((tone) => painted(tone, SMALL.includes(material)).change) : [change]
      return Math.min(...groundsOf(material).flatMap((ground) => looksOf.map((differs) => differs(from, to, ground))))
    }
    const underThePointer = material === 'row' ? HELPS_TO_READ : CHANGE
    const told = (from: Change, to: Change) => Math.min(...groundsOf(material).map((ground) => change(from, to, ground)))
    for (const [state, recipe] of BY_ITS_TRACK.includes(material) ? recipes.filter(([state]) => momentOf(state) === 'pressed') : recipes) {
      if (state === 'rest' || state === 'scrolled') continue
      const before = buildsOn(state).slice(0, -1).findLast((step) => looks[step] !== undefined) ?? 'rest'
      if (state === 'chosen' && looks.hover !== undefined) yield { path: at(material, state), what: `the change from the look at hover in the ${mode} mode`, score: told(looks.hover, recipe), least: underThePointer }
      yield { path: at(material, state), what: `the change from the look at ${before} in the ${mode} mode`, score: between(state, looks[before] ?? looks.rest, recipe), least: momentOf(state) === 'hover' ? underThePointer : CHANGE }
      const start = isChosen(state) ? 'chosen' : 'rest'
      if (momentOf(state) === 'pressed' && before !== start) yield { path: at(material, state), what: `the change from the look at ${start} in the ${mode} mode`, score: between(state, looks[start] ?? looks.rest, recipe), least: CHANGE }
      const moment = momentOf(state)
      if (isChosen(state) && moment !== undefined && !BY_ITS_TRACK.includes(material)) yield { path: at(material, state), what: `the change from the look for ${moment} of one that is not chosen in the ${mode} mode`, score: told(looks[moment] ?? looks.rest, recipe), least: CHANGE }
      if (!isChosen(state) && moment !== undefined && LASTS.includes(moment) && looks.chosen !== undefined && looks[`chosen.${moment}`] === undefined) yield { path: at(material, state), what: `the change from the look at chosen in the ${mode} mode`, score: told(looks.chosen, recipe), least: CHANGE }
    }
    if (faded * 100 > FADES_ENOUGH && [...TURNS_OFF, 'check'].includes(material)) for (const [on, off] of [['rest', 'disabled'], ['chosen', 'chosen.disabled']] as const) {
      const shown = material === 'track' && on === 'chosen' && markName === 'check' ? undefined : looks[on]
      if (shown !== undefined) yield { path: at(material, off), what: `with a fade over ${String(FADES_ENOUGH)}, the change from the look at ${on} in the ${mode} mode`, score: between(off, shown, looks[off] ?? shown), least: APART }
    }
  }
  const { rest: button } = wear('raised', surface.raised)
  for (const tone of toneShare(button) < HALF / 100 ? [] : ['neutral', 'quiet'] as const) {
    const [loud, other] = [painted('accent').seen, painted(tone).seen]
    yield { path: at('raised', 'rest'), what: `the distance of the fill of the tone ${tone} from the fill of the tone accent in the ${mode} mode`, score: Math.min(...around.map((ground) => apart(average(loud(button, ground.colour)), average(other(button, ground.colour))))), least: LOUD }
  }
  for (const [one, two] of TOLD_APART) {
    const [mine, other] = [painted(one).parts, painted(two).parts]
    const between = (ground: Ground) => { const others = other(button, ground); return mine(button, ground).reduce((sum, part, at) => sum + apart(part, others[at] ?? part), 0) }
    yield { path: at('raised', 'rest'), what: `the distance of the tone ${one} from the tone ${two} in the ${mode} mode`, score: Math.min(...around.map(between)), least: APART }
  }
  for (const material of PLAIN) {
    const { rest } = wear(material, surface[material])
    const { shows } = painted('neutral', SMALL.includes(material))
    yield { path: at(material, 'rest'), what: `the distance of a plain one from the card or the popup below it in the ${mode} mode`, score: Math.min(...below.map((colour) => shows(rest, colour))), least: CHANGE }
  }
  for (const tone of MESSAGES) {
    const { shows } = painted(tone)
    yield { path: at('note', 'rest'), what: `the distance of a message of the tone ${tone} from the window, the card, or the popup below it in the ${mode} mode`, score: Math.min(...[page, ...below].map((colour) => shows(wear('note', surface.note).rest, colour, GLARE))), least: MESSAGE }
  }
  for (const [material, looks] of [['well', wear('well', surface.well)], [markName, mark]] as const) for (const state of STATES) {
    const recipe = looks[state]
    if (recipe !== undefined && momentOf(state) !== 'disabled') yield { path: at(material, state), what: `the contrast of its line or fill on a card or a popup in the ${mode} mode`, score: Math.min(...below.map((colour) => sees(recipe, colour))), least: MARK }
  }
  yield { path: at('track', 'rest'), what: `the distance of an empty one from the card or the popup below it in the ${mode} mode`, score: Math.min(...below.map((colour) => shows(track.rest, colour))), least: CHANGE }
  for (const state of STATES.filter(isChosen)) {
    const off = momentOf(state) === 'disabled'
    const on = mark[state] ?? (off ? mark.chosen : undefined)
    if (on !== undefined) yield { path: at(markName, state), what: `the contrast of the tick of a Checkbox in the ${mode} mode`, score: faintest(inkOn(on, card), on, card.colour, off ? faded : 1), least: off ? FAINT_TEXT : MARK }
  }
  const thumbOf = (finer: 'knob' | 'handle') => ({ material: surface[finer] === undefined ? 'thumb' as const : finer, thumb: own(finer) ?? wear('thumb', surface.thumb) })
  for (const [name, finer, groove, states] of [['a Slider', 'handle', track, ['rest', 'focus', 'dragged']], ['a Switch', 'knob', mark, STATES.filter((state) => (mark[state] ?? surface.knob?.[state]) !== undefined && momentOf(state) !== 'disabled')]] as const) {
    const { material, thumb } = thumbOf(finer)
    for (const state of states) {
      const shown = thumb[state] ?? (isChosen(state) ? thumb.chosen : undefined) ?? thumb.rest
      const from = thumb[state] === undefined && momentOf(state) !== undefined ? markName : material
      if (name === 'a Slider' && thumb[state] === undefined) continue
      yield { path: at(from, state), what: `the contrast of its line or fill on the track of ${name} in the ${mode} mode`, score: Math.min(...seen(groove[state] ?? (isChosen(state) ? groove.chosen : undefined) ?? groove.rest, card.colour).map((under) => sees(shown, under))), least: MARK }
    }
  }
  const grooves = seen(track.rest, card.colour)
  const meter = wear('meter', surface.meter)
  for (const state of ['rest', 'inactive'] as const) {
    const filled = meter[state]
    if (filled !== undefined) yield { path: at('meter', state), what: `the distance from the fill of the track in the ${mode} mode`, score: Math.min(...grooves.map((groove) => apart(fill(filled, groove), groove))), least: APART }
  }
  const row = wear('flat', surface.flat).hover
  const lists = popups.filter(({ material }) => material !== 'tip')
  for (const [where, grounds, least] of [['a popup', lists.map(({ body }) => body), ROW], ['the sheen of a popup', boxes.map(({ colour }) => colour), ROW_ON_A_SHEEN]] as const) {
    if (row !== undefined) yield { path: at('flat', 'hover'), what: `the contrast of its fill on ${where} in the ${mode} mode`, score: Math.min(...grounds.map((ground) => ratio(fill(row, ground), ground))), least }
  }
  yield { path: at('plate', 'rest'), what: `the distance of a Card from the window below it in the ${mode} mode`, score: shows(plate, card.colour), least: BOX_SHOWS }
  const windows = [page, ...[card, ...groundsIn(plate)].map(({ colour }) => colour)]
  for (const { material, rest } of popups) {
    yield { path: at(material, 'rest'), what: `the distance of a popup from the window or the Card below it in the ${mode} mode`, score: Math.min(...windows.map((colour) => shows(rest, colour))), least: BOX_SHOWS }
    if (material !== 'tip') yield { path: at(material, 'rest'), what: `the reach of its shadow past the reach of the shadow of a Card in the ${mode} mode`, score: reach(rest, card.colour) - reach(plate, card.colour), least: 0 }
  }
  const lying = [...groundsIn(plate), ...boxes].map(({ colour }) => colour)
  const ownColour = (role: Role, grounds: readonly Colour[]) => Math.min(...grounds.map((ground) => ratio(readColour(palette[role]), ground)))
  for (const role of ['text', 'muted', 'success', 'warning', 'error', 'info', 'link'] as const) yield { path: ['colours', mode, role], what: 'the contrast on a Card or a popup, with its sheen', score: ownColour(role, lying), least: TEXT }
  for (const role of SERIES) yield { path: ['colours', mode, role], what: 'the distance from a Card, on which a Chart lies,', score: Math.min(...[card, ...groundsIn(plate)].map((ground) => apart(readColour(palette[role]), ground.colour))), least: CHANGE }
  const moving = bar.scrolled ?? bar.rest
  const shinesThrough = seesThrough(moving) && (moving.blur ?? 0) > 0 ? apart(fill(moving, readColour(palette.text)), fill(moving, card.colour)) : 0
  yield { path: at('bar', surface.bar.scrolled === undefined ? 'rest' : 'scrolled'), what: `the distance of a bar from the page and the Cards that scroll below it in the ${mode} mode`, score: Math.max(shinesThrough, Math.min(...[page, card.colour].map((colour) => shows(moving, colour)))), least: CHANGE }
  const chosenBodies = (['choice', 'flat', 'row'] as const).flatMap((name) => {
    const looks = own(name)
    if (looks?.chosen === undefined || marksInItsInk(name, 'chosen', looks.chosen)) return []
    const worn = STATES.flatMap((state) => { const look = looks[state]; return look === undefined || !isChosen(state) || momentOf(state) === 'disabled' || marksInItsInk(name, state, look) ? [] : [look] })
    return worn.flatMap((look) => groundsOf(name).flatMap(({ colour }) => seen(look, colour)))
  })
  const bars = strips.flatMap((recipe) => groundsIn(recipe).map(({ colour }) => colour))
  yield { path: ['colours', mode, 'focus'], what: 'the contrast on a box, a bar, a chosen tab, or a chosen row', score: ownColour('focus', [...lying, ...bars, ...chosenBodies]), least: MARK }
  yield { path: ['colours', mode, 'veil'], what: 'the light of the page against the light of the page below the veil', score: (luminance(page) + 0.05) / (luminance(over(readColour(palette.veil), page)) + 0.05), least: 1 }
  yield { path: at('well', 'rest'), what: `the strength of its line or fill compared with a divider in the ${mode} mode`, score: sees(wear('well', surface.well).rest, card.colour) / ratio(over(readColour(palette.divider), card.colour), card.colour), least: 1 }
  if (mode === 'dark') {
    yield { path: at('plate', 'rest'), what: 'the light of a Card against the light of the page in the dark mode', score: (luminance(average(seen(plate, page))) + 0.05) / (luminance(page) + 0.05), least: 1 }
    const ground = Math.max(...[page, card.colour, fill(plate, page)].map(luminance))
    for (const { material, body, grounds: shaded } of popups) yield { path: at(material, 'rest'), what: 'the light of a popup against the light of the page and the card below it in the dark mode', score: (Math.min(...[body, ...shaded.map(({ colour }) => colour)].map(luminance)) + 0.05) / (ground + 0.05), least: 1 }
  }
  const glass = [{ path: at('bar', 'scrolled'), recipe: bar.scrolled ?? bar.rest }, ...POPUPS.flatMap((material) => { const looks = own(material); return looks === undefined ? [] : [{ path: at(material, 'rest'), recipe: looks.rest }] })]
  for (const { path, recipe } of glass) {
    if (!seesThrough(recipe)) continue
    const ink = inkOn(recipe, card)
    for (const [what, of, least] of [['text', ink, TEXT], ['muted text', mutedOf(ink), MARK]] as const) {
      yield { path, what: `the contrast of its ${what} while text shows through it in the ${mode} mode`, score: faintest(of, recipe, readColour(palette.text)), least }
    }
  }
}
