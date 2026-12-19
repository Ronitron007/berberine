/**
 * The entries that show text and facts (`kit_in_programs.entries.facts`). The other ones of this kind are in
 * `../components/`, which a page can also import. A part with UI SDK, such as the Avatar, loads from a lazy chunk of its
 * own (`kit_in_programs.load`). A part of plain markup loads at the start.
 * @module @berberine/shell/program/facts
 */
import { action, defineComponent, useTriggerAction } from '@openuidev/react-lang'
import { Suspense, lazy } from 'react'
import { z } from 'zod'
import { ClampedText as UiClampedText } from '../ui/clamped-text.tsx'
import { Empty as UiEmpty } from '../ui/empty.tsx'
import { KeyValue as UiKeyValue } from '../ui/key-value.tsx'
import { Stat as UiStat } from '../ui/stat.tsx'
import { StatusDot as UiStatusDot } from '../ui/status-dot.tsx'
import { StatusLine as UiStatusLine } from '../ui/status-line.tsx'
import { Text as UiText } from '../ui/text.tsx'
import { TimeText as UiTimeText } from '../ui/time-text.tsx'
import { Button } from './controls.tsx'
import { node, nodes } from './entries.ts'
import { IconByName } from './icon.tsx'
import type { TriggerPlan } from './value.ts'

/** The arguments that the program gave, with no `null` and no `undefined`: a part takes neither in an optional prop. */
function given<T extends Record<string, unknown>>(values: T): { [K in keyof T]?: NonNullable<T[K]> } {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value != null)) as { [K in keyof T]?: NonNullable<T[K]> }
}

/** A moment: an ISO text, or the milliseconds since 1970. */
const moment = () => z.union([z.string(), z.number()])

export const Text = defineComponent({
  name: 'Text',
  description: 'Text or a heading. size: 12, 14 (the default), 16, 18, or 24 points. heading: the level, from 2.',
  props: z.object({
    text: z.string(),
    size: z.enum(['xs', 'sm', 'base', 'lg', 'xl']).optional(),
    heading: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
    muted: z.boolean().optional(),
    heavy: z.boolean().optional(),
  }),
  component: ({ props }) => (
    <UiText {...given({ size: props.size, heading: props.heading, muted: props.muted, heavy: props.heavy })}>{props.text}</UiText>
  ),
})

export const StatusDot = defineComponent({
  name: 'StatusDot',
  description: 'A small dot with the colour of a state, and its label. A screen reader hears the label also with hideLabel.',
  props: z.object({
    label: z.string(),
    tone: z.enum(['default', 'info', 'success', 'warning', 'destructive']).optional(),
    pulse: z.boolean().optional(),
    hideLabel: z.boolean().optional(),
  }),
  component: ({ props }) => <UiStatusDot label={props.label} showLabel={props.hideLabel !== true} {...given({ tone: props.tone, pulse: props.pulse })} />,
})

export const StatusLine = defineComponent({
  name: 'StatusLine',
  description: 'One quiet line about the state of the widget, such as "Saved". A screen reader hears each change.',
  props: z.object({ text: z.string() }),
  component: ({ props }) => <UiStatusLine text={props.text} />,
})

export const TimeText = defineComponent({
  name: 'TimeText',
  description: 'A time that keeps itself right: "relative" (the default) such as "5 min ago", "clock" such as "14:05", or "countdown" such as "4:59". action runs when a countdown ends.',
  props: z.object({ value: moment(), kind: z.enum(['relative', 'clock', 'countdown']).optional(), action: action().optional() }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    if (props.kind !== 'countdown') return <UiTimeText value={props.value} kind={props.kind ?? 'relative'} />
    const plan = props.action as TriggerPlan | undefined
    return <UiTimeText value={props.value} kind="countdown" {...(plan === undefined ? {} : { onEnd: () => { void trigger('TimeText', undefined, plan) } })} />
  },
})

export const KeyValue = defineComponent({
  name: 'KeyValue',
  description: 'Facts about one thing, as a label and a value in each item. An item with no value is left out.',
  props: z.object({
    get items() { return z.array(z.object({ label: z.string(), get value() { return z.union([z.string(), z.number(), node()]).optional() } })) },
  }),
  component: ({ props, renderNode }) => <UiKeyValue items={props.items.map((item) => ({ label: item.label, value: renderNode(item.value) }))} />,
})

export const ClampedText = defineComponent({
  name: 'ClampedText',
  description: 'The first lines of a long text, 3 by default, with a button that shows the rest.',
  props: z.object({ text: z.string(), lines: z.number().optional() }),
  component: ({ props }) => <UiClampedText text={props.text} {...given({ lines: props.lines })} />,
})

const AVATAR_SIZES = { sm: 'size-6', md: 'size-8', lg: 'size-12' }
const LazyAvatar = lazy(() => import('../ui/avatar.tsx').then((module) => ({ default: module.Avatar })))
export const Avatar = defineComponent({
  name: 'Avatar',
  description: 'A small square mark for a person or a model, with the initials of the name. src: a picture of the page. icon: in place of the initials. size: "sm", "md" (the default), or "lg".',
  props: z.object({ name: z.string(), src: z.string().optional(), icon: z.string().optional(), color: z.string().optional(), size: z.enum(['sm', 'md', 'lg']).optional() }),
  component: ({ props }) => (
    <Suspense fallback={<span aria-hidden="true" className={`inline-block shrink-0 align-middle ${AVATAR_SIZES[props.size ?? 'md']}`} />}>
      <LazyAvatar name={props.name} {...given({ src: props.src, color: props.color, size: props.size })}
        {...(props.icon == null ? {} : { mark: <IconByName name={props.icon} /> })} />
    </Suspense>
  ),
})

const LazySkeleton = lazy(() => import('../ui/skeleton.tsx').then(({ Skeleton: UiSkeleton, SkeletonShape }) => ({
  default: ({ label, shapes }: { label: string, shapes: readonly ('line' | 'box' | 'mark')[] | undefined }) => (
    <UiSkeleton label={label}>{shapes?.map((kind, index) => <SkeletonShape key={index} kind={kind} />)}</UiSkeleton>
  ),
})))
export const Skeleton = defineComponent({
  name: 'Skeleton',
  description: 'Grey shapes while data loads. A screen reader hears label one time. shapes: a list of "line", "box", and "mark", in their order. Three lines by default.',
  props: z.object({ label: z.string(), shapes: z.array(z.enum(['line', 'box', 'mark'])).optional() }),
  component: ({ props }) => <Suspense fallback={null}><LazySkeleton label={props.label} shapes={props.shapes ?? undefined} /></Suspense>,
})

const LazyMessage = lazy(() => import('../ui/message.tsx').then((module) => ({ default: module.Message })))
export const Message = defineComponent({
  name: 'Message',
  description: 'One post of a person or a model in a chat or a thread. Its line breaks show. actions: small Buttons below the text. quote: the post that it answers. avatar: src, icon, and color of the Avatar.',
  props: z.object({
    author: z.string(),
    text: z.string(),
    time: moment().optional(),
    get actions() { return nodes().optional() },
    quote: z.object({ author: z.string().optional(), text: z.string() }).optional(),
    avatar: z.object({ src: z.string().optional(), icon: z.string().optional(), color: z.string().optional() }).optional(),
  }),
  component: ({ props, renderNode }) => {
    const avatar = props.avatar ?? {}
    return (
      <Suspense fallback={null}>
        <LazyMessage author={props.author} {...given({ time: props.time })} actions={renderNode(props.actions)}
          {...(props.quote == null ? {} : { quote: { text: props.quote.text, ...given({ author: props.quote.author }) } })}
          avatar={{ ...given({ src: avatar.src, color: avatar.color }), ...(avatar.icon == null ? {} : { mark: <IconByName name={avatar.icon} /> }) }}>
          {props.text}
        </LazyMessage>
      </Suspense>
    )
  },
})

export const Stat = defineComponent({
  name: 'Stat',
  description: 'Key number: small label, large value, and a note below. unit: a short unit after the number. change: how it changed, such as "+3%", in the colour of tone. size: "lg", or "hero" for the one number of the widget.',
  props: z.object({
    label: z.string(),
    value: z.union([z.string(), z.number()]),
    note: z.string().optional(),
    unit: z.string().optional(),
    change: z.string().optional(),
    tone: z.enum(['default', 'success', 'warning', 'destructive']).optional(),
    size: z.enum(['default', 'lg', 'hero']).optional(),
  }),
  component: ({ props }) => (
    <UiStat label={props.label} value={props.value} {...given({ note: props.note, unit: props.unit, change: props.change, changeTone: props.tone, size: props.size })} />
  ),
})

export const Empty = defineComponent({
  name: 'Empty',
  description: 'Empty state. Use when a list has no rows. icon: above the title. button: one Button, such as "New note".',
  props: z.object({ title: z.string(), hint: z.string().optional(), icon: z.string().optional(), button: z.optional(Button.ref) }),
  component: ({ props, renderNode }) => (
    <UiEmpty title={props.title} {...given({ hint: props.hint })} {...(props.icon == null ? {} : { icon: <IconByName name={props.icon} /> })}
      {...(props.button == null ? {} : { action: renderNode(props.button) })} />
  ),
})
