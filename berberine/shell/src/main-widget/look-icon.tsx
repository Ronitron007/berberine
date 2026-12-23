import { lazy, Suspense } from 'react'
import type { IconName } from 'lucide-react/dynamic'
import type { Look } from './schema.ts'

interface LucideProps { name: string, size: number, fallback?: string }

const DynamicIcon = lazy(() => import('lucide-react/dynamic').then(({ DynamicIcon: Icon, iconNames }) => ({
  default: ({ name, size, fallback }: LucideProps) => iconNames.includes(name as IconName) ? <Icon name={name as IconName} size={size} aria-hidden="true" /> : <>{fallback}</>,
})))

export function LucideIcon({ name, size, fallback }: LucideProps) {
  return <Suspense fallback={null}><DynamicIcon name={name} size={size} {...(fallback === undefined ? {} : { fallback })} /></Suspense>
}

export function defaultGlyph(title: string, slug: string): string {
  const firsts = title.split(/[\s_-]+/u).flatMap((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? []).slice(0, 2)
  const letters = firsts.length > 0 ? firsts : [/\p{L}/u.exec(slug)?.[0] ?? slug.charAt(0)]
  return letters.map((letter) => {
    const point = letter.toUpperCase().codePointAt(0)
    return point === undefined ? letter : String.fromCodePoint(point)
  }).join('')
}

export const iconKey = (icon: Look['icon']): string => 'lucide' in icon ? `lucide:${icon.lucide}` : `glyph:${icon.glyph}`

export function LookIcon({ look, size, fallback }: { look: Look, size: number, fallback: string }) {
  return (
    <span className="brnem-look" aria-hidden="true" data-brne="look-icon" data-icon={iconKey(look.icon)} data-color={look.color}
      style={{ width: size, height: size, background: look.color, color: look.foreground, fontSize: Math.round(size * 0.5) }}>
      {'glyph' in look.icon ? look.icon.glyph : <LucideIcon name={look.icon.lucide} size={Math.round(size * 0.6)} fallback={fallback} />}
    </span>
  )
}
