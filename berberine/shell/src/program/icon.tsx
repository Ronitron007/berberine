/**
 * An icon of a program by its Lucide name, such as "trash-2" (`kit_in_programs.rules.icons`). The shapes of all icons are
 * in `icon-data.js`, one lazy chunk, so a page with no icon does not load it. A name that Lucide does not have draws
 * nothing, and the page logs the name.
 * @module @berberine/shell/program/icon
 */
import { defineComponent } from '@openuidev/react-lang'
import { Icon as LucideIcon, type IconNode } from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo } from 'react'
import { z } from 'zod'

interface IconByNameProps {
  /** The Lucide name, such as "trash-2". */
  name: string
  /** What the icon tells a screen reader. Without it, the icon is silent: the text beside it tells it. */
  label?: string | undefined
}

/** The shapes of a name, with a key for React on each shape, or undefined for a name that Lucide does not have. */
function shapesOf(icons: Readonly<Record<string, IconNode | string>>, name: string): IconNode | undefined {
  const found = Object.hasOwn(icons, name) ? icons[name] : undefined
  const shapes = typeof found === 'string' && Object.hasOwn(icons, found) ? icons[found] : found
  return typeof shapes === 'object' ? shapes.map(([tag, attributes], index): IconNode[number] => [tag, { ...attributes, key: String(index) }]) : undefined
}

const LazyIcon = lazy(() => import('./icon-data.js').then(({ default: icons }) => ({
  default: function IconShapes({ name, label }: IconByNameProps) {
    const shapes = useMemo(() => shapesOf(icons, name), [name])
    useEffect(() => { if (shapes === undefined) console.error(`Icon: Lucide has no icon "${name}"`) }, [shapes, name])
    if (shapes === undefined) return null
    // 16 points by default. A part that holds an icon, such as an Avatar, sets its own size on `svg`.
    return <LucideIcon iconNode={shapes} size={16} className="shrink-0" data-brne="icon" data-icon={name} {...(label === undefined ? {} : { role: 'img', 'aria-label': label })} />
  },
})))

/** An icon by its Lucide name. It draws nothing until the chunk of the icon data is there. */
export function IconByName(props: IconByNameProps) {
  return <Suspense fallback={null}><LazyIcon {...props} /></Suspense>
}

export const Icon = defineComponent({
  name: 'Icon',
  description: 'An icon. label: what a screen reader hears. Without it, the icon is silent.',
  props: z.object({ name: z.string(), label: z.string().optional() }),
  component: ({ props }) => <IconByName name={props.name} label={props.label} />,
})
