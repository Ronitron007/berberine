import { action, defineComponent, useTriggerAction, type ElementNode } from '@openuidev/react-lang'
import { Fragment, Suspense, createContext, lazy, useContext } from 'react'
import { z } from 'zod'
import { buttonVariants } from '../ui/button.tsx'
import { List as UiList, ListRow as UiListRow } from '../ui/list.tsx'
import { node, nodes } from './entries.ts'
import { namesOf, useRowKeys, wordsOf } from './row-keys.ts'
import type { TriggerPlan } from './value.ts'

export const Card = defineComponent({
  name: 'Card',
  description: 'The widget body. Children stack top to bottom.',
  props: z.object({ get children() { return nodes() } }),
  component: ({ props, renderNode }) => <div className="flex flex-col gap-(--brne-page-gap,--spacing(3)) min-w-0" data-brne="card">{renderNode(props.children)}</div>,
})

export const Row = defineComponent({
  name: 'Row',
  description: 'Horizontal group. Children sit side by side and wrap when narrow.',
  props: z.object({ get children() { return nodes() } }),
  component: ({ props, renderNode }) => <div className="flex flex-wrap items-center gap-2 [&>*]:min-w-0">{renderNode(props.children)}</div>,
})

const InList = createContext(false)
const isListRow = (child: unknown): child is ElementNode => typeof child === 'object' && child !== null && (child as Partial<ElementNode>).typeName === 'ListRow'
const rowNames = (child: unknown) => namesOf(wordsOf(child), isListRow(child) ? wordsOf(child.props['title']) : '')

export const List = defineComponent({
  name: 'List',
  description: 'Vertical list of rows, for example ListRows from @Each. Separates rows with a hairline.',
  props: z.object({ get children() { return nodes() } }),
  component: ({ props, renderNode }) => {
    const keys = useRowKeys(props.children.map(rowNames))
    if (!props.children.some(isListRow)) return <div className="flex flex-col divide-y divide-border [&>*]:min-w-0">{renderNode(props.children)}</div>
    return (
      <InList value={true}>
        <UiList>{props.children.map((child, index) => <Fragment key={keys[index]}>{isListRow(child) ? renderNode(child) : <li>{renderNode(child)}</li>}</Fragment>)}</UiList>
      </InList>
    )
  },
})

export const ListRow = defineComponent({
  name: 'ListRow',
  description: 'One row of a List. action runs on a press of the row. note: a quiet text below the title. trailing: a short text or a Node at the end. leading: a Node at the start, such as an Icon, an Avatar, or a StatusDot. selected: the open row.',
  props: z.object({
    title: z.string(),
    get note() { return z.union([z.string(), node()]).optional() },
    action: action().optional(),
    get trailing() { return z.union([z.string(), node()]).optional() },
    get leading() { return node().optional() },
    selected: z.boolean().optional(),
    wrap: z.boolean().optional(),
  }),
  component: ({ props, renderNode }) => {
    const trigger = useTriggerAction()
    const inList = useContext(InList)
    const plan = props.action as TriggerPlan | undefined
    const row = (
      <UiListRow title={props.title} note={renderNode(props.note)} trailing={renderNode(props.trailing)} leading={renderNode(props.leading)}
        selected={props.selected === true} wrap={props.wrap === true} {...(plan == null ? {} : { onPress: () => { void trigger(props.title, undefined, plan) } })} />
    )
    return inList ? row : <UiList>{row}</UiList>
  },
})

const triggerFallback = (label: string) => (
  <div aria-busy="true"><button type="button" disabled className={buttonVariants({ variant: 'outline' })}>{label}</button></div>
)

const LazyDialog = lazy(() => import('../ui/dialog.tsx').then((module) => ({ default: module.Dialog })))
export const Dialog = defineComponent({
  name: 'Dialog',
  description: 'Button that opens a modal box with a title and children. Escape, the close button, and a press on the backdrop close it. A Button inside runs its action, and the box stays open.',
  props: z.object({ label: z.string(), title: z.string(), get children() { return nodes() } }),
  component: ({ props, renderNode }) => (
    <Suspense fallback={triggerFallback(props.label)}>
      <LazyDialog label={props.label} title={props.title}>{renderNode(props.children)}</LazyDialog>
    </Suspense>
  ),
})

const LazyPopover = lazy(() => import('../ui/popover.tsx').then((module) => ({ default: module.Popover })))
export const Popover = defineComponent({
  name: 'Popover',
  description: 'Button that opens a small box next to it with children. Escape and a press outside close it.',
  props: z.object({ label: z.string(), get children() { return nodes() } }),
  component: ({ props, renderNode }) => (
    <Suspense fallback={triggerFallback(props.label)}>
      <LazyPopover label={props.label}>{renderNode(props.children)}</LazyPopover>
    </Suspense>
  ),
})
