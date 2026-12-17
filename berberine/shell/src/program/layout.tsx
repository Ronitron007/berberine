/**
 * The entries that hold other entries. Each `children` argument takes each Node (`kit_in_programs.rules.children`). It is a
 * getter, as zod asks for a schema that holds itself: the list of Nodes also has the entries of this file.
 * @module @berberine/shell/program/layout
 */
import { defineComponent } from '@openuidev/react-lang'
import { Suspense, lazy } from 'react'
import { z } from 'zod'
import { nodes } from './entries.ts'

export const Card = defineComponent({
  name: 'Card',
  description: 'The widget body. Children stack top to bottom.',
  props: z.object({ get children() { return nodes() } }),
  component: ({ props, renderNode }) => <div className="flex flex-col gap-3 min-w-0" data-brne="card">{renderNode(props.children)}</div>,
})

export const Row = defineComponent({
  name: 'Row',
  description: 'Horizontal group. Children sit side by side and wrap when narrow.',
  props: z.object({ get children() { return nodes() } }),
  component: ({ props, renderNode }) => <div className="flex flex-wrap items-center gap-2 [&>*]:min-w-0">{renderNode(props.children)}</div>,
})

export const List = defineComponent({
  name: 'List',
  description: 'Vertical list of rows, for example @Each output. Separates rows with a hairline.',
  props: z.object({ get children() { return nodes() } }),
  component: ({ props, renderNode }) => <div className="flex flex-col divide-y divide-border [&>*]:min-w-0">{renderNode(props.children)}</div>,
})

/** A button of the height of a trigger, off, while the chunk of the Dialog or the Popover loads. */
const triggerFallback = (label: string) => (
  <div aria-busy="true"><button type="button" disabled className="h-8 rounded-md border border-input px-3 text-sm opacity-50">{label}</button></div>
)

// ui_sdk.controls: the open state of the Dialog and of the Popover is page state, in the part.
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
