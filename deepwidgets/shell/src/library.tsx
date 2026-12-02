/**
 * The component set `shadcn-widgets@1`: the widget-sized subset of the OpenUI shadcn example
 * (thesysdev/openui examples/design-systems/shadcn @ 9bc3192), plus the widget-only parts
 * Stat, Row, List, Empty, a reactive Input, a Checkbox with an action, a Button with action(), and a Select on UI SDK
 * (`ui_sdk.select`). The charts and the Select render from lazy chunks. Ported from the overnight shell spike.
 * @module @deepwidgets/shell/library
 */
import { Suspense, lazy, useEffect, useId, useState } from 'react'
import { z } from 'zod'
import { action, createLibrary, defineComponent, reactive, useStateField, useTriggerAction } from '@openuidev/react-lang'
import type { ChartProps } from './charts-impl.tsx'
import { Alert } from './components/alert.tsx'
import { ShadcnBadgeComponent as Badge } from './components/badge.tsx'
import { CardHeader } from './components/card-header.tsx'
import { Progress } from './components/progress.tsx'
import { Separator } from './components/separator.tsx'
import { Col, Table } from './components/table.tsx'
import { TextContent } from './components/text-content.tsx'
import { Button as UiButton } from './ui/button.tsx'
import { Checkbox as UiCheckbox } from './ui/checkbox.tsx'
import { Input as UiInput } from './ui/input.tsx'

// action() gives a wider type than useTriggerAction takes under exactOptionalPropertyTypes; the values are the same.
type TriggerPlan = Parameters<ReturnType<typeof useTriggerAction>>[2]

/** The id of this component set. A program that names another id is refused. */
export const CATALOG_ID = 'shadcn-widgets@1'

const Stat = defineComponent({
  name: 'Stat',
  description: 'Key number: small label, large value, optional note.',
  props: z.object({ label: z.string(), value: z.union([z.string(), z.number()]), note: z.string().optional() }),
  component: ({ props }) => (
    <div className="flex flex-col gap-0.5 min-w-0" data-dw="stat">
      <span className="text-xs text-muted-foreground truncate">{props.label}</span>
      <strong className="text-2xl font-semibold tabular-nums truncate" data-dw="stat-value">{String(props.value)}</strong>
      {props.note === undefined ? null : <span className="text-xs text-muted-foreground">{props.note}</span>}
    </div>
  ),
})

const Button = defineComponent({
  name: 'Button',
  description: 'Button that runs an action. variant: "default" | "secondary" | "outline" | "ghost" | "destructive". size: "default" | "sm".',
  props: z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.enum(['default', 'secondary', 'outline', 'ghost', 'destructive']).optional(),
    size: z.enum(['default', 'sm']).optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    return (
      <UiButton variant={props.variant ?? 'default'} size={props.size ?? 'sm'} data-dw="button"
        onClick={() => { void trigger(props.label, undefined, props.action as TriggerPlan) }}>
        {props.label}
      </UiButton>
    )
  },
})

const Input = defineComponent({
  name: 'Input',
  description: 'Text input. Bind a $variable as value to read it in actions.',
  props: z.object({ name: z.string(), placeholder: z.string().optional(), value: reactive(z.string().optional()) }),
  component: ({ props }) => {
    const field = useStateField(props.name, props.value)
    return (
      <UiInput className="h-8 w-auto flex-1 min-w-32" name={props.name} placeholder={props.placeholder}
        value={field.value ?? ''} onChange={(event) => { field.setValue(event.target.value) }} />
    )
  },
})

const Checkbox = defineComponent({
  name: 'Checkbox',
  description: 'Checkbox row with a label. checked shows state; action runs on toggle.',
  props: z.object({ label: z.string(), checked: z.boolean().optional(), action: action().optional() }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    const id = useId()
    return (
      <label htmlFor={id} className="flex items-center gap-2 py-1 min-w-0">
        <UiCheckbox id={id} checked={props.checked === true} onCheckedChange={() => { void trigger(props.label, undefined, props.action as TriggerPlan) }} />
        <span className={'truncate ' + (props.checked === true ? 'line-through text-muted-foreground' : '')}>{props.label}</span>
      </label>
    )
  },
})

// ui_sdk.value: `value` is what the Select shows, a $variable or a value from a Query. A $variable takes the new value at
// once. A value from a Query changes only when the host answers, so the Select shows the choice until then, or for
// PENDING_MS after the action ends. `choice` is a $variable that gets the new value before `action` runs, so a Mutation
// can read it. ui_sdk.lazy: the part ui/select.tsx, with UI SDK, renders from a lazy chunk, as the charts do, so a page
// with no Select does not load UI SDK at the start.
const SelectOptionSchema = z.union([z.string(), z.object({ value: z.string(), label: z.string(), disabled: z.boolean().optional() })])
/** How long a choice shows after its action ends while the host value stays the same, in ms. */
const PENDING_MS = 1500
const LazySelect = lazy(() => import('./ui/select.tsx').then((module) => ({ default: module.Select })))
/** The label and an empty box of the height of the trigger, while the chunk of the Select loads. */
const selectFallback = (label: string) => (
  <div className="flex min-w-0 flex-col gap-1" aria-busy="true">
    <span className="text-xs text-muted-foreground">{label}</span>
    <div className="h-8 w-full rounded-md border border-input opacity-50" />
  </div>
)
const Select = defineComponent({
  name: 'Select',
  description: 'Dropdown with a label. options: strings, or {value, label} objects. value: the shown value, a $variable or a Query field. action runs after a change. choice: a $variable that gets the new value before action runs; a Mutation reads it.',
  props: z.object({
    label: z.string(),
    options: z.array(SelectOptionSchema),
    value: reactive(z.string().nullable().optional()),
    action: action().optional(),
    choice: reactive(z.string().nullable().optional()),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    const shown = useStateField(`select:${props.label}`, props.value)
    const choice = useStateField(`select:${props.label}:choice`, props.choice)
    const [pending, setPending] = useState<{ value: string, base: unknown } | null>(null)
    const options = props.options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option))
    // The hold ends when the Query field leaves the value of the time of the choice, also with no action. Thus a later
    // host write back to that value shows, and not the old choice.
    useEffect(() => { setPending((current) => (current !== null && current.base !== shown.value ? null : current)) }, [shown.value])
    const value = pending !== null && pending.base === shown.value ? pending.value : (shown.value ?? null)
    return (
      <Suspense fallback={selectFallback(props.label)}>
        <LazySelect label={props.label} options={options} value={value} onValueChange={(next) => {
          if (shown.isReactive) shown.setValue(next)
          else setPending({ value: next, base: shown.value })
          if (choice.isReactive) choice.setValue(next)
          if (props.action === undefined) return
          void Promise.resolve(trigger(props.label, undefined, props.action as TriggerPlan)).finally(() => {
            setTimeout(() => { setPending((current) => (current?.value === next ? null : current)) }, PENDING_MS)
          })
        }} />
      </Suspense>
    )
  },
})

const Empty = defineComponent({
  name: 'Empty',
  description: 'Empty state: title and optional hint. Use when a list has no rows.',
  props: z.object({ title: z.string(), hint: z.string().optional() }),
  component: ({ props }) => (
    <div className="flex flex-col items-center gap-1 py-4 text-center">
      <span className="text-sm font-medium">{props.title}</span>
      {props.hint === undefined ? null : <span className="text-xs text-muted-foreground">{props.hint}</span>}
    </div>
  ),
})

// Charts: the schema is here (the parser and the prompt need it); the renderer is in a lazy chunk.
const SeriesSchema = z.object({ category: z.string(), values: z.array(z.number()) })
const Series = defineComponent({ name: 'Series', description: 'One named data series with values matching labels.', props: SeriesSchema, component: () => null })
const LazyBar = lazy(() => import('./charts-impl.tsx').then((module) => ({ default: module.BarChartImpl })))
const LazyLine = lazy(() => import('./charts-impl.tsx').then((module) => ({ default: module.LineChartImpl })))
const chartFallback = <div className="dw-skeleton" style={{ height: 160 }} />
// Each chart needs its own props schema object. A shared object prints both names as one in the prompt.
const chartProps = () => z.object({ labels: z.array(z.string()), series: z.array(SeriesSchema) })
const BarChart = defineComponent({
  name: 'BarChart', description: 'Vertical bar chart for comparing values across categories.', props: chartProps(),
  component: ({ props }) => <Suspense fallback={chartFallback}><LazyBar props={props satisfies ChartProps} /></Suspense>,
})
const LineChart = defineComponent({
  name: 'LineChart', description: 'Line chart for trends over categories.', props: chartProps(),
  component: ({ props }) => <Suspense fallback={chartFallback}><LazyLine props={props satisfies ChartProps} /></Suspense>,
})

const leafRefs = [CardHeader, TextContent, Stat, Button, Input, Checkbox, Select, Badge, Progress, Alert, Separator, Table, Empty, BarChart, LineChart]
  .map((component) => component.ref)

const Row = defineComponent({
  name: 'Row',
  description: 'Horizontal group. Children sit side by side and wrap when narrow.',
  props: z.object({ children: z.array(z.union(leafRefs)) }),
  component: ({ props, renderNode }) => <div className="flex flex-wrap items-center gap-2 [&>*]:min-w-0">{renderNode(props.children)}</div>,
})

const List = defineComponent({
  name: 'List',
  description: 'Vertical list of rows, for example @Each output. Separates rows with a hairline.',
  props: z.object({ children: z.array(z.union([...leafRefs, Row.ref])) }),
  component: ({ props, renderNode }) => <div className="flex flex-col divide-y divide-border [&>*]:min-w-0">{renderNode(props.children)}</div>,
})

const Card = defineComponent({
  name: 'Card',
  description: 'The widget body. Children stack top to bottom.',
  props: z.object({ children: z.array(z.union([...leafRefs, Row.ref, List.ref])) }),
  component: ({ props, renderNode }) => <div className="flex flex-col gap-3 min-w-0" data-dw="card">{renderNode(props.children)}</div>,
})

/** The library of `shadcn-widgets@1`. The root is `Card`. */
export const widgetLibrary = createLibrary({
  root: 'Card',
  components: [Card, Row, List, CardHeader, TextContent, Stat, Button, Input, Checkbox, Select, Badge, Progress, Alert, Separator, Table, Col, Empty, BarChart, LineChart, Series],
})
