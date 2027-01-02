import { block, blurOf, colourOf, LAYER_ORDER, onTheCard, roleValue, shadowOf, sheenOf, SKIN_LAYER, TITLE_FONT } from './compile.ts'
import { type Change, lookOf, type Material, recipesOf, type Ref, type Role, ROLE_NAMES, ROLES, selectorsOf, type Skin, type State, type Surface, type Tone, type TONE_KEYS, TONES } from './contract.ts'
import { ratioOf, type TextName } from './text.ts'

export const OLD_PAGE = 'data-skin-old-page'
const OVER_UTILITIES = 'brne-old-page'

const kept = (role: Role) => `--brne-role-${role.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
const keptValue = (role: Role) => `var(${kept(role)})`

const paintIn = (tone: Tone) => (ref: Ref): string => {
  const [name = '', strength] = ref.split('/')
  if (!name.startsWith('tone.')) return colourOf(ref, keptValue)
  const value = colourOf(TONES[tone][name.slice('tone.'.length) as (typeof TONE_KEYS)[number]], keptValue)
  return strength === undefined ? value : `color-mix(in srgb, ${value} ${strength}%, transparent)`
}

type Reads = Partial<Record<'fill' | 'line' | 'ink' | 'hover' | 'pressed', string>>
interface OldPart { at: string, is: Material, tone?: Tone, as?: 'rest' | 'chosen' | 'scrolled', reads: Reads, holds?: boolean }

const CONTROL: Reads = { fill: '--card', line: '--input', hover: '--accent', pressed: '--well' }
const ACCENT: Reads = { fill: '--primary', line: '--primary-border', ink: '--primary-foreground' }
const BOX: Reads = { fill: '--card', line: '--input' }
const POPUP: Reads = { fill: '--popover', line: '--input', ink: '--popover-foreground' }
const FIELD: Reads = { fill: '--well', line: '--input' }
const KNOB: Reads = { fill: '--foreground', line: '--thumb-border' }
const SEGMENTS = '[data-brne=segmented-control]'
const badge = (variant: string) => `[data-slot=badge][data-variant=${variant}]`

const PARTS: readonly OldPart[] = [
  { at: '.bg-card.brne-raised', is: 'plate', reads: BOX, holds: true },
  { at: '.bg-popover.brne-raised', is: 'overlay', reads: POPUP, holds: true },
  { at: '.brne-well', is: 'well', reads: FIELD },
  { at: '.brne-accent', is: 'raised', tone: 'accent', reads: ACCENT },
  { at: ':is(button, [data-slot=button]).bg-card.brne-raised', is: 'raised', reads: CONTROL },
  { at: '.bg-secondary.brne-raised', is: 'raised', tone: 'quiet', reads: { fill: '--secondary', line: '--input' } },
  { at: '.bg-destructive.brne-raised', is: 'raised', tone: 'danger', reads: { fill: '--destructive', ink: '--destructive-foreground' } },
  { at: '[data-brne=toggle][data-pressed].brne-raised', is: 'raised', as: 'chosen', reads: ACCENT },
  { at: '[data-brne=chip]', is: 'note', reads: CONTROL },
  { at: '[data-brne=chip][data-pressed]', is: 'note', as: 'chosen', reads: ACCENT },
  { at: '[data-brne=dialog-content].brne-raised', is: 'dialog', reads: POPUP, holds: true },
  { at: '[data-brne=tooltip].brne-raised', is: 'tip', reads: POPUP },
  { at: `:is([role=tablist], ${SEGMENTS} *).brne-well`, is: 'track', reads: FIELD },
  { at: `:is([data-slot=progress], [data-brne=slider] *, [data-brne=player-bar-slider] *).brne-well`, is: 'track', reads: FIELD },
  { at: '[data-slot=tabs-trigger][data-state=active]', is: 'choice', as: 'chosen', reads: { fill: '--background', line: '--input' } },
  { at: '[role=tab].bg-card.brne-raised', is: 'choice', as: 'chosen', reads: BOX },
  { at: `${SEGMENTS} .bg-card.brne-raised`, is: 'choice', as: 'chosen', reads: BOX },
  { at: '[data-slot=tabs-trigger]:not([data-state=active], :hover)', is: 'choice', reads: { ink: '--foreground' } },
  { at: '[data-slot=checkbox]', is: 'check', reads: FIELD },
  { at: '[data-slot=checkbox][data-state=checked]', is: 'check', as: 'chosen', reads: ACCENT },
  { at: '[data-slot=switch].brne-well', is: 'check', reads: FIELD },
  { at: '[data-slot=switch][data-state=checked]', is: 'check', as: 'chosen', reads: ACCENT },
  { at: '[data-slot=switch-thumb]', is: 'knob', reads: KNOB },
  { at: '[data-slot=switch-thumb][data-state=checked]', is: 'knob', as: 'chosen', reads: { fill: '--primary-foreground', line: '--primary-border' } },
  { at: ':is([data-brne=slider-thumb], [data-brne=player-bar-thumb])', is: 'handle', reads: KNOB },
  { at: '[data-brne=list-row].brne-well', is: 'flat', as: 'chosen', reads: { fill: '--well' } },
  { at: ':is([data-brne=page-top], [data-brne=page-bottom])', is: 'bar', as: 'scrolled', reads: { line: '--input' }, holds: true },
  { at: badge('default'), is: 'note', tone: 'accent', reads: ACCENT },
  { at: badge('secondary'), is: 'note', tone: 'quiet', reads: { fill: '--secondary', line: '--input' } },
  { at: badge('destructive'), is: 'note', tone: 'danger', reads: { fill: '--destructive', ink: '--destructive-foreground' } },
  { at: `${badge('outline')}:not([class*=" bg-"])`, is: 'note', tone: 'clear', reads: { fill: 'background-color', line: '--input' } },
  { at: badge('success'), is: 'note', tone: 'success', reads: { fill: '--success-fill', line: '--success-border' } },
  { at: badge('warning'), is: 'note', tone: 'warning', reads: { fill: '--warning-fill', line: '--warning-border' } },
  { at: badge('info'), is: 'note', tone: 'info', reads: { fill: '--info-fill', line: '--info-border' } },
  { at: '[data-slot=alert]', is: 'note', reads: BOX, holds: true },
  { at: '[data-slot=alert].bg-success-fill', is: 'note', tone: 'success', reads: { fill: '--success-fill', line: '--success-border' }, holds: true },
  { at: '[data-slot=alert].bg-warning-fill', is: 'note', tone: 'warning', reads: { fill: '--warning-fill', line: '--warning-border' }, holds: true },
  { at: '[data-slot=alert].bg-info-fill', is: 'note', tone: 'info', reads: { fill: '--info-fill', line: '--info-border' }, holds: true },
  { at: '[data-slot=alert].border-destructive-text', is: 'note', tone: 'error', reads: { fill: '--card', line: 'border-color' }, holds: true },
]

const WORDS: readonly { at: string, sm?: TextName, xs?: TextName }[] = [
  { at: ':is([data-brne=list-row], [data-brne=status-card], [data-brne=empty], [data-brne=stat], [data-brne=text], [data-brne=message], [data-slot=table], [data-slot=card-description], [data-slot=alert-description], [data-brne=popover-content], [data-brne=dialog-content], [data-brne=collapsible-panel])', sm: 'body', xs: 'caption' },
  { at: ':is([data-slot=input], [data-brne=textarea-control], [data-brne=select-trigger], [data-brne=combobox-input], [data-brne=number-input] input, [data-brne=date-picker] input)', sm: 'field' },
  { at: ':is([data-slot=button], [data-slot=tabs-trigger], [data-brne=toggle], [data-brne=segmented-control-item], [data-brne=popover-trigger], [data-brne=dialog-trigger], [data-brne=collapsible-trigger], [data-brne=closable-tabs] [role=tab])', sm: 'control', xs: 'controlSmall' },
]
const TITLES = ':is([data-slot=card-title], [data-brne=status-card-title], [data-brne=stat-value], [data-brne=dialog-content] h2)'

const NEW_NAMES = ['control', 'chosen', 'divider', 'errorNote', 'errorNoteLine', 'clearFill'] as const satisfies Role[]

function lookIn(surface: Surface, { is, as = 'rest' }: OldPart): (state?: 'hover' | 'pressed') => Change {
  const looks = lookOf(surface, is)
  if (looks === undefined) throw new Error(`skin: an old page needs a look for ${is}`)
  const recipes = new Map<State, Change>(recipesOf(is, looks))
  const still = recipes.get(as) ?? recipes.get('rest') ?? {}
  return (state) => state === undefined ? still : recipes.get(as === 'chosen' ? `chosen.${state}` : state) ?? still
}

const lineOf = ({ line = 'none', lineWidth = 0 }: Change): Ref => lineWidth === 0 ? 'none' : line

function partRules(surface: Surface, scope: string, part: OldPart): { below: string, over: string } {
  const look = lookIn(surface, part)
  const paint = paintIn(part.tone ?? 'neutral')
  const { ink = 'inherit' } = look()
  const values: Record<keyof Reads, Ref> = { fill: look().fill ?? 'none', line: lineOf(look()), ink, hover: look('hover').fill ?? 'none', pressed: look('pressed').fill ?? 'none' }
  const given = (Object.entries(part.reads) as [keyof Reads, string][]).filter(([key]) => values[key] !== 'inherit').map(([key, name]) => [name, paint(values[key])] as const)
  const own = given.filter(([name]) => name.startsWith('--')).map(([name, value]) => `${name}: ${value}`)
  const drawn = given.filter(([name]) => !name.startsWith('--')).map(([name, value]) => `${name}: ${value}`)
  const depth = ({ shadow = [], sheen = null }: Change) => [`box-shadow: ${shadowOf(shadow, paint)}`, ...(sheen === null ? [] : [`background-image: ${sheenOf(sheen, paint)}`])].join('; ')
  const { blur = 0 } = look()
  const over = [`${scope} ${part.at} { ${[...drawn, depth(look()), ...(blur === 0 ? [] : [`backdrop-filter: ${blurOf(blur)}`])].join('; ')} }`]
  for (const state of ['hover', 'pressed'] as const) {
    if (depth(look(state)) === depth(look())) continue
    for (const selector of selectorsOf(part.is, state)) over.push(`${scope} ${part.at}${selector} { ${depth(look(state))} }`)
  }
  return {
    below: [
      ...(part.holds === true ? [`:where(${scope} ${part.at}) > * { --input: ${keptValue('line')} }`] : []),
      `${scope} ${part.at} { ${own.join('; ')} }`,
    ].join('\n'),
    over: over.join('\n'),
  }
}

function wordRules({ styles = {} }: NonNullable<Skin['type']>, scope: string): string[] {
  const size = (name: 'sm' | 'xs', text: TextName | undefined): [string, string][] => {
    const style = text === undefined ? undefined : styles[text]
    if (style?.line === undefined) return []
    return [[`text-${name}`, `${String(style.size)}px`], [`text-${name}--line-height`, ratioOf(style.line, style.size)]]
  }
  return [
    ...WORDS.map(({ at, sm, xs }) => block(`${scope} ${at}`, [...size('sm', sm), ...size('xs', xs)])),
    `${scope} ${TITLES} { ${TITLE_FONT} }`,
  ]
}

export function compileOldPage({ name, surface, type }: Skin): string {
  if (surface === undefined || type === undefined) throw new Error(`skin: an old page needs the surface and the type of ${name}`)
  const scope = `:root[${OLD_PAGE}="${name}"]`
  const parts = PARTS.map((part) => partRules(surface, scope, part))
  const solid = `@media (prefers-reduced-transparency: reduce) { ${scope} .bg-popover.brne-raised { --popover: ${colourOf(onTheCard(lookOf(surface, 'overlay')?.rest.fill ?? 'none'), keptValue)}; backdrop-filter: none } }`
  return [
    `${LAYER_ORDER}\n@layer ${OVER_UTILITIES};\n`,
    `${block(`${scope} body`, NEW_NAMES.map((role) => [ROLES[role].reads.slice(2), `var(--${ROLES[role].sets[0]})`]))}\n`,
    `${block(`${scope} body`, ROLE_NAMES.map((role) => [kept(role).slice(2), roleValue(role)]))}\n`,
    `@layer ${SKIN_LAYER}.look {\n${[...parts.map(({ below }) => below), ...wordRules(type, scope)].join('\n')}\n}\n`,
    `@layer ${OVER_UTILITIES} {\n${[`${scope} :is(.brne-raised, .brne-accent, .brne-well) { box-shadow: none }`, ...parts.map(({ over }) => over), solid].join('\n')}\n}\n`,
  ].join('')
}
