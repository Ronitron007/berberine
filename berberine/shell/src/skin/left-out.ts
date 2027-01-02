import { buildsOn, type Change, type Looks, type Material, momentOf, type Ref, type State, type Surface } from './contract.ts'

const LEFT_OUT = [
  ['plate', ['hover', 'pressed']],
  ['raised', ['open', 'chosen.hover', 'chosen.pressed']],
  ['flat', ['pressed', 'open', 'chosen.hover', 'chosen.pressed']],
  ['row', ['chosen.hover']],
  ['link', ['pressed', 'open']],
  ['note', ['pressed', 'chosen.hover', 'chosen.pressed']],
] as const satisfies [Material, readonly State[]][]

export interface Place { material: Material, state: State }
export const nameOf = ({ material, state }: Place) => `surface.${material}.${state}`
export const leftOut = (surface: Surface = {}): Place[] => LEFT_OUT.flatMap(([material, states]) => {
  const looks = surface[material]
  return looks === undefined ? [] : states.filter((state) => looks[state] === undefined).map((state) => ({ material, state }))
})

const TINT = 7
type Way = (before: Change) => Change
const wordsOf = ({ ink = 'inherit' }: Change): Ref => ink === 'inherit' || ink === 'muted' ? 'text' : ink
const tinted: Way = (before) => ({ fill: `${before.fill ?? 'none'}+${wordsOf(before)}/${String(TINT)}` as Ref })
const edged = (strength: number): Way => (before) => ({ shadow: [{ x: 0, y: 0, blur: 0, spread: 1, colour: `${wordsOf(before)}/${String(strength)}` as Ref, inset: true }, ...before.shadow ?? []] })
const WAYS: readonly Way[] = [tinted, edged(50), edged(100)]
export const LAST_WAY = WAYS.length - 1

function made(looks: Looks, state: State, way: number): Change {
  if (momentOf(state) === 'open') {
    const { corner: _corner, ...open }: Change = { ...looks.hover, ...looks.pressed }
    return open
  }
  return (WAYS[way] ?? tinted)(Object.assign({}, ...buildsOn(state).slice(0, -1).map((step) => looks[step])) as Change)
}

export function withLooks(surface: Surface, places: readonly Place[], ways: ReadonlyMap<string, number>): Surface {
  const all: Surface = { ...surface }
  for (const place of places) {
    const looks = all[place.material]
    if (looks !== undefined) all[place.material] = { ...looks, [place.state]: made(looks, place.state, ways.get(nameOf(place)) ?? 0) }
  }
  return all
}
