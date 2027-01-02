import { z } from 'zod'
import { arrangement } from './arrange.ts'
import { CONTROL } from './controls.ts'
import { besideText, icons } from './icons.ts'
import { motion } from './motion.ts'
import { size, sizes } from './sizes.ts'
import { crowdedBy, initialsIn, styles, TEXTS } from './text.ts'

export const LAYERS = ['colours', 'surface', 'shape', 'type', 'motion', 'arrangement'] as const
export type Layer = (typeof LAYERS)[number]

export const ROLES = {
  page: { reads: '--background', sets: ['dsw-alias-bg-base', 'dsw-alias-label-primary-inverted'], about: 'the window behind the boxes' },
  card: { reads: '--card', sets: ['dsw-alias-bg-layer-1'], about: 'the fill of a box' },
  control: { reads: '--control', sets: ['bb-control'], falls: 'card', about: 'the fill of a plain control at rest, such as a plain Button or a chip' },
  popover: { reads: '--popover', sets: ['dsw-alias-bg-layer-2'], about: 'the fill of a box that floats' },
  fill: { reads: '--secondary', sets: ['dsw-alias-interactive-bg-hover-solid', 'dsw-alias-state-warn-bg', 'dsw-alias-markdown-inline-code'], about: 'a quiet fill, such as a second Button' },
  chosen: { reads: '--chosen', sets: ['bb-chosen'], falls: 'fill', about: 'the quiet fill of a chosen item, such as a chosen row. It is not a warning' },
  hover: { reads: '--accent', sets: ['dsw-alias-interactive-bg-hover'], about: 'the fill under the pointer' },
  well: { reads: '--well', sets: ['dsw-alias-bg-skeleton', 'bb-glass-mist'], about: 'the fill of a field and of a groove' },
  veil: { reads: '--backdrop', sets: ['bb-backdrop'], about: 'the sheet behind a Dialog' },
  text: { reads: '--foreground', sets: ['dsw-alias-label-primary', 'dsw-alias-state-warn-label'], about: 'text' },
  muted: { reads: '--dsw-alias-label-tertiary', sets: ['dsw-alias-label-tertiary', 'dsw-alias-label-secondary', 'dsw-alias-state-idle-primary'], about: 'text of less weight' },
  accent: { reads: '--primary', sets: ['dsw-alias-button-primary-fill', 'dsw-alias-brand-primary'], about: 'the one loud colour' },
  onAccent: { reads: '--primary-foreground', sets: ['dsw-alias-button-primary-text'], about: 'text on the accent' },
  accentLine: { reads: '--primary-border', sets: ['dsw-alias-button-primary-border', 'dsw-alias-border-l3'], about: 'the line of an accent surface, and the accent as text' },
  accentPressed: { reads: '--primary-pressed', sets: ['bb-accent-pressed'], about: 'the accent while it is pressed' },
  line: { reads: '--input', sets: ['dsw-alias-border-l2'], about: 'the line of a control or a box. A person must see it on a card' },
  divider: { reads: '--border', sets: ['bb-divider'], falls: 'line', about: 'the line between two rows or two parts of a page. It may be quiet' },
  hairline: { reads: '--dsw-alias-border-l1', sets: ['dsw-alias-border-l1'], about: 'a faint line, such as the edge of a lit pane' },
  thumbLine: { reads: '--thumb-border', sets: ['bb-thumb-border'], about: 'the line of a thumb, also on the accent' },
  focus: { reads: '--ring', sets: ['bb-focus'], about: 'the focus mark' },
  error: { reads: '--destructive-text', sets: ['dsw-alias-state-error-primary'], about: 'error text' },
  errorFill: { reads: '--destructive', sets: ['bb-error-fill'], about: 'the fill of a control that destroys' },
  onError: { reads: '--destructive-foreground', sets: ['bb-on-berry'], about: 'text on the error fill' },
  errorNote: { reads: '--error-note', sets: ['bb-error-note'], falls: 'card', about: 'the fill of an error message, such as an Alert' },
  errorNoteLine: { reads: '--error-note-line', sets: ['bb-error-note-line'], falls: 'error', about: 'the line of an error message' },
  clearFill: { reads: '--clear-fill', sets: ['bb-clear-fill'], falls: 'none', about: 'the fill of a label with no tone, such as an outline Badge' },
  success: { reads: '--success', sets: ['bb-success-text', 'dsw-alias-state-success-primary'], about: 'success text' },
  successFill: { reads: '--success-fill', sets: ['bb-success-fill'], about: 'the fill of a success note' },
  successLine: { reads: '--success-border', sets: ['bb-success-border'], about: 'the line of a success note' },
  warning: { reads: '--warning', sets: ['bb-warning-text', 'bb-warning-dot', 'bb-warning-dot-line', 'dsw-alias-state-warn-primary', 'dsw-alias-state-done-primary'], about: 'warning text, and the dot of a warning state' },
  warningFill: { reads: '--warning-fill', sets: ['bb-warning-fill'], about: 'the fill of a warning note' },
  warningLine: { reads: '--warning-border', sets: ['bb-warning-border'], about: 'the line of a warning note' },
  link: { reads: '--link', sets: ['dsw-alias-link'], falls: 'text', about: 'the words of a link' },
  info: { reads: '--info', sets: ['bb-info-text', 'dsw-alias-state-business-primary'], falls: 'text', about: 'the text and the dot of a message that only informs' },
  infoFill: { reads: '--info-fill', sets: ['bb-info-fill'], falls: 'fill', about: 'the fill of a message that only informs' },
  infoLine: { reads: '--info-border', sets: ['bb-info-border'], falls: 'hairline', about: 'the line of a message that only informs' },
  series1: { reads: '--chart-1', sets: ['bb-chart-1'], falls: 'accent', about: 'the first series of a Chart, and a Heatmap' },
  series2: { reads: '--chart-2', sets: ['bb-chart-2'], falls: 'success', about: 'the second series of a Chart' },
  series3: { reads: '--chart-3', sets: ['bb-chart-3'], falls: 'accentPressed', about: 'the third series of a Chart' },
  series4: { reads: '--chart-4', sets: ['bb-chart-4'], falls: 'errorFill', about: 'the fourth series of a Chart' },
  series5: { reads: '--chart-5', sets: ['bb-chart-5'], falls: 'muted', about: 'the fifth series of a Chart' },
  shade: { reads: '--bb-depth-shadow', sets: ['bb-depth-shadow'], about: 'the dark side of depth' },
  shine: { reads: '--bb-depth-hilite', sets: ['bb-depth-hilite'], about: 'the light side of depth' },
  accentShade: { reads: '--bb-accent-press-shadow', sets: ['bb-accent-press-shadow'], about: 'the dark side of a pressed accent' },
  accentShine: { reads: '--bb-accent-hilite', sets: ['bb-accent-hilite'], about: 'the light side of an accent' },
  glow: { reads: '--bb-glow-brand', sets: ['bb-glow-brand'], about: 'a soft light of the accent' },
  errorGlow: { reads: '--bb-glow-error', sets: ['bb-glow-error'], about: 'a soft light of an error' },
} as const
export type Role = keyof typeof ROLES
export function fallOf(role: Role): Role | 'none' | undefined {
  const about = ROLES[role]
  return 'falls' in about ? about.falls : undefined
}
export const ROLE_NAMES = Object.keys(ROLES) as Role[]
const SEE_THROUGH = ['divider', 'clearFill', 'veil', 'shade', 'shine', 'accentShade', 'accentShine', 'glow', 'errorGlow'] as const satisfies Role[]

export const TONE_KEYS = ['fill', 'hover', 'pressed', 'ink', 'muted', 'line', 'mark', 'shine', 'shade'] as const
export type ToneKey = (typeof TONE_KEYS)[number]
export type Layered = `${string}+${string}/${number}`
export type Ref = Role | Layered | `${Role}/${number}` | `tone.${ToneKey}` | `tone.${ToneKey}/${number}` | 'none' | 'inherit'

const KEEPS_MUTED: readonly Ref[] = ['inherit', 'text', 'muted']
const AROUND: readonly Ref[] = ['text', 'muted', 'inherit']
const MARKED_INSIDE: readonly string[] = ['flat', 'row', 'choice']
export const marksInItsInk = (name: Material, state: State, { ink = 'inherit' }: Change) => MARKED_INSIDE.includes(name) && isChosen(state) && !AROUND.includes(ink)
export const mutedOf = (ink: Ref): Ref => ink === 'tone.ink' ? 'tone.muted' : KEEPS_MUTED.includes(ink) ? 'muted' : ink

const tone = (fill: Ref, hover: Ref, pressed: Ref, ink: Ref, line: Ref, mark: Ref, over: Partial<Record<ToneKey, Ref>> = {}): Record<ToneKey, Ref> => ({ fill, hover, pressed, ink, line, mark, muted: 'muted', shine: 'shine', shade: 'shade', ...over })
export const TONES = {
  neutral: tone('control', 'hover', 'well', 'text', 'line', 'text'),
  quiet: tone('fill', 'fill+text/8', 'fill/80', 'text', 'line', 'text'),
  accent: tone('accent', 'accent+onAccent/10', 'accentPressed', 'onAccent', 'accentLine', 'accentLine', { muted: 'onAccent', shine: 'accentShine', shade: 'accentShade' }),
  danger: tone('errorFill', 'errorFill+onError/10', 'errorFill', 'onError', 'errorFill', 'error', { muted: 'onError' }),
  error: tone('errorNote', 'errorNote', 'errorNote', 'error', 'errorNoteLine', 'error'),
  success: tone('successFill', 'successFill', 'successFill', 'success', 'successLine', 'success'),
  warning: tone('warningFill', 'warningFill', 'warningFill', 'warning', 'warningLine', 'warning'),
  info: tone('infoFill', 'infoFill', 'infoFill', 'info', 'infoLine', 'info'),
  clear: tone('clearFill', 'hover', 'hover', 'text', 'line', 'text'),
} as const
export type Tone = keyof typeof TONES

export const MOMENTS = ['inactive', 'hover', 'focus', 'open', 'pressed', 'dragged', 'disabled', 'busy'] as const
export type Moment = (typeof MOMENTS)[number]
export type State = 'rest' | Moment | 'chosen' | `chosen.${Moment}` | 'scrolled'
const whileChosen = (moment: Moment): State => `chosen.${moment}`
export const STATES: readonly State[] = ['rest', ...MOMENTS, 'chosen', ...MOMENTS.map(whileChosen), 'scrolled']
export const isChosen = (state: State) => state.startsWith('chosen')
export const momentOf = (state: State): Moment | undefined => MOMENTS.find((moment) => state === moment || state === whileChosen(moment))

const PRESSABLE = ':where(button, a[href], summary, label, [role=button], [role=tab], [role=option], [role=gridcell], [role=menuitem], [role=radio], [role=checkbox], [role=switch]):where(:not(:disabled, [aria-disabled=true], [data-disabled]))'
export const CHOSEN = ':where([aria-pressed=true], [aria-selected=true]:not([role=option]), [aria-checked=true], [data-state=active], [data-state=checked], [data-state=on], [data-state=selected], [data-checked], [data-chosen])'
const IN_A_CHOSEN_ROW = '[data-chosen] > [data-covers]'
const CHOSEN_OR_IN_IT = `:where(${CHOSEN}, ${IN_A_CHOSEN_ROW})`
const OF_NO_CHOSEN_ROW = `:where(:not(${IN_A_CHOSEN_ROW}))`
const IN_A_TABLE = ':where(tr:hover)'
const ROWS: readonly Material[] = ['flat', 'row']
const FOCUS_INSIDE = ':where(:focus-visible, :has(:focus-visible))'
const WHEN: Record<Moment, readonly string[]> = {
  inactive: [':where([data-inactive] *)'],
  hover: [`${PRESSABLE}:where(:hover, :hover > [data-covers])`, ':where([data-highlighted])'],
  focus: [':where(:focus-visible)'],
  open: [':where([aria-expanded=true])'],
  pressed: [`${PRESSABLE}:where(:active)`],
  busy: [':where([aria-busy=true])'],
  dragged: [':where([data-dragging], [data-dragging] > [role=tab])'],
  disabled: [':where(:disabled, [aria-disabled=true]:not([data-busy]), [data-disabled])'],
}
const IN_A_PRESSED_SWITCH = `:where(${PRESSABLE}:where(:active) > *)`
const COVERED = '[data-covers=card]'
const onTheCard = (doing: string) => `:where(:has(> ${COVERED})${doing}:not(:has(:is(${CONTROL}):not(${COVERED})${doing})))`
const ON_A_CARD: Partial<Record<Moment, string>> = { hover: onTheCard(':hover'), focus: `:where(:has(> ${COVERED}:focus-visible))`, pressed: onTheCard(':active') }
export function selectorsOf(name: Material, state: State): readonly string[] {
  const moment = momentOf(state)
  if (moment === undefined) return [state === 'rest' ? '' : state === 'chosen' ? CHOSEN : ':where([data-scrolled])']
  if (name === 'knob' && moment === 'pressed') return [`${isChosen(state) ? CHOSEN : ''}${IN_A_PRESSED_SWITCH}`]
  const more = name === 'plate' ? ON_A_CARD[moment] : moment === 'hover' && ROWS.includes(name) ? IN_A_TABLE : undefined
  const whens = moment === 'focus' && MATERIALS[name].holds ? [FOCUS_INSIDE] : more === undefined ? WHEN[moment] : [...WHEN[moment], more]
  if (isChosen(state)) return whens.map((when) => `${name === 'flat' && moment !== 'inactive' ? CHOSEN_OR_IN_IT : CHOSEN}${when}`)
  return whens.map((when) => name === 'flat' && moment !== 'hover' ? `${when}${OF_NO_CHOSEN_ROW}` : when)
}

const ONE_TONE: readonly Tone[] = ['neutral']
interface Traits { tones?: readonly Tone[], line?: boolean, shifts?: boolean, outermost?: boolean, holds?: boolean, corner?: boolean, words?: boolean }
interface States { gives: readonly State[], may?: readonly Moment[], chosenMay?: readonly Moment[] }
const material = (about: string, { gives, may = [], chosenMay = [] }: States, { tones = ONE_TONE, line = true, shifts = false, outermost = false, holds = false, corner = false, words = false }: Traits = {}) => ({ about, states: gives, may: [...may, ...chosenMay.map(whileChosen)], tones, line, shifts, outermost, holds, corner, words, of: undefined })
const finer = <const P extends 'flat' | 'track' | 'overlay' | 'thumb'>(of: P, about: string, states: States, traits: Traits = {}) => ({ ...material(about, states, traits), of })
export const MATERIALS = {
  plate: material('a box that groups things, such as a Card', { gives: ['rest'], may: ['hover', 'focus', 'pressed', 'dragged'] }),
  overlay: material('a box that floats over the page: Popover, the list of a Select, and a Dialog or a Tooltip with no look of its own', { gives: ['rest'] }),
  raised: material('a control that a person presses, such as a Button or a Toggle', { gives: ['rest', 'hover', 'pressed', 'chosen'], may: ['inactive', 'focus', 'open', 'disabled', 'busy'], chosenMay: ['inactive', 'hover', 'focus', 'open', 'pressed', 'disabled', 'busy'] }, { tones: ['neutral', 'quiet', 'accent', 'danger'], shifts: true, corner: true }),
  flat: material('a control with no body at rest: a ghost Button, a row of a list, an item of a menu', { gives: ['rest', 'hover', 'chosen'], may: ['inactive', 'focus', 'open', 'pressed', 'disabled'], chosenMay: ['inactive', 'hover', 'focus', 'pressed', 'disabled'] }, { line: false, corner: true }),
  row: finer('flat', 'a row of a Table', { gives: ['rest', 'hover', 'chosen'], may: ['inactive'], chosenMay: ['inactive', 'hover'] }, { line: false }),
  link: material('words that a person presses, such as the link variant of a Button', { gives: ['rest', 'hover'], may: ['inactive', 'focus', 'open', 'pressed', 'disabled', 'busy'] }, { line: false, words: true }),
  well: material('a place that takes a value: Input, Textarea, Select', { gives: ['rest'], may: ['focus', 'open', 'disabled'] }, { holds: true }),
  track: material('a groove that holds something: Slider, Progress, the bar of the Tabs, and a Checkbox or a Switch with no look of its own', { gives: ['rest', 'chosen'], may: ['disabled'], chosenMay: ['disabled'] }),
  choice: material('an item in a track, such as one tab', { gives: ['rest', 'hover', 'chosen'], may: ['inactive', 'focus', 'pressed', 'disabled'], chosenMay: ['inactive', 'hover', 'focus', 'pressed', 'dragged', 'disabled'] }, { corner: true, holds: true }),
  thumb: material('a thing that slides in a track: the knob of a Switch and the handle of a Slider with no look of their own', { gives: ['rest', 'chosen'], may: ['disabled'], chosenMay: ['disabled'] }, { holds: true }),
  meter: material('the filled part of a track', { gives: ['rest'], may: ['inactive', 'disabled'] }, { line: false }),
  note: material('a label or a message with a tone: Badge, Alert, a chip', { gives: ['rest', 'hover', 'chosen'], may: ['inactive', 'focus', 'pressed', 'disabled'], chosenMay: ['inactive', 'hover', 'focus', 'pressed', 'disabled'] }, { tones: Object.keys(TONES) as Tone[], corner: true }),
  bar: material('a strip of controls that stays while content scrolls: the top and the bottom of a Page, a Toolbar, a PlayerBar', { gives: ['rest', 'scrolled'], may: ['inactive'] }, { outermost: true }),
  check: finer('track', 'a mark that is on or off: Checkbox, Switch', { gives: ['rest', 'chosen'], may: ['inactive', 'hover', 'focus', 'pressed', 'disabled'], chosenMay: ['inactive', 'hover', 'focus', 'pressed', 'disabled'] }, { corner: true }),
  tip: finer('overlay', 'the small box of a Tooltip', { gives: ['rest'] }),
  dialog: finer('overlay', 'the box of a Dialog', { gives: ['rest'] }),
  knob: finer('thumb', 'the knob of a Switch', { gives: ['rest', 'chosen'], may: ['pressed', 'disabled'], chosenMay: ['pressed', 'disabled'] }),
  handle: finer('thumb', 'the handle of a Slider', { gives: ['rest'], may: ['focus', 'dragged', 'disabled'] }, { holds: true }),
}
export type Material = keyof typeof MATERIALS
export const MATERIAL_NAMES = Object.keys(MATERIALS) as Material[]

const REF = new RegExp(`^(?:none|inherit|(?:${ROLE_NAMES.join('|')}|tone\\.(?:${TONE_KEYS.join('|')}))(?:/(?:[1-9]?\\d|100))?)$`)
const ref = z.custom<Ref>((value) => typeof value === 'string' && REF.test(value), 'name a colour role or a tone, such as card, shade/40, or tone.fill')
const shadow = z.strictObject({ x: size(-8, 8), y: size(-8, 16), blur: size(0, 40).default(0), spread: size(-8, 4).default(0), colour: ref, inset: z.boolean().default(false) })
const FARTHEST = 4
const FINEST = 2
const sheen = z.strictObject({ angle: size(0, 360), every: size(FINEST, 40).optional(), stops: z.array(z.strictObject({ at: size(0, 100), colour: ref })).min(2).max(6) })
  .refine(({ every, stops }) => every === undefined || every * (Math.max(...stops.map(({ at }) => at)) - (stops[0]?.at ?? 0)) / 100 >= FINEST, `a pattern repeats from its first stop to its last one. Put them ${String(FINEST)} points or more apart`)
const step = size(-FARTHEST, FARTHEST).refine(Number.isInteger, 'write a whole number, so that no edge is between two pixels')
const change = z.strictObject({
  fill: ref,
  sheen: sheen.nullable(),
  ink: ref,
  line: ref,
  lineWidth: size(0, 3).refine((width) => width === 0 || width >= 1, 'write 0 for no line, or 1 or more, so that a person sees it'),
  lineStyle: z.enum(['solid', 'dashed', 'dotted', 'double']),
  lineSides: z.enum(['all', 'bottom', 'facing']),
  shadow: z.array(shadow).max(6),
  blur: size(0, 40),
  shift: z.tuple([step, step]),
  corner: size(0, 28),
  underline: z.boolean(),
}).partial()
const rest = change.required({ fill: true, ink: true })
export type Change = z.output<typeof change>
export type Recipe = { [Key in keyof Change]-?: Exclude<Change[Key], undefined> }
const NO_LINE = { line: 'none', lineWidth: 0, lineStyle: 'solid', lineSides: 'all' } as const
const NO_SHIFT = { shift: [0, 0] } as const
const CLEAR = new RegExp(`^(?:none|${SEE_THROUGH.join('|')})$`)
const NO_INK = /\/|^tone\.(?!(?:ink|muted|mark)$)/
export const POPUPS = ['overlay', 'dialog', 'tip'] as const satisfies Material[]
const BOXES: readonly Material[] = ['plate', ...POPUPS]
const HOLDS_A_TITLE: readonly Material[] = ['plate', 'overlay', 'dialog', 'bar']
const BARE = 20
const UPRIGHT = 180
const SOFT = 8
export const HALF = 50

const OTHERS = STATES.filter((state) => state !== 'rest')
export const looks = z.strictObject({ rest, ...Object.fromEntries(OTHERS.map((state) => [state, change.optional()])) as Record<Exclude<State, 'rest'>, z.ZodOptional<typeof change>> })
export type Looks = z.output<typeof looks>

function restOf(name: Material, given: Looks['rest']): Change {
  const { line, shifts, words } = MATERIALS[name]
  return { sheen: null, shadow: [], blur: 0, ...(line ? NO_LINE : {}), ...(shifts ? { shift: [...NO_SHIFT.shift] } : {}), ...(words ? { underline: false } : {}), ...given }
}

export function buildsOn(state: State): State[] {
  const moment = momentOf(state)
  if (moment === undefined) return state === 'rest' ? ['rest'] : ['rest', state]
  const held = isChosen(state)
  return ['rest', ...(held ? ['chosen' as const] : []), ...(moment === 'pressed' ? [held ? whileChosen('hover') : 'hover' as const] : []), state]
}

export function recipesOf(name: Material, looks: Looks): [State, Change][] {
  const recipes: Partial<Record<State, Change | undefined>> = { ...looks, rest: restOf(name, looks.rest) }
  return STATES.filter((state) => recipes[state] !== undefined).map((state) => [state, Object.assign({}, ...buildsOn(state).map((step) => recipes[step]))])
}

const TONE_BODY = /^tone\.(?:fill|hover|pressed|mark)(?:\/|$)/
export const toneShareOf = (ref: Ref) => TONE_BODY.test(ref) ? strengthOf(ref) / 100 : 0
const THIN = /\/[1-4]?\d$/
const showsTone = ({ fill = 'none', ink, sheen: over }: Change) => (toneShareOf(fill) >= HALF / 100 || ink === 'tone.mark') && (over?.stops ?? []).every(({ colour }) => colour === 'none' || toneShareOf(colour) >= HALF / 100 || THIN.test(colour))

const MAY_STAY: readonly State[] = ['scrolled']
const WITH_A_BODY: readonly State[] = ['rest', 'chosen', 'chosen.inactive', 'chosen.dragged', 'chosen.disabled']
const CORNER_MOVES: readonly State[] = ['hover', 'pressed', 'chosen', 'chosen.hover', 'chosen.pressed', 'chosen.dragged']
export const BY_ITS_TRACK: readonly Material[] = ['thumb', 'knob']
export function laidOf(ref: Ref): { below: Ref, top: Ref, share: number } | undefined {
  const at = ref.lastIndexOf('+')
  const [top, share] = ref.slice(at + 1).split('/')
  return at === -1 ? undefined : { below: ref.slice(0, at) as Ref, top: top as Ref, share: Number(share) }
}
export function strengthOf(fill: Ref): number {
  const laid = laidOf(fill)
  if (laid !== undefined) return 100 - (100 - strengthOf(laid.below)) * (100 - laid.share) / 100
  return fill === 'none' ? 0 : Number(fill.split('/')[1] ?? 100)
}
export const seesThrough = ({ fill = 'none' }: Change) => fill !== 'none' && strengthOf(fill) < 100
export const lastOf = ({ rest: first, scrolled }: Looks): Change => ({ ...first, ...scrolled })

const hidesText = (recipe: Change) => !seesThrough(recipe) || ((recipe.blur ?? 0) >= SOFT && strengthOf(recipe.fill ?? 'none') >= HALF)

function* throughFaults(path: string[], recipe: Change): Generator<{ path: string[], message: string }> {
  if (!hidesText(recipe)) yield { path, message: `text over text can not be read. A box or a bar that content shows through needs a blur of ${String(SOFT)} or more and a strength of ${String(HALF)} or more` }
}

function* barFaults(looks: Looks): Generator<{ path: string[], message: string }> {
  const last = lastOf(looks)
  if (last.fill === 'none' && looks.rest.fill !== 'none') yield { path: ['scrolled', 'fill'], message: 'content scrolls below the bar now, so give it a fill, or leave the fill out' }
  if (last.fill !== 'none' && !seesThrough(last) && (last.blur ?? 0) > 0) yield { path: ['scrolled', 'blur'], message: 'a full fill hides the blur. Write a strength, such as card/72' }
  yield* throughFaults(['scrolled'], last)
}

export function spansOf(name: Material, looks: Looks, among: readonly State[] = STATES): { least: number, most: number }[] {
  const places = recipesOf(name, looks).flatMap(([state, { shift = [0, 0] as const }]) => among.includes(state) ? [shift] : [])
  return ([0, 1] as const).map((axis) => ({ least: Math.min(...places.map((place) => place[axis])), most: Math.max(...places.map((place) => place[axis])) }))
}

function* faults(name: Material, { rest: first, ...others }: Looks, needsLine: boolean): Generator<{ path: string[], message: string }> {
  const { states, may, tones, line, shifts, outermost, corner, words } = MATERIALS[name]
  if (first.shift?.some((step) => step !== 0) === true) yield { path: ['rest', 'shift'], message: 'a control at rest stays in its place. Write the shift in a state, such as pressed' }
  if (ROWS.includes(name) && (strengthOf(first.fill) > BARE || (first.sheen ?? null) !== null)) yield { path: ['rest', 'fill'], message: `${name} has no body at rest, so that a chosen row shows below it. Write none, or a strength of ${String(BARE)} or less` }
  const segments = first.sheen
  if (name === 'track' && segments !== undefined && segments !== null && segments.angle % UPRIGHT !== 0 && segments.stops.some(({ at, colour }, index) => { const next = segments.stops[index + 1]; return next !== undefined && next.colour !== colour && next.at - at < BARE })) yield { path: ['rest', 'sheen'], message: 'a hard edge across a track makes one of its segments look chosen. Turn the sheen to 180, or put its stops farther apart' }
  const toned = tones.length > 1
  const given: Partial<Record<State, Change | undefined>> = { rest: first, ...others }
  for (const state of states) if (given[state] === undefined) yield { path: [state], message: `${name} needs a look for ${state}${MAY_STAY.includes(state) ? '. Write {} when it does not change' : ''}` }
  if (!BY_ITS_TRACK.includes(name) && given.chosen !== undefined && Object.keys(given.chosen).length === 0) yield { path: ['chosen'], message: `a person must see that ${name} is chosen` }
  if (spansOf(name, { rest: first, ...others }).some(({ least, most }) => most - least > FARTHEST)) yield { path: ['pressed', 'shift'], message: `${name} moves more than ${String(FARTHEST)} points between two looks, and the pointer can miss it` }
  for (const [state, recipe] of recipesOf(name, { rest: first, ...others })) {
    if (needsLine && (recipe.lineWidth ?? 0) < 1) yield { path: [state, 'lineWidth'], message: `${name} needs a line of 1 or more, because an error shows on it` }
    if (toned && !isChosen(state) && state !== 'disabled' && !showsTone(recipe)) yield { path: [state], message: `${name} must show its tone in its fill, or in its ink as tone.mark, so that a danger control does not look safe` }
  }
  for (const state of STATES) {
    const recipe = given[state]
    if (recipe === undefined) continue
    if (![...states, ...may].includes(state)) yield { path: [state], message: `${name} has no state ${state}` }
    for (const [key, value] of Object.entries(recipe)) {
      if (!line && key in NO_LINE) yield { path: [state, key], message: `${name} has no line, so that its row does not move` }
      if (key === 'lineSides' && state !== 'rest' && outermost) yield { path: [state, key], message: 'only the look at rest sets the sides of the line, so that the bar keeps its height' }
      if (key === 'lineSides' && value === 'facing' && !outermost) yield { path: [state, key], message: 'only a bar has a side that faces the content' }
      if (key === 'fill' && outermost && typeof value === 'string' && value !== 'none' && CLEAR.test(value.split('/')[0] ?? '')) yield { path: [state, key], message: `${name} needs a full colour, with a strength when content must show through, such as card/72` }
      if (key === 'fill' && BOXES.includes(name) && typeof value === 'string' && CLEAR.test(value.split('/')[0] ?? '')) yield { path: [state, key], message: `${name} needs a colour that is not see-through, because it can lie over other text` }
      if (key === 'lineWidth' && state !== 'rest') yield { path: [state, key], message: 'only the look at rest sets the width of the line, so that a control keeps its size' }
      if (key === 'ink' && typeof value === 'string' && (NO_INK.test(value) || CLEAR.test(value))) yield { path: [state, key], message: 'text needs a full colour. Of a tone, take tone.ink, tone.muted, or tone.mark' }
      if (key === 'ink' && value === 'muted' && HOLDS_A_TITLE.includes(name)) yield { path: [state, key], message: `${name} holds a title and a quiet text, and they must not look the same. Write text or inherit` }
      if (name === 'choice' && !WITH_A_BODY.includes(state) && key !== 'ink') yield { path: [state, key], message: 'this state can change only the ink of a choice, because its label can be apart from its body' }
      if (key === 'corner' && !(corner && CORNER_MOVES.includes(state))) yield { path: [state, key], message: corner ? `the corner at rest comes from the shape. A look can change it for ${CORNER_MOVES.join(', ')}` : `the corner of ${name} comes from the shape` }
      if (!words && key === 'underline') yield { path: [state, key], message: `only words that a person presses, such as a link, can have a line below them` }
      if (!shifts && key in NO_SHIFT) yield { path: [state, key], message: `${name} does not move` }
      if (!toned && JSON.stringify(value).includes('"tone.')) yield { path: [state, key], message: `${name} has no tone, so name a colour role` }
      if (key !== 'ink' && JSON.stringify(value).includes('"inherit"')) yield { path: [state, key], message: 'only ink can be inherit' }
    }
  }
}
export const FADE = 45
const EACH_MATERIAL = Object.fromEntries(MATERIAL_NAMES.map((name) => [name, looks.optional()])) as Record<Material, z.ZodOptional<typeof looks>>
const surface = z.strictObject({ fade: size(30, 100).optional(), ...EACH_MATERIAL }).superRefine((materials, context) => {
  for (const name of MATERIAL_NAMES) {
    const given = materials[name]
    if (given === undefined) continue
    const needsLine = name === 'well' || name === 'check' || (name === 'track' && materials.check === undefined)
    for (const { path, message } of [...faults(name, given, needsLine), ...(name === 'bar' ? barFaults(given) : []), ...(POPUPS.some((popup) => popup === name) ? throughFaults(['rest'], given.rest) : [])]) context.addIssue({ code: 'custom', path: [name, ...path], message })
  }
})
export type Surface = z.output<typeof surface>
export function lookOf(surface: Surface, name: Material): Looks | undefined {
  const { of } = MATERIALS[name]
  return surface[name] ?? (of === undefined ? undefined : surface[of])
}

const NOTHING = '#00000000'
const fallen = (colours: Partial<Record<Role, string>>, to: Role | 'none' | undefined) => to === 'none' ? NOTHING : to === undefined ? undefined : colours[to]
const palette = z.partialRecord(z.enum(ROLE_NAMES), z.string().regex(/^#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?$/, 'write a colour as #RRGGBB, or #RRGGBBAA')).superRefine((colours, context) => {
  for (const role of ROLE_NAMES) if (colours[role] === undefined && fallOf(role) === undefined) context.addIssue({ code: 'custom', path: [role], message: `give a colour for ${ROLES[role].about}` })
  for (const role of ROLE_NAMES) if (colours[role]?.length === 9 && !SEE_THROUGH.some((name) => name === role)) context.addIssue({ code: 'custom', path: [role], message: 'this colour can not be see-through' })
}).transform((colours) => Object.fromEntries(ROLE_NAMES.map((role) => [role, colours[role] ?? fallen(colours, fallOf(role))])) as Record<Role, string>)
export type Palette = z.output<typeof palette>

export const CORNERS = ['xs', 'sm', 'md', 'lg', 'xl', 'panel', 'knob'] as const
const shape = z.strictObject({
  corners: z.strictObject({ xs: size(0, 8), sm: size(0, 14), md: size(0, 16), lg: size(0, 20), xl: size(0, 24), panel: size(0, 28), knob: size(0, 999) }),
  density: size(0.875, 1.125),
  sizes: sizes.optional(),
  icons: icons.optional(),
})
const font = z.string().regex(/^[A-Za-z][A-Za-z0-9 -]{0,40}$/, 'write the name of one font')
const type = z.strictObject({
  text: z.array(font).min(1).max(6),
  title: z.array(font).min(1).max(6).optional(),
  code: z.array(font).min(1).max(6),
  strong: z.number().int().min(400).max(800),
  controlCase: z.enum(['none', 'uppercase', 'lowercase']).default('none'),
  controlSpacing: size(-0.02, 0.12).default(0),
  styles: styles.optional(),
})

export const skinSchema = z.strictObject({
  version: z.literal(1, 'this app reads version 1. Update the app to read a newer skin'),
  name: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).max(40),
  title: z.string().min(1).max(40),
  about: z.string().max(200).default(''),
  colours: z.strictObject({ light: palette, dark: palette }).optional(),
  surface: surface.optional(),
  shape: shape.optional(),
  type: type.optional(),
  motion: motion.optional(),
  arrangement: arrangement.optional(),
}).superRefine(({ shape, type }, context) => {
  if (type === undefined) return
  const crowded = crowdedBy(type.strong, type.styles)
  if (crowded !== undefined) context.addIssue({ code: 'custom', path: ['type', 'strong'], message: crowded })
  const wide = type.styles?.initials && initialsIn(type.styles.initials.size, shape)
  if (wide !== undefined) context.addIssue({ code: 'custom', path: ['type', 'styles', 'initials', 'size'], message: wide })
  if (shape?.icons === undefined) return
  const { size: letters, weight = type.strong } = { ...TEXTS.control.own, ...type.styles?.control }
  const message = besideText(shape.icons, { size: letters, weight })
  if (message !== undefined) context.addIssue({ code: 'custom', path: ['shape', 'icons', 'line'], message })
})
export type Skin = z.output<typeof skinSchema>
export interface ReadSkin extends Skin { made?: Surface }
