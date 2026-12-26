import { z } from 'zod'
import { WidgetSchema, type Look } from '../main-widget/schema.ts'
import type { TaughtWidget } from './request.ts'

const STARTERS = {
  'handoff': 'What you asked each chat to do.',
  'canvas': 'You and your chat app draw together.',
  'scene-slot': 'Turn an object and take it apart.',
  'morning': 'Your day in one place, at 8 am.',
} as const
export type StarterSlug = keyof typeof STARTERS

export const isStarter = (slug: string): slug is StarterSlug => Object.hasOwn(STARTERS, slug)

export interface TeachWidget extends TaughtWidget { about?: string, look?: Look }

const NAME_MAX = 60
const HIDDEN = /(?![\u200C\u200D])\p{Cf}/gu
const NOT_TAUGHT = 'sample'

const ListSchema = z.object({ widgets: z.array(WidgetSchema.pick({ slug: true, title: true, about: true, status: true, look: true })) })

function shortName(title: string | undefined, slug: string): string {
  const line = (title ?? '').replace(HIDDEN, '').replace(/[\s\p{Cc}]+/gu, ' ').trim()
  if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(line)) return slug
  const letters = Array.from(new Intl.Segmenter().segment(line), ({ segment }) => segment)
  return letters.length <= NAME_MAX ? letters.join('') : `${letters.slice(0, NAME_MAX - 1).join('').trimEnd()}…`
}

const firstSentence = (about: string): string => /^.*?[.!?](?=\s|$)/su.exec(about)?.[0] ?? about

export const shortAbout = ({ slug, about }: TeachWidget): string | undefined => isStarter(slug) ? STARTERS[slug] : about === undefined ? undefined : firstSentence(about)

export function teachWidgets(answer: unknown): TeachWidget[] | undefined {
  const list = ListSchema.safeParse(answer)
  if (!list.success) return undefined
  const on = list.data.widgets.filter((widget) => widget.status.kind === 'live' && widget.slug !== NOT_TAUGHT)
  const starters = Object.keys(STARTERS).flatMap((slug) => on.filter((widget) => widget.slug === slug))
  return [...starters, ...on.filter((widget) => !isStarter(widget.slug))].map(({ slug, title, about, look }) => ({
    slug, name: shortName(title, slug), ...(about === undefined ? {} : { about }), ...(look === undefined ? {} : { look }),
  }))
}
