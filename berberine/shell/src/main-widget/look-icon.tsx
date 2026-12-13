/**
 * The icon square of a widget (spec `dock`, part `dock.look.panel`): the icon of the widget on its colour, drawn in the
 * foreground colour that the runtime chose (Ink or Flashbang). A glyph shows as text. A Lucide icon comes from
 * `lucide-react/dynamic` in a lazy chunk, and each icon loads in a chunk of its own, so the start load of the panel holds
 * no icon set. Until an icon loads, its square shows only its colour. The runtime checks only the shape of a Lucide name,
 * so a name that this Lucide cannot draw shows the default glyph (`dock.look.definition`).
 * @module @berberine/shell/main-widget/look-icon
 */
import { lazy, Suspense } from 'react'
import type { IconName } from 'lucide-react/dynamic'
import type { Look } from './schema.ts'

interface LucideProps { name: string, size: number, fallback?: string }

/** The lazy chunk: the icon of `name`, or the text `fallback` for a name that is not in `iconNames`. */
const DynamicIcon = lazy(() => import('lucide-react/dynamic').then(({ DynamicIcon: Icon, iconNames }) => ({
  default: ({ name, size, fallback }: LucideProps) => iconNames.includes(name as IconName) ? <Icon name={name as IconName} size={size} aria-hidden="true" /> : <>{fallback}</>,
})))

/** One Lucide icon by its name, from the lazy chunk. */
export function LucideIcon({ name, size, fallback }: LucideProps) {
  return <Suspense fallback={null}><DynamicIcon name={name} size={size} {...(fallback === undefined ? {} : { fallback })} /></Suspense>
}

/**
 * The default glyph of a widget, as `defaultGlyph` of `@berberine/widgets` (`dock.look.default`) gives it: the first
 * letter or digit of each of the first two words of the title, in capitals. "Canvas 3D" gives "C3", and "Music" gives
 * "M". A title with no letter and no digit gives the first letter of the slug.
 */
export function defaultGlyph(title: string, slug: string): string {
  const firsts = title.split(/[\s_-]+/u).flatMap((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? []).slice(0, 2)
  const letters = firsts.length > 0 ? firsts : [/\p{L}/u.exec(slug)?.[0] ?? slug.charAt(0)]
  return letters.map((letter) => {
    const point = letter.toUpperCase().codePointAt(0)
    return point === undefined ? letter : String.fromCodePoint(point)
  }).join('')
}

/** The text of an icon for people and for the checks: `lucide:<name>` or `glyph:<text>`. */
export const iconKey = (icon: Look['icon']): string => 'lucide' in icon ? `lucide:${icon.lucide}` : `glyph:${icon.glyph}`

/**
 * The icon square, `size` points square: 20 on a tile, 28 in the detail (`dock.look.panel`). The square is decoration:
 * the title next to it names the widget. `fallback` is the default glyph of the widget.
 */
export function LookIcon({ look, size, fallback }: { look: Look, size: number, fallback: string }) {
  return (
    <span className="brnem-look" aria-hidden="true" data-brne="look-icon" data-icon={iconKey(look.icon)} data-color={look.color}
      style={{ width: size, height: size, background: look.color, color: look.foreground, fontSize: Math.round(size * 0.5) }}>
      {'glyph' in look.icon ? look.icon.glyph : <LucideIcon name={look.icon.lucide} size={Math.round(size * 0.6)} fallback={fallback} />}
    </span>
  )
}
