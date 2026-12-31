import { readColour } from './colour.ts'
import { MATERIALS, type Material, type Palette, type Skin, type Tone } from './contract.ts'
import { CHANGE, type Measure, type Mode, painter, wear, type WholeSurface } from './measure.ts'
import { TEXTS } from './text.ts'

const TOUCH = 1
const JOINED = [['two Buttons', 'raised', MATERIALS.raised.tones], ['two chips', 'note', ['neutral']]] as const satisfies [string, Material, readonly Tone[]][]

export interface Fit { surface: WholeSurface, sizes: NonNullable<NonNullable<Skin['shape']>['sizes']>, styles: NonNullable<NonNullable<Skin['type']>['styles']> }

export function* shownFits({ surface, sizes: { group } }: Fit, palette: Palette, mode: Mode): Generator<Measure> {
  const card = readColour(palette.card)
  if (group !== undefined && group.gap < TOUCH) {
    for (const [what, material, tones] of JOINED) {
      const { rest, chosen = rest } = wear(material, surface[material])
      yield { path: ['shape', 'sizes', 'group', 'gap'], what: `the edge between ${what} that touch in the ${mode} mode`, score: Math.min(...tones.flatMap((tone) => [rest, chosen].map((recipe) => painter(palette, tone).rim(recipe, card)))), least: CHANGE }
    }
  }
}

export function* roomFits({ surface, sizes: { badge }, styles }: Fit): Generator<Measure> {
  if (badge !== undefined) {
    const letters = styles.tag?.size ?? TEXTS.tag.own.size
    yield { path: ['shape', 'sizes', 'badge', 'height'], what: `the room inside the line of a Badge for letters of ${String(letters)}`, score: badge.height - 2 * (surface.note.rest.lineWidth ?? 0) - letters, least: 0 }
  }
}
