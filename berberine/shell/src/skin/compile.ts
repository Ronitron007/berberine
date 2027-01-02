import { ARRANGED, formRules, ownForms } from './arrange.ts'
import { type Change, fallOf, laidOf, lastOf, type Layer, LAYERS, type Looks, lookOf, MATERIALS, type Material, MATERIAL_NAMES, type Moment, mutedOf, type Palette, type ReadSkin, buildsOn, CHOSEN, isChosen, momentOf, selectorsOf, spansOf, type Recipe, recipesOf, type Ref, type Role, ROLES, marksInItsInk, seesThrough, type Skin, type State, type Surface, TONE_KEYS, TONES } from './contract.ts'
import { apart, readColour } from './colour.ts'
import { iconRule } from './icons.ts'
import { fontFaces } from './fonts.ts'
import { type Curve, type Motion } from './motion.ts'
import { lengths } from './sizes.ts'
import { EXCEPTIONS, ratioOf, TEXT_NAMES, TEXTS, textClass, type TextStyle } from './text.ts'

export const SKIN_LAYER = 'brne-skin'
export const LAYER_ORDER = `@layer brne-core, ui-sdk, theme, base, components, ${SKIN_LAYER}, utilities;`
const PART_ORDER = `@layer ${SKIN_LAYER}.tone, ${SKIN_LAYER}.base, ${SKIN_LAYER}.look, ${SKIN_LAYER}.fixed;`
const within = (part: 'tone' | 'base' | 'look' | 'fixed', css: string) => `@layer ${SKIN_LAYER}.${part} {\n${css}\n}\n`
export const attribute = (layer: Layer) => `data-skin-${layer}`
const chosen = (skin: Skin, layer: Layer) => `:root[${attribute(layer)}="${skin.name}"]`

export function roleValue(role: Role): string {
  const falls = fallOf(role)
  return falls === undefined ? `var(${ROLES[role].reads})` : `var(${ROLES[role].reads}, ${falls === 'none' ? 'transparent' : roleValue(falls)})`
}

export function colourOf(ref: Ref, valueOf: (role: Role) => string = roleValue): string {
  if (ref === 'none') return 'transparent'
  if (ref === 'inherit') return 'inherit'
  const laid = laidOf(ref)
  if (laid !== undefined) return `color-mix(in srgb, ${colourOf(laid.top, valueOf)} ${String(laid.share)}%, ${colourOf(laid.below, valueOf)})`
  const [name = '', strength] = ref.split('/')
  const value = name.startsWith('tone.') ? `var(--brne-${name.replace('.', '-')})` : valueOf(name as Role)
  return strength === undefined || strength === '100' ? value : `color-mix(in srgb, ${value} ${strength}%, transparent)`
}

const MUTED_AROUND = 'var(--muted-foreground)'

const facing = (width: string) => `calc(var(--brne-faces-start, 0) * ${width}) 0 calc(var(--brne-faces-end, 0) * ${width})`
const px = (value: number) => value === 0 ? '0' : `${String(value)}px`

export function sheenOf(value: Recipe['sheen'], paint: (ref: Ref) => string): string {
  if (value === null) return 'none'
  const { angle, every, stops } = value
  const unit = every === undefined ? '%' : 'px'
  const place = (at: number) => `${String(every === undefined ? at : at * every / 100)}${unit}`
  return `${every === undefined ? '' : 'repeating-'}linear-gradient(${String(angle)}deg in srgb, ${stops.map((stop) => `${paint(stop.colour)} ${place(stop.at)}`).join(', ')})`
}

export const shadowOf = (value: Recipe['shadow'], paint: (ref: Ref) => string) => value.length === 0 ? 'none' : value.map((one) => `${one.inset ? 'inset ' : ''}${[one.x, one.y, one.blur, one.spread].map(px).join(' ')} ${paint(one.colour)}`).join(', ')
export const blurOf = (value: number) => value === 0 ? 'none' : `blur(${px(value)})`

const DRAW: { [Key in keyof Recipe]-?: (value: Recipe[Key], all: Change) => string } = {
  fill: (value) => `background-color: ${colourOf(value)}`,
  sheen: (value) => `background-image: ${sheenOf(value, (ref) => colourOf(ref))}`,
  ink: (value, { fill = 'none' }) => value === 'inherit' || (value === 'muted' && fill === 'none')
    ? `color: ${value === 'muted' ? MUTED_AROUND : 'inherit'}; --muted-foreground: inherit`
    : `color: ${colourOf(value)}; --muted-foreground: ${colourOf(mutedOf(value))}`,
  line: (value, { lineSides }) => `border-color: ${lineSides === 'bottom' ? `transparent transparent ${colourOf(value)}` : colourOf(value)}`,
  lineWidth: (value, { lineSides }) => `border-width: ${lineSides === 'facing' ? facing(`${String(value)}px`) : px(value)}; --brne-line: ${String(value)}px`,
  lineStyle: (value) => `border-style: ${value}`,
  lineSides: () => '',
  shadow: (value) => `box-shadow: ${shadowOf(value, (ref) => colourOf(ref))}`,
  blur: (value) => `backdrop-filter: ${blurOf(value)}`,
  corner: (value) => `--brne-corner: ${px(value)}`,
  underline: (value) => `text-decoration-line: ${value ? 'underline' : 'none'}`,
  shift: ([x, y]) => `translate: ${x === 0 && y === 0 ? 'none' : `${px(x)} ${px(y)}`}`,
}

const keysOf = (recipe: object) => Object.keys(recipe) as (keyof Recipe)[]

function declarations(recipe: Change, keys: Set<keyof Recipe>): string {
  return keysOf(DRAW).filter((key) => keys.has(key)).map((key) => {
    const value = recipe[key]
    if (value === undefined) return key === 'corner' ? '--brne-corner: initial' : ''
    return (DRAW[key] as (value: unknown, all: Change) => string)(value, recipe)
  }).filter((line) => line !== '').join('; ')
}

export function onTheCard(fill: Ref): Ref {
  const laid = laidOf(fill)
  if (laid !== undefined) return [onTheCard(laid.below), `${laid.top}/${String(laid.share)}`].join('+') as Ref
  if (fill === 'none') return 'card'
  return seesThrough({ fill }) ? `card+${fill}` as Ref : fill
}
const SOLID: readonly Material[] = ['plate', 'overlay', 'well', 'track', 'bar', 'check', 'tip', 'dialog']
const hasBody = ({ fill = 'none', sheen: over = null, shadow = [], lineWidth = 0, lineSides }: Change) => fill !== 'none' || over !== null || shadow.length > 0 || (lineWidth > 0 && lineSides !== 'facing')
const BODY_ROOM = 'padding: var(--brne-bar-ends, calc(var(--spacing) * 2)) var(--brne-bar-side, calc(var(--spacing) * 2))'

const UNDER_THE_POINTER: readonly Moment[] = ['hover', 'pressed']
function held(name: Material, looks: Looks, state: State, { shift = [0, 0] }: Change): [look: string, inside: string][] {
  if (!MATERIALS[name].shifts || state === 'rest') return []
  const path = buildsOn(state).filter((step) => step !== 'rest' || !isChosen(state))
  const spans = spansOf(name, looks, path)
  if (!UNDER_THE_POINTER.some((moment) => moment === momentOf(state)) || spans.every(({ least, most }) => least === most)) return [['content: none', '::after']]
  const beyond = (reach: number) => `calc(${String(-reach)}px - var(--brne-line, 0px))`
  const [across, down] = spans.map(({ least, most }, axis) => ({ before: (shift[axis] ?? 0) - least, after: most - (shift[axis] ?? 0) }))
  const inset = [down?.before, across?.after, down?.after, across?.before].map((reach = 0) => beyond(reach)).join(' ')
  return [...(shift.every((step) => step === 0) ? [['translate: 0 0', ''] as [string, string]] : []), [`content: ""; position: absolute; inset: ${inset}`, '::after']]
}

const AS_ITS_WORDS = '--bb-focus: currentColor'
function markColour(name: Material, state: State, recipe: Change, chosen: Change | undefined): string {
  if (recipe.ink !== undefined && marksInItsInk(name, state, recipe)) return `--bb-focus: ${colourOf(recipe.ink)}`
  if (chosen !== undefined && isChosen(state) && marksInItsInk(name, 'chosen', chosen)) return AS_ITS_WORDS
  return name === 'row' && state === 'chosen' ? `--bb-focus: ${colourOf('focus')}` : ''
}

function materialRules(name: Material, looks: Looks, scope: string): string[] {
  const { rest: _rest, ...changes } = looks
  const moving = new Set(Object.values(changes).flatMap((change) => keysOf(change ?? {})))
  if (moving.has('lineSides')) for (const key of ['line', 'lineWidth'] as const) moving.add(key)
  const recipes = recipesOf(name, looks)
  const chosen = recipes.find(([state]) => state === 'chosen')?.[1]
  return recipes.map(([state, recipe]) => {
    const body = declarations(recipe, state === 'rest' ? new Set(keysOf(recipe)) : recipe.ink === 'muted' && moving.has('fill') ? new Set([...moving, 'ink'] as const) : moving)
    const { outermost } = MATERIALS[name]
    const rules = (part: string, look: string, inside = '') => look === '' ? [] : selectorsOf(name, state).map((selector) => {
      const rule = `${scope}.brne-${part}${outermost ? `:where(:not(.brne-${part} *))` : ''}${selector}${inside} { ${look} }`
      return selector.includes(':hover') ? `@media (hover: hover) { ${rule} }` : rule
    })
    const mark = markColour(name, state, recipe, chosen)
    const label = name === 'choice' && recipe.ink !== undefined ? rules('choice-label', [DRAW.ink(recipe.ink, recipe), mark].filter((line) => line !== '').join('; ')) : []
    const full = SOLID.includes(name) && seesThrough(recipe) ? DRAW.fill(onTheCard(recipe.fill ?? 'none'), recipe) : ''
    const overText = name === 'plate' && state === 'rest' ? rules(name, full, '.brne-over') : []
    const covers = name === 'flat' && state === 'chosen' && mark !== '' ? rules(name, AS_ITS_WORDS, ' > [data-covers]') : []
    const solid = rules(name, full).map((rule) => `@media (prefers-reduced-transparency: reduce) { ${rule} }`)
    const room = outermost && state === 'rest' && hasBody(recipe) ? rules(name, BODY_ROOM) : []
    return [...rules(name, body), ...rules(name, mark), ...covers, ...overText, ...room, ...label, ...solid, ...held(name, looks, state, recipe).flatMap(([look, inside]) => rules(name, look, inside))].join('\n')
  }).filter((rule) => rule !== '')
}

export function compileSurface(surface: Surface, scope = ''): string {
  return MATERIAL_NAMES.flatMap((name) => surface[name] === undefined ? [] : materialRules(name, surface[name], scope)).join('\n')
}

export function skinTokens(palette: Palette): [string, string][] {
  return (Object.keys(ROLES) as Role[]).flatMap((role) => ROLES[role].sets.map((token): [string, string] => [token, palette[role]]))
}

export const block = (selector: string, pairs: [string, string][]) => `${selector} { ${pairs.map(([name, value]) => `--${name}: ${value}`).join('; ')} }`
const fonts = (list: string[], last: string) => [...list.map((name) => `"${name}"`), last].join(', ')

function barLayers(bar: Looks | undefined, body: string): string[] {
  if (bar === undefined) return []
  const under = seesThrough(lastOf(bar))
  const over = under || [bar.rest, bar.inactive ?? {}, lastOf(bar)].some(({ shadow = [] }) => shadow.some(({ inset }) => !inset))
  const given = [...(over ? ['--brne-bar-over'] : []), ...(under ? ['--brne-bar-under'] : [])]
  const all = (value: string) => `${body} { ${given.map((name) => `${name}: ${value}`).join('; ')} }`
  return given.length === 0 ? [] : [all('1'), `@media (prefers-reduced-transparency: reduce), (forced-colors: active), print { ${all('initial')} }`]
}

const LEADING = TEXT_NAMES.filter((name) => TEXTS[name].font === 'title')
export const TITLE_FONT = 'font-family: var(--bb-font-brand)'
const lines = (of: [property: string, value: string | undefined][]) => of.flatMap(([property, value]) => value === undefined ? [] : [`${property}: ${value}`]).join('; ')
const em = (value: number | undefined) => value === undefined ? undefined : `${String(value)}em`
const rem = (size: number) => `${String(size / 16)}rem`
const styleLines = ({ size, line, weight, spacing }: TextStyle) => lines([['font-size', rem(size)], ['line-height', line === undefined ? undefined : ratioOf(line, size)], ['font-weight', weight === undefined ? undefined : String(weight)], ['letter-spacing', em(spacing)]])

function ownText(): string {
  return [
    ...TEXT_NAMES.map((name) => {
      const { size, line, strong } = { line: undefined, strong: false, ...TEXTS[name].own }
      return `.${textClass(name)} { ${lines([['font-size', rem(size)], ['line-height', line === undefined ? undefined : ratioOf(line, size)], ['font-weight', strong ? 'var(--font-weight-semibold, 600)' : undefined]])} }`
    }),
    ...Object.entries(EXCEPTIONS).map(([part, own]) => {
      const { size, line, weight, spacing, font } = { size: undefined, line: undefined, weight: undefined, spacing: undefined, font: undefined, ...own }
      return `.brne-own-${part} { ${[...(font === undefined ? [] : [TITLE_FONT]), lines([['font-size', typeof size === 'number' ? rem(size) : size], ['line-height', line], ['font-weight', weight === undefined ? undefined : String(weight)], ['letter-spacing', em(spacing)]])].filter((rule) => rule !== '').join('; ')} }`
    }),
  ].join('\n')
}

const ms = (time: number) => `${String(time)}ms`
const bezier = (curve: Curve) => `cubic-bezier(${curve.join(', ')})`
const TODAY = { time: ms(100), curve: bezier([0.4, 0, 0.2, 1]) }
const AWAY = ':where([data-starting-style], [data-ending-style])'
const FROM_ITS_CONTROL = { bottom: [0, -1], top: [0, 1], right: [-1, 0], left: [1, 0] } as const

function ownMotion(): string {
  const pace = (step: 'panel' | 'leave') => `transition-duration: var(--brne-${step}-time, ${TODAY.time}); transition-timing-function: var(--brne-${step}-curve, ${TODAY.curve})`
  return [
    `.brne-enter { transition-property: opacity, transform; ${pace('panel')} }`,
    `.brne-enter:where([data-ending-style]) { ${pace('leave')} }`,
    `.brne-enter${AWAY} { opacity: 0 }`,
  ].join('\n')
}

const BUSY_MARK = 'min(var(--brne-icon-normal, calc(var(--spacing) * 4)), 100% - 4px)'
const busyMark = [
  '.brne-busy { position: relative; -webkit-text-fill-color: transparent; text-decoration-color: transparent }',
  '.brne-busy > * { opacity: 0 }',
  `.brne-busy::before { content: ""; position: absolute; inset: 0; margin: auto; height: ${BUSY_MARK}; aspect-ratio: 1; border: 2px solid; border-top-color: transparent; border-radius: 50% }`,
  '@keyframes brne-turn { to { rotate: 1turn } }',
  '@media (prefers-reduced-motion: no-preference) { .brne-busy::before { animation: brne-turn 1s linear infinite } }',
].join('\n')

const NEAR = '.brne-group:where(:focus-within) { isolation: isolate } .brne-group > :where(:focus-visible, :has(:focus-visible)) { z-index: 1 }'

function entryRules(entry: Motion['panel']['entry'], scope: string): string[] {
  const popup = `${scope} .brne-overlay.brne-enter`
  if (entry.kind === 'fade') return []
  if (entry.kind === 'grow') return [`${popup} { transform-origin: var(--transform-origin, center) }`, `${popup}${AWAY} { transform: scale(${String(entry.from)}) }`]
  const from = ([x, y]: readonly [number, number]) => `transform: translate(${px(x * entry.by)}, ${px(y * entry.by)})`
  return [`${popup}${AWAY} { ${from([0, 1])} }`, ...Object.entries(FROM_ITS_CONTROL).map(([side, away]) => `${popup}${AWAY}:where([data-side=${side}]) { ${from(away)} }`)]
}

const arriveRules = ({ time, curve, entry }: NonNullable<Motion['arrive']>, scope: string) => [
  '@keyframes brne-arrive { from { opacity: 0; transform: translate(0, var(--brne-arrive-from)) } }',
  `${scope} .brne-arrive { --brne-arrive-from: ${entry.kind === 'slide' ? `-${px(entry.by)}` : '0px'}; animation: brne-arrive ${ms(time)} ${bezier(curve)} }`,
]
const chartRules = ({ time, curve }: NonNullable<Motion['chart']>, scope: string) => [
  block(`${scope} body`, [['brne-chart-time', ms(time)], ['brne-chart-curve', bezier(curve)]]),
  `@media (prefers-reduced-motion: no-preference) { ${scope} .recharts-tooltip-wrapper[style*=transition] { transition-duration: ${ms(time)} !important; transition-timing-function: ${bezier(curve)} !important } }`,
]

const PALEST_CELL = { share: 12, stands: 0.04, most: 60 }
function palestCell({ series1, card }: Palette): [string, string] {
  const needed = Math.ceil(100 * PALEST_CELL.stands / apart(readColour(series1), readColour(card)))
  return ['brne-heat-least', `${String(Math.min(PALEST_CELL.most, Math.max(PALEST_CELL.share, needed)))}%`]
}

const COMPILE: { [L in Layer]: (value: NonNullable<Skin[L]>, scope: string) => string } = {
  colours: ({ light, dark }, scope) => [
    block(`${scope} body`, [...skinTokens(light), palestCell(light)]),
    `@media (prefers-color-scheme: dark) { ${block(`${scope} body`, [...skinTokens(dark), palestCell(dark)])} }`,
  ].join('\n'),
  surface: (value, scope) => [compileSurface(value, `${scope} `), ...barLayers(value.bar, `${scope} body`), ...(value.fade === undefined ? [] : [block(`${scope} body`, [['brne-fade', `${String(value.fade)}%`]])])].join('\n'),
  shape: ({ corners, density, sizes = {}, icons }, scope) => [block(`${scope} body`, [
    ...Object.entries(corners).map(([name, value]): [string, string] => [name === 'knob' ? 'bb-radius-knob' : `dsw-radius-${name}`, `${String(value)}px`]),
    ['spacing', `${String(density * 0.25)}rem`],
    ...lengths(sizes, 'brne'),
    ...lengths(icons?.sizes ?? {}, 'brne-icon'),
  ]), ...(icons === undefined ? [] : [iconRule(icons, scope)])].join('\n'),
  type: ({ text, title, code, strong, controlCase, controlSpacing, styles = {} }, scope) => [
    ...fontFaces([...text, ...title ?? [], ...code]),
    block(`${scope} body`, [
      ['dsw-font-family', fonts(text, 'system-ui, sans-serif')],
      ['bb-font-brand', fonts(title ?? text, 'system-ui, sans-serif')],
      ['ds-font-family-code', fonts(code, 'ui-monospace, monospace')],
      ['font-weight-semibold', String(strong)],
    ]),
    `${scope} :is(.brne-raised, .brne-choice, .brne-choice-label) { text-transform: ${controlCase}; letter-spacing: ${String(controlSpacing)}em }`,
    `${scope} :is(${LEADING.map((name) => `.${textClass(name)}`).join(', ')}) { ${TITLE_FONT} }`,
    ...TEXT_NAMES.flatMap((name) => styles[name] === undefined ? [] : [`${name === 'body' ? `${scope} body, ` : ''}${scope} .${textClass(name)} { ${styleLines(styles[name])} }`]),
  ].join('\n'),
  motion: ({ control, panel, leave, arrive, chart }, scope) => [
    block(`${scope} body`, [
      ['default-transition-duration', ms(control.time)],
      ['default-transition-timing-function', bezier(control.curve)],
      ...Object.entries({ control, panel, leave }).flatMap(([name, { time, curve }]): [string, string][] => [[`brne-${name}-time`, ms(time)], [`brne-${name}-curve`, bezier(curve)]]),
    ]),
    ...entryRules(panel.entry, scope),
    ...(arrive === undefined ? [] : arriveRules(arrive, scope)),
    ...(chart === undefined ? [] : chartRules(chart, scope)),
  ].join('\n'),
  arrangement: (forms, scope) => ARRANGED.flatMap((name) => forms[name] === undefined ? [] : formRules(name, forms[name], `${scope} `)).join('\n'),
}

const OWN_CORNER = '@property --brne-corner { syntax: "*"; inherits: false }\n'

function pageGround(skin: Skin): string {
  const side = skin.shape?.sizes?.page?.side
  return side === undefined ? '' : `@layer brne-core { ${chosen(skin, 'shape')} .brne-surface { padding: ${px(side)} !important } }\n`
}

export function compileSkin({ made, ...skin }: ReadSkin): string {
  const worn = made === undefined ? skin : { ...skin, surface: made }
  const rules = LAYERS.map((layer) => {
    const value = worn[layer]
    return value === undefined ? '' : (COMPILE[layer] as (value: unknown, scope: string) => string)(value, chosen(skin, layer))
  })
  return `${LAYER_ORDER}\n${PART_ORDER}\n${OWN_CORNER}${pageGround(skin)}${within('look', rules.filter((rule) => rule !== '').join('\n'))}`
}

const all = (list: readonly Material[], after = '') => list.map((name) => `.brne-${name}${after}`).join(', ')
const toned = MATERIAL_NAMES.filter((name) => MATERIALS[name].tones.length > 1)

function toneRules(): string {
  const values = (tone: keyof typeof TONES) => TONE_KEYS.map((key): [string, string] => [`brne-tone-${key}`, colourOf(TONES[tone][key])])
  return [
    block(`:where(${all(toned)})`, values('neutral')),
    ...(Object.keys(TONES) as (keyof typeof TONES)[]).map((tone) => block(`.brne-tone-${tone}`, values(tone))),
  ].join('\n')
}

const OUTSIDE: Material[] = ['plate', 'overlay', 'raised', 'thumb']
const INSIDE: Material[] = ['well', 'track']
const CHOSEN_CHOICE = `.brne-choice${CHOSEN}`
const CHOSEN_ROW = `.brne-flat${CHOSEN}`

const LEAST_TARGET = 24
const [target, half] = [px(LEAST_TARGET), px(LEAST_TARGET / 2)]
const reach = `.brne-reach::before { content: ""; float: inline-start; flex: none; align-self: center; width: ${target}; min-width: 100%; height: ${target}; margin-block: -${half}; margin-inline: min(0px, 50% - ${half}) min(-100%, -50% - ${half}) }`

const flatWithoutGlass = `@media (prefers-reduced-transparency: reduce) { ${all([...OUTSIDE, ...INSIDE])} { box-shadow: none } }`

function fixedRules(): string {
  const depth = all([...OUTSIDE, ...INSIDE, 'flat', 'link', 'choice', 'meter', 'note', 'bar'])
  const edge = (colour: string) => `.brne-bar:where([data-brne=page-top], [data-brne=page-bottom]) { border-width: ${facing('max(var(--brne-line, 0px), 1px)')} !important; border-style: solid !important; border-color: ${colour} !important }`
  const boxed = `${all([...OUTSIDE, ...INSIDE, 'note'])}, ${CHOSEN_CHOICE}`
  return [
    `:is(${all(['well', 'track', 'raised', 'flat', 'note'])})[aria-invalid=true] { border-color: var(--destructive-text) !important }`,
    `@media (prefers-reduced-motion: reduce) { ${all(MATERIAL_NAMES)} { transition-property: color, background-color, border-color, outline-color, box-shadow, fill, stroke !important } .brne-enter { transition-property: none !important; transform: none !important } .brne-arrive { animation: none !important } }`,
    `@media (prefers-reduced-transparency: reduce) { ${depth} { backdrop-filter: none !important } }`,
    `@media (prefers-contrast: more) { ${all(OUTSIDE)}, ${CHOSEN_CHOICE} { box-shadow: 0 0 0 1px var(--foreground) !important } ${all(INSIDE)} { box-shadow: inset 0 0 0 1px var(--foreground) !important } ${edge('var(--foreground)')} }`,
    `@media (forced-colors: active) { ${depth} { box-shadow: none !important; background-image: none !important; backdrop-filter: none !important } ${boxed} { border: 1px solid CanvasText !important } ${CHOSEN_ROW}:not(:focus-visible) { outline: 1px solid CanvasText !important; outline-offset: -1px !important } ${edge('CanvasText')} .brne-meter { background-color: Highlight !important; forced-color-adjust: none !important } }`,
  ].join('\n')
}

export function compileBase(base: Skin): string {
  if (base.surface === undefined) throw new Error('skin: the base look needs a surface')
  const { surface: given } = base
  const missing = MATERIAL_NAMES.filter((name) => lookOf(given, name) === undefined)
  if (missing.length > 0) throw new Error(`skin: the base look has no ${missing.join(', ')}`)
  return [
    `${PART_ORDER}\n`,
    within('tone', toneRules()),
    within('base', [compileSurface(base.surface), flatWithoutGlass, reach, ownText(), ownMotion(), busyMark, NEAR, ownForms()].join('\n')),
    within('fixed', fixedRules()),
  ].join('')
}

export type Mix = Partial<Record<Layer, string>>

export function wear(root: HTMLElement, mix: Mix): void {
  for (const layer of LAYERS) {
    const name = mix[layer]
    if (name === undefined) root.removeAttribute(attribute(layer))
    else root.setAttribute(attribute(layer), name)
  }
}
