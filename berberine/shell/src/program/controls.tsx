/**
 * The entries that a person presses, types in, or chooses with. `value`, `action`, and `choice` have one meaning in all of
 * them, which the group of the guide tells one time (`kit_in_programs.guide`, entries.ts).
 * @module @berberine/shell/program/controls
 */
import { action, defineComponent, isReactiveAssign, reactive, useGetFieldValue, useStateField, useTriggerAction, type ActionPlan } from '@openuidev/react-lang'
import { Suspense, lazy, useId } from 'react'
import { z } from 'zod'
import { Button as UiButton } from '../ui/button.tsx'
import { Checkbox as UiCheckbox } from '../ui/checkbox.tsx'
import { Input as UiInput } from '../ui/input.tsx'
import { IconByName } from './icon.tsx'
import { SelectOptionSchema, toOptions, useChoice, type TriggerPlan } from './value.ts'

// A Button that asks first, or that copies, is the same entry with one more argument: one entry for each button
// (operator, 2026-12-20). Each kind loads its part from a lazy chunk, because both parts use UI SDK (`ui_sdk.lazy`).
const LazyConfirmButton = lazy(() => import('../ui/confirm-button.tsx').then((module) => ({ default: module.ConfirmButton })))
const LazyCopyButton = lazy(() => import('../ui/copy-button.tsx').then((module) => ({ default: module.CopyButton })))

export const Button = defineComponent({
  name: 'Button',
  description: 'Button that runs an action. icon: a Lucide name before the label. confirm: true makes the first press ask "<label>?", and only a second press runs the action. copy: a text that a press copies, with no action.',
  props: z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.enum(['default', 'secondary', 'outline', 'ghost', 'destructive']).optional(),
    size: z.enum(['default', 'sm']).optional(),
    icon: z.string().optional(),
    confirm: z.boolean().optional(),
    copy: z.string().optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    const run = () => { void trigger(props.label, undefined, props.action as TriggerPlan) }
    const icon = props.icon == null ? null : <IconByName name={props.icon} />
    // The two kinds have only the quiet looks of a button: they stand beside a text or in a row.
    const quiet = props.variant === 'ghost' ? 'ghost' : 'outline'
    if (props.copy != null) {
      return <Suspense fallback={null}><LazyCopyButton text={props.copy} label={props.label} variant={quiet} /></Suspense>
    }
    if (props.confirm === true) {
      return <Suspense fallback={null}><LazyConfirmButton label={props.label} onConfirm={run} variant={quiet} icon={icon} /></Suspense>
    }
    return (
      <UiButton variant={props.variant ?? 'default'} size={props.size ?? 'sm'} data-brne="button" onClick={run}>
        {icon}{props.label}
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

const LazyChipGroup = lazy(() => import('../ui/chip-group.tsx').then((module) => ({ default: module.ChipGroup })))
export const ChipGroup = defineComponent({
  name: 'ChipGroup',
  description: 'A few short choices as chips, with none, one, or many on, such as filters. value: the values that are on. multiple: false turns the others off at a press.',
  props: z.object({
    label: z.string(),
    options: z.array(SelectOptionSchema),
    value: reactive(z.array(z.string()).nullable().optional()),
    action: action().optional(),
    choice: reactive(z.array(z.string()).nullable().optional()),
    multiple: z.boolean().optional(),
    hideLabel: z.boolean().optional(),
  }),
  component: ({ props }) => {
    const { value, commit } = useChoice<string[]>('chip-group', props.label, props.value, props.choice, props.action)
    return (
      <Suspense fallback={controlFallback(props.label)}>
        <LazyChipGroup label={props.label} options={toOptions(props.options)} value={value ?? []} onValueChange={commit}
          {...(props.multiple == null ? {} : { multiple: props.multiple })} {...(props.hideLabel == null ? {} : { hideLabel: props.hideLabel })} />
      </Suspense>
    )
  },
})

/**
 * The plan of a Composer: the action of the program, and then a step that empties the `$variable` of the text. A refused
 * Mutation stops the plan before that step, so the text stays (`kit_in_programs.rules.action`).
 */
function sendPlan(plan: unknown, target: string): ActionPlan {
  // The parser of OpenUI gives each Action([...]) of a program as `{steps}`. The type of `action()` does not say so.
  const steps = typeof plan === 'object' && plan !== null && 'steps' in plan && Array.isArray(plan.steps) ? (plan.steps as ActionPlan['steps']) : []
  return { steps: [...steps, { type: 'set', target, valueAST: { k: 'Str', v: '' } }] }
}

const LazyComposer = lazy(() => import('../ui/composer.tsx').then((module) => ({ default: module.Composer })))
export const Composer = defineComponent({
  name: 'Composer',
  description: 'A box to write and send a message. value: a $variable with the text. action runs on the button or Command+Enter. When each step of the action ends well, the box empties. After a refusal, the text stays.',
  props: z.object({
    label: z.string(),
    value: reactive(z.string()),
    action: action(),
    placeholder: z.string().optional(),
    sendLabel: z.string().optional(),
    note: z.string().optional(),
  }),
  component: ({ props }) => {
    const trigger = useTriggerAction()
    const read = useGetFieldValue()
    const field = useStateField(`composer:${props.label}`, props.value)
    const binding: unknown = props.value
    const target = isReactiveAssign(binding) ? binding.target : undefined
    const text = typeof field.value === 'string' ? field.value : ''
    const send = async () => {
      if (target === undefined) return { ok: false as const, message: 'The Composer has no $variable, so it can not send.' }
      await trigger(props.label, undefined, sendPlan(props.action, target))
      // The last step of the plan empties the text. A text that is still there was not sent.
      return read(undefined, target) === '' ? { ok: true as const } : { ok: false as const, message: '' }
    }
    return (
      <Suspense fallback={controlFallback(props.label)}>
        <LazyComposer label={props.label} value={text} onValueChange={field.setValue} onSend={send}
          {...(props.placeholder == null ? {} : { placeholder: props.placeholder })} {...(props.sendLabel == null ? {} : { sendLabel: props.sendLabel })}
          {...(props.note == null ? {} : { note: props.note })} />
      </Suspense>
    )
  },
})
