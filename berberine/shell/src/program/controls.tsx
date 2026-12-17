/**
 * The entries that a person presses, types in, or chooses with. `value`, `action`, and `choice` have one meaning in all of
 * them, which the group of the guide tells one time (`kit_in_programs.guide`, entries.ts).
 * @module @berberine/shell/program/controls
 */
import { action, defineComponent, reactive, useStateField, useTriggerAction } from '@openuidev/react-lang'
import { Suspense, lazy, useId } from 'react'
import { z } from 'zod'
import { Button as UiButton } from '../ui/button.tsx'
import { Checkbox as UiCheckbox } from '../ui/checkbox.tsx'
import { Input as UiInput } from '../ui/input.tsx'
import { SelectOptionSchema, toOptions, useChoice, type TriggerPlan } from './value.ts'

export const Button = defineComponent({
  name: 'Button',
  description: 'Button that runs an action.',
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

export const Input = defineComponent({
  name: 'Input',
  description: 'Text field. Bind a $variable as value to read it in actions.',
  props: z.object({ name: z.string(), placeholder: z.string().optional(), value: reactive(z.string().optional()) }),
  component: ({ props }) => {
    const field = useStateField(props.name, props.value)
    return (
      <UiInput className="h-8 w-auto flex-1 min-w-32" name={props.name} placeholder={props.placeholder}
        value={field.value ?? ''} onChange={(event) => { field.setValue(event.target.value) }} />
    )
  },
})

export const Checkbox = defineComponent({
  name: 'Checkbox',
  description: 'Checkbox with a label. checked shows the state, and action runs on each toggle.',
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

/** The label and an empty box of the height of the control, while the chunk of a control part loads. */
const controlFallback = (label: string) => (
  <div className="flex min-w-0 flex-col gap-1" aria-busy="true">
    <span className="text-xs text-muted-foreground">{label}</span>
    <div className="h-8 w-full rounded-md border border-input opacity-50" />
  </div>
)

// ui_sdk.lazy: each control part, with UI SDK, renders from its own lazy chunk, as the charts do, so a page with no control
// does not load UI SDK at the start.
const LazySelect = lazy(() => import('../ui/select.tsx').then((module) => ({ default: module.Select })))
export const Select = defineComponent({
  name: 'Select',
  description: 'Dropdown with a label.',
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

const LazyCombobox = lazy(() => import('../ui/combobox.tsx').then((module) => ({ default: module.Combobox })))
export const Combobox = defineComponent({
  name: 'Combobox',
  description: 'Select with a text field: typed text filters the options by label, and Enter chooses the first match. placeholder: the text of the empty field.',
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

const LazySlider = lazy(() => import('../ui/slider.tsx').then((module) => ({ default: module.Slider })))
export const Slider = defineComponent({
  name: 'Slider',
  description: 'Number in a range, with a thumb. step: the size of one step, 1 by default. action runs one time when a drag or a key press ends, not at each move.',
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
