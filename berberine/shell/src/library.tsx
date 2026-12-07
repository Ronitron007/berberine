/**
 * The component set `shadcn-widgets@1`: the widget-sized subset of the OpenUI shadcn example
 * (thesysdev/openui examples/design-systems/shadcn @ 9bc3192), plus the widget-only parts
 * Stat, Row, List, Empty, a reactive Input, a Checkbox with an action, a Button with action(), and the controls on UI SDK:
 * Select (`ui_sdk.select`), Combobox, Slider, Dialog, and Popover (`ui_sdk.controls`). The charts and the controls render
 * from lazy chunks. Ported from the overnight shell spike.
 * @module @berberine/shell/library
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
    <div className="flex flex-col gap-0.5 min-w-0" data-brne="stat">
      <span className="text-xs text-muted-foreground truncate">{props.label}</span>
      <strong className="text-2xl font-semibold tabular-nums truncate" data-brne="stat-value">{String(props.value)}</strong>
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
      <UiButton variant={props.variant ?? 'default'} size={props.size ?? 'sm'} data-brne="button"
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

// ui_sdk.value: `value` is what a control shows, a $variable or a value from a Query. A $variable takes the new value
// at once. A value from a Query changes only when the host answers, so the control shows the choice until then, or for
// PENDING_MS after the action ends. `choice` is a $variable that gets the new value before `action` runs, so a Mutation
// can read it. ui_sdk.lazy: each control part, with UI SDK, renders from its own lazy chunk, as the charts do, so a
// page with no control does not load UI SDK at the start.
const SelectOptionSchema = z.union([z.string(), z.object({ value: z.string(), label: z.string(), disabled: z.boolean().optional() })])
type OptionInput = z.infer<typeof SelectOptionSchema>
const toOptions = (options: readonly OptionInput[]) => options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option))
/** How long a choice shows after its action ends while the host value stays the same, in ms. */
const PENDING_MS = 1500

/**
 * The value rule of a control (`ui_sdk.value`): the value to show, and `commit`, which takes a choice of the person.
 * `kind` keeps the state fields of each kind of control apart.
 */
function useChoice<T>(kind: string, label: string, valueProp: unknown, choiceProp: unknown, plan: unknown) {
  const trigger = useTriggerAction()
  const shown = useStateField(`${kind}:${label}`, valueProp)
  const choice = useStateField(`${kind}:${label}:choice`, choiceProp)
  const [pending, setPending] = useState<{ value: T, base: unknown } | null>(null)
  // The hold ends when the Query field leaves the value of the time of the choice, also with no action. Thus a later
  // host write back to that value shows, and not the old choice.
  useEffect(() => { setPending((current) => (current !== null && current.base !== shown.value ? null : current)) }, [shown.value])
  const value = pending !== null && pending.base === shown.value ? pending.value : ((shown.value ?? null) as T | null)
  const commit = (next: T) => {
    if (shown.isReactive) shown.setValue(next)
    else setPending({ value: next, base: shown.value })
    if (choice.isReactive) choice.setValue(next)
    if (plan === undefined) return
    void Promise.resolve(trigger(label, undefined, plan as TriggerPlan)).finally(() => {
      setTimeout(() => { setPending((current) => (current?.value === next ? null : current)) }, PENDING_MS)
    })
  }
  return { value, commit }
}

/** The label and an empty box of the height of the control, while the chunk of a control part loads. */
const controlFallback = (label: string) => (
  <div className="flex min-w-0 flex-col gap-1" aria-busy="true">
    <span className="text-xs text-muted-foreground">{label}</span>
    <div className="h-8 w-full rounded-md border border-input opacity-50" />
  </div>
)
/** A button of the height of a trigger, off, while the chunk of the Dialog or the Popover loads. */
const triggerFallback = (label: string) => (
  <div aria-busy="true"><button type="button" disabled className="h-8 rounded-md border border-input px-3 text-sm opacity-50">{label}</button></div>
)

const LazySelect = lazy(() => import('./ui/select.tsx').then((module) => ({ default: module.Select })))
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
    const { value, commit } = useChoice<string>('select', props.label, props.value, props.choice, props.action)
    return (
      <Suspense fallback={controlFallback(props.label)}>
        <LazySelect label={props.label} options={toOptions(props.options)} value={value} onValueChange={commit} />
      </Suspense>
    )
  },
})

const LazyCombobox = lazy(() => import('./ui/combobox.tsx').then((module) => ({ default: module.Combobox })))
const Combobox = defineComponent({
  name: 'Combobox',
  description: 'Select with a text field: typed text filters the options by label, and Enter chooses the first match. options, value, action, and choice as in Select. placeholder: the text of the empty field.',
  props: z.object({
    label: z.string(),
    options: z.array(SelectOptionSchema),
    value: reactive(z.string().nullable().optional()),
    action: action().optional(),
    choice: reactive(z.string().nullable().optional()),
    placeholder: z.string().optional(),
  }),
  component: ({ props }) => {
    const { value, commit } = useChoice<string>('combobox', props.label, props.value, props.choice, props.action)
    return (
      <Suspense fallback={controlFallback(props.label)}>
        <LazyCombobox label={props.label} options={toOptions(props.options)} value={value} onValueChange={commit}
          {...(props.placeholder === undefined ? {} : { placeholder: props.placeholder })} />
      </Suspense>
    )
  },
})

const LazySlider = lazy(() => import('./ui/slider.tsx').then((module) => ({ default: module.Slider })))
const Slider = defineComponent({
  name: 'Slider',
  description: 'Number in a range, with a thumb. step: the size of one step, 1 by default. value: the shown number, a $variable or a Query field. action runs one time when a drag or a key press ends, not at each move. choice: a $variable that gets the new number before action runs; a Mutation reads it.',
  props: z.object({
    label: z.string(),
    min: z.number(),
    max: z.number(),
    step: z.number().optional(),
    value: reactive(z.number().nullable().optional()),
    action: action().optional(),
    choice: reactive(z.number().nullable().optional()),
  }),
  component: ({ props }) => {
    const { value, commit } = useChoice<number>('slider', props.label, props.value, props.choice, props.action)
    return (
      <Suspense fallback={controlFallback(props.label)}>
        <LazySlider label={props.label} min={props.min} max={props.max} value={typeof value === 'number' ? value : null} onValueCommit={commit}
          {...(props.step === undefined ? {} : { step: props.step })} />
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
const chartFallback = <div className="brne-skeleton" style={{ height: 160 }} />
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

const leafRefs = [CardHeader, TextContent, Stat, Button, Input, Checkbox, Select, Combobox, Slider, Badge, Progress, Alert, Separator, Table, Empty, BarChart, LineChart]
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

// ui_sdk.controls: the Dialog and the Popover hold program nodes. Their open state is page state, in the part.
const popupChildren = () => z.array(z.union([...leafRefs, Row.ref, List.ref]))
const LazyDialog = lazy(() => import('./ui/dialog.tsx').then((module) => ({ default: module.Dialog })))
const Dialog = defineComponent({
  name: 'Dialog',
  description: 'Button that opens a modal box with a title and children. Escape, the close button, and a press on the backdrop close it. A Button inside runs its action, and the box stays open.',
  props: z.object({ label: z.string(), title: z.string(), children: popupChildren() }),
  component: ({ props, renderNode }) => (
    <Suspense fallback={triggerFallback(props.label)}>
      <LazyDialog label={props.label} title={props.title}>{renderNode(props.children)}</LazyDialog>
    </Suspense>
  ),
})

const LazyPopover = lazy(() => import('./ui/popover.tsx').then((module) => ({ default: module.Popover })))
const Popover = defineComponent({
  name: 'Popover',
  description: 'Button that opens a small box next to it with children. Escape and a press outside close it.',
  props: z.object({ label: z.string(), children: popupChildren() }),
  component: ({ props, renderNode }) => (
    <Suspense fallback={triggerFallback(props.label)}>
      <LazyPopover label={props.label}>{renderNode(props.children)}</LazyPopover>
    </Suspense>
  ),
})

const Card = defineComponent({
  name: 'Card',
  description: 'The widget body. Children stack top to bottom.',
  props: z.object({ children: z.array(z.union([...leafRefs, Row.ref, List.ref, Dialog.ref, Popover.ref])) }),
  component: ({ props, renderNode }) => <div className="flex flex-col gap-3 min-w-0" data-brne="card">{renderNode(props.children)}</div>,
})

/** The library of `shadcn-widgets@1`. The root is `Card`. */
export const widgetLibrary = createLibrary({
  root: 'Card',
  components: [Card, Row, List, Dialog, Popover, CardHeader, TextContent, Stat, Button, Input, Checkbox, Select, Combobox, Slider, Badge, Progress, Alert, Separator, Table, Col, Empty, BarChart, LineChart, Series],
})
