import { type Change, type Layer, LAYERS, type Looks, MATERIALS, type Material, MATERIAL_NAMES, type Palette, type Recipe, type Ref, restOf, type Role, ROLES, type Skin, STATE_SELECTORS, STATES, type State, type Surface, TONE_KEYS, TONES } from './contract.ts'

export const SKIN_LAYER = 'brne-skin'
export const LAYER_ORDER = `@layer brne-core, ui-sdk, theme, base, components, ${SKIN_LAYER}, utilities;`
const PART_ORDER = `@layer ${SKIN_LAYER}.tone, ${SKIN_LAYER}.base, ${SKIN_LAYER}.look, ${SKIN_LAYER}.fixed;`
const within = (part: 'tone' | 'base' | 'look' | 'fixed', css: string) => `@layer ${SKIN_LAYER}.${part} {\n${css}\n}\n`
export const attribute = (layer: Layer) => `data-skin-${layer}`
const chosen = (skin: Skin, layer: Layer) => `:root[${attribute(layer)}="${skin.name}"]`

export function colourOf(ref: Ref): string {
  if (ref === 'none') return 'transparent'
  if (ref === 'inherit') return 'inherit'
  const [name = '', strength] = ref.split('/')
  const value = name.startsWith('tone.') ? `var(--brne-${name.replace('.', '-')})` : `var(${ROLES[name as Role].reads})`
  return strength === undefined || strength === '100' ? value : `color-mix(in srgb, ${value} ${strength}%, transparent)`
}

const OWN_MUTED = `var(--${ROLES.muted.sets[0]})`
const KEEPS_MUTED: readonly Ref[] = ['inherit', 'text', 'muted', 'tone.ink', 'tone.mark']
export const inks = (ink: Ref) => ({ ink: colourOf(ink), muted: KEEPS_MUTED.includes(ink) ? OWN_MUTED : `color-mix(in srgb, ${colourOf(ink)} 90%, transparent)` })

const px = (value: number) => value === 0 ? '0' : `${String(value)}px`

function sheen(value: Recipe['sheen']): string {
  if (value === null) return 'none'
  const { angle, every, stops } = value
  const unit = every === undefined ? '%' : 'px'
  const place = (at: number) => `${String(every === undefined ? at : at * every / 100)}${unit}`
  return `${every === undefined ? '' : 'repeating-'}linear-gradient(${String(angle)}deg, ${stops.map((stop) => `${colourOf(stop.colour)} ${place(stop.at)}`).join(', ')})`
}

const DRAW: { [Key in keyof Recipe]-?: (value: Recipe[Key], all: Change) => string } = {
  fill: (value) => `background-color: ${colourOf(value)}`,
  sheen: (value) => `background-image: ${sheen(value)}`,
  ink: (value) => `color: ${colourOf(value)}${value === 'muted' || value === 'inherit' ? '' : `; --muted-foreground: ${inks(value).muted}`}`,
  line: (value, { lineSides }) => `border-color: ${lineSides === 'bottom' ? `transparent transparent ${colourOf(value)}` : colourOf(value)}`,
  lineWidth: (value) => `border-width: ${px(value)}`,
  lineStyle: (value) => `border-style: ${value}`,
  lineSides: () => '',
  shadow: (value) => `box-shadow: ${value.length === 0 ? 'none' : value.map((one) => `${one.inset ? 'inset ' : ''}${[one.x, one.y, one.blur, one.spread].map(px).join(' ')} ${colourOf(one.colour)}`).join(', ')}`,
  blur: (value) => `backdrop-filter: ${value === 0 ? 'none' : `blur(${px(value)})`}`,
  shift: ([x, y]) => `translate: ${x === 0 && y === 0 ? 'none' : `${px(x)} ${px(y)}`}`,
}

const keysOf = (recipe: object) => Object.keys(recipe) as (keyof Recipe)[]

function declarations(recipe: Change, keys: Set<keyof Recipe>): string {
  return keysOf(DRAW).filter((key) => keys.has(key)).map((key) => {
    const value = recipe[key]
    if (value === undefined) return ''
    return (DRAW[key] as (value: unknown, all: Change) => string)(value, recipe)
  }).filter((line) => line !== '').join('; ')
}

const BUILDS_ON: Record<State, State[]> = { rest: ['rest'], hover: ['rest', 'hover'], pressed: ['rest', 'hover', 'pressed'], chosen: ['rest', 'chosen'] }

export function recipesOf(name: Material, looks: Looks): [State, Change][] {
  const recipes: Partial<Record<State, Change | undefined>> = { ...looks, rest: restOf(name, looks.rest) }
  return STATES.filter((state) => recipes[state] !== undefined).map((state) => [state, Object.assign({}, ...BUILDS_ON[state].map((step) => recipes[step]))])
}

function materialRules(name: Material, looks: Looks, scope: string): string[] {
  const { rest: _rest, ...changes } = looks
  const moving = new Set(Object.values(changes).flatMap((change) => keysOf(change ?? {})))
  if (moving.has('lineSides')) moving.add('line')
  return recipesOf(name, looks).map(([state, recipe]) => {
    const body = declarations(recipe, state === 'rest' ? new Set(keysOf(recipe)) : moving)
    const rule = (selector: string) => `${scope}.brne-${name}${selector} { ${body} }`
    const rules = STATE_SELECTORS[state].map((selector) => selector.includes(':hover') ? `@media (hover: hover) { ${rule(selector)} }` : rule(selector))
    const label = name === 'choice' && recipe.ink !== undefined ? [`${scope}.brne-choice-label${STATE_SELECTORS[state][0] ?? ''} { ${DRAW.ink(recipe.ink, recipe)} }`] : []
    return [...rules, ...label].join('\n')
  })
}

export function compileSurface(surface: Surface, scope = ''): string {
  return MATERIAL_NAMES.flatMap((name) => surface[name] === undefined ? [] : materialRules(name, surface[name], scope)).join('\n')
}

export function skinTokens(palette: Palette): [string, string][] {
  return (Object.keys(ROLES) as Role[]).flatMap((role) => ROLES[role].sets.map((token): [string, string] => [token, palette[role]]))
}

const block = (selector: string, pairs: [string, string][]) => `${selector} { ${pairs.map(([name, value]) => `--${name}: ${value}`).join('; ')} }`
const fonts = (list: string[], last: string) => [...list.map((name) => `"${name}"`), last].join(', ')

const COMPILE: { [L in Layer]: (value: NonNullable<Skin[L]>, scope: string) => string } = {
  colours: ({ light, dark }, scope) => [
    block(`${scope} body`, skinTokens(light)),
    `@media (prefers-color-scheme: dark) { ${block(`${scope} body`, skinTokens(dark))} }`,
  ].join('\n'),
  surface: (value, scope) => compileSurface(value, `${scope} `),
  shape: ({ corners, density }, scope) => block(`${scope} body`, [
    ...Object.entries(corners).map(([name, value]): [string, string] => [name === 'knob' ? 'bb-radius-knob' : `dsw-radius-${name}`, `${String(value)}px`]),
    ['spacing', `${String(density * 0.25)}rem`],
  ]),
  type: ({ text, title, code, strong, controlCase, controlSpacing }, scope) => [
    block(`${scope} body`, [
      ['dsw-font-family', fonts(text, 'system-ui, sans-serif')],
      ['bb-font-brand', fonts(title ?? text, 'system-ui, sans-serif')],
      ['ds-font-family-code', fonts(code, 'ui-monospace, monospace')],
      ['font-weight-semibold', String(strong)],
    ]),
    `${scope} :is(.brne-raised, .brne-choice, .brne-choice-label) { text-transform: ${controlCase}; letter-spacing: ${String(controlSpacing)}em }`,
  ].join('\n'),
}

export function compileSkin(skin: Skin): string {
  const rules = LAYERS.map((layer) => {
    const value = skin[layer]
    return value === undefined ? '' : (COMPILE[layer] as (value: unknown, scope: string) => string)(value, chosen(skin, layer))
  })
  return `${LAYER_ORDER}\n${PART_ORDER}\n${within('look', rules.filter((rule) => rule !== '').join('\n'))}`
}

const all = (list: Material[], after = '') => list.map((name) => `.brne-${name}${after}`).join(', ')
const toned = MATERIAL_NAMES.filter((name) => MATERIALS[name].toned)

function toneRules(): string {
  const values = (tone: keyof typeof TONES) => TONE_KEYS.map((key): [string, string] => [`brne-tone-${key}`, colourOf(TONES[tone][key])])
  return [
    block(`:where(${all(toned)})`, values('neutral')),
    ...(Object.keys(TONES) as (keyof typeof TONES)[]).map((tone) => block(`.brne-tone-${tone}`, values(tone))),
  ].join('\n')
}

const OUTSIDE: Material[] = ['plate', 'overlay', 'raised', 'thumb']
const INSIDE: Material[] = ['well', 'track']
const CHOSEN_CHOICE = `.brne-choice${STATE_SELECTORS.chosen[0] ?? ''}`

function fixedRules(): string {
  const depth = `${all([...OUTSIDE, ...INSIDE, 'flat', 'choice', 'meter', 'note'])}`
  return [
    `:is(${all(['well', 'track', 'raised'])})[aria-invalid=true] { border-color: var(--destructive-text) }`,
    `@media (prefers-reduced-transparency: reduce) { ${depth} { box-shadow: none; backdrop-filter: none } .brne-overlay { background-color: var(--popover) } }`,
    `@media (prefers-contrast: more) { ${all(OUTSIDE)}, ${CHOSEN_CHOICE} { box-shadow: 0 0 0 1px var(--foreground) } ${all(INSIDE)} { box-shadow: inset 0 0 0 1px var(--foreground) } }`,
    `@media (forced-colors: active) { ${depth} { box-shadow: none; background-image: none } ${all([...OUTSIDE, ...INSIDE])}, ${CHOSEN_CHOICE} { border: 1px solid CanvasText } }`,
  ].join('\n')
}

export function compileBase(base: Skin): string {
  if (base.surface === undefined) throw new Error('skin: the base look needs a surface')
  const missing = MATERIAL_NAMES.filter((name) => base.surface?.[name] === undefined)
  if (missing.length > 0) throw new Error(`skin: the base look has no ${missing.join(', ')}`)
  return [
    `${PART_ORDER}\n`,
    within('tone', toneRules()),
    within('base', compileSurface(base.surface)),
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
