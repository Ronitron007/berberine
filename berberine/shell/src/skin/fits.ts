import type { Sizes } from './sizes.ts'
import { readColour } from './colour.ts'
import { MATERIALS, type Material, type Palette, type Skin, type Tone } from './contract.ts'
import { CHANGE, type Drawn, linesAbove, type Measure, type Mode, painter, type Room, wear, type WholeSurface } from './measure.ts'
import { OWN } from './icons.ts'
import { TEXTS, type TextName } from './text.ts'

const TOUCH = 1
const JOINED = [['two Buttons', 'raised', MATERIALS.raised.tones], ['two chips', 'note', ['neutral']]] as const satisfies [string, Material, readonly Tone[]][]

type Styles = NonNullable<NonNullable<Skin['type']>['styles']>
export interface Fit { surface: WholeSurface, sizes: Sizes, styles: Styles, density: number }
const OWN_FOCUS = { width: 2, gap: 3 }

const lettersOf = (styles: Styles, name: TextName) => styles[name]?.size ?? TEXTS[name].own.size
const nearest = (rooms: readonly Room[]): Room => ({ ...rooms[0], side: Math.min(...rooms.map(({ side }) => side)), ends: Math.min(...rooms.map(({ ends }) => ends)) })
const BUTTONS = { xs: [24, 8, 'controlSmall'], sm: [28, 10, 'controlSmall'], md: [32, 12, 'control'], lg: [36, 16, 'control'] } as const satisfies Record<string, [height: number, side: number, text: TextName]>
const LEAST_HEIGHT = 24
const TAB_IN_ITS_BAR = 7
const OWN_BADGE = 20

export function drawnIn({ shape, type }: Pick<Skin, 'shape' | 'type'>): Drawn {
  const { density = 1, sizes = {}, icons } = shape ?? {}
  const styles = type?.styles ?? {}
  const icon = icons?.sizes ?? { tiny: OWN.sizes.tiny * density, normal: OWN.sizes.normal * density }
  const inside = (height: number, held: number) => (height - held) / 2
  const words = (box: { height: number, side: number } | undefined, [height, side]: readonly [number, number], name: TextName): Room => ({ ends: inside(box?.height ?? Math.max(height * density, LEAST_HEIGHT), lettersOf(styles, name)), side: box?.side ?? side * density })
  const buttons = (Object.keys(BUTTONS) as (keyof typeof BUTTONS)[]).map((size) => {
    const [height, side, name] = BUTTONS[size]
    const own = sizes.button?.[size]
    const around = inside(own?.height ?? Math.max(height * density, LEAST_HEIGHT), own?.icon ?? OWN.sizes.normal * density)
    return { text: words(own, [height, side], name), icon: { side: around, ends: around, sideHoldsTheLine: true } }
  })
  const button = { text: nearest(buttons.map(({ text }) => text)), icon: nearest(buttons.map(({ icon }) => icon)) }
  const tab = (sizes.tabs?.height ?? Math.max(32 * density, 30)) - TAB_IN_ITS_BAR
  const badge = { height: sizes.badge?.height ?? OWN_BADGE * density, side: sizes.badge?.side ?? 8 * density }
  const tabSide = sizes.tabs?.side ?? 8 * density
  return {
    text: {
      raised: button.text,
      flat: nearest([button.text, words(sizes.option, [30, 8], 'field')]),
      choice: { ends: inside(tab, lettersOf(styles, 'controlSmall')), side: tabSide },
      note: nearest([words(badge, [0, 0], 'tag'), words(sizes.chip, [24, 10], 'controlSmall')]),
      well: words(sizes.field, [32, 10], 'field'),
    },
    icon: {
      raised: button.icon,
      flat: button.icon,
      choice: { ends: inside(tab, icon.normal), side: tabSide },
      note: { ends: inside(badge.height, icon.tiny), side: badge.side },
    },
    focus: sizes.focus ?? OWN_FOCUS,
  }
}

export function* shownFits({ surface, sizes: { group } }: Fit, palette: Palette, mode: Mode): Generator<Measure> {
  const card = readColour(palette.card)
  if (group !== undefined && group.gap < TOUCH) {
    for (const [what, material, tones] of JOINED) {
      const { rest, chosen = rest } = wear(material, surface[material])
      yield { path: ['shape', 'sizes', 'group', 'gap'], what: `the edge between ${what} that touch in the ${mode} mode`, score: Math.min(...tones.flatMap((tone) => [rest, chosen].map((recipe) => painter(palette, tone).rim(recipe, card)))), least: CHANGE }
    }
  }
}

const SCROLL_BOXES = { popup: { side: 8, ends: 8 }, bar: { side: 12, ends: 8 }, page: { side: 12 } } as const

export function* roomFits({ surface, sizes, styles, density }: Fit): Generator<Measure> {
  const { badge, focus } = sizes
  const { width, gap } = focus ?? OWN_FOCUS
  for (const [name, sides] of Object.entries(SCROLL_BOXES)) {
    const given: Record<string, number | undefined> = { ...sizes[name as keyof typeof SCROLL_BOXES] }
    for (const side of [...Object.keys(sides), ...(given['bottom'] === undefined ? [] : ['bottom'])]) {
      const own = given[side]
      if (own === undefined && focus === undefined) continue
      const room = own ?? (sides as Record<string, number>)[side] ?? 0
      yield { path: ['shape', 'sizes', ...(own === undefined ? ['focus', 'gap'] : [name, side])], what: `the room for a focus mark of ${String(width + gap)} inside the ${side} of a ${name}, which cuts what lies outside,`, score: room * (own === undefined ? density : 1) - width - gap, least: 0 }
    }
  }
  const letters = lettersOf(styles, 'tag')
  yield { path: badge === undefined ? ['surface', 'note', 'rest', 'lineWidth'] : ['shape', 'sizes', 'badge', 'height'], what: `the room inside the line of a Badge for letters of ${String(letters)}`, score: (badge?.height ?? OWN_BADGE * density) - linesAbove(surface.note.rest) - letters, least: 0 }
}
