import { defineComponent } from '@openuidev/react-lang'
import { Icon as LucideIcon, type IconNode } from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo } from 'react'
import { z } from 'zod'

interface IconByNameProps {
  name: string
  label?: string | undefined
}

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
    return <LucideIcon iconNode={shapes} size={16} className="shrink-0" data-brne="icon" data-icon={name} {...(label === undefined ? {} : { role: 'img', 'aria-label': label })} />
  },
})))

export function IconByName(props: IconByNameProps) {
  return <Suspense fallback={null}><LazyIcon {...props} /></Suspense>
}

export const Icon = defineComponent({
  name: 'Icon',
  description: 'An icon. label: what a screen reader hears. Without it, the icon is silent.',
  props: z.object({ name: z.string(), label: z.string().optional() }),
  component: ({ props }) => <IconByName name={props.name} label={props.label} />,
})
