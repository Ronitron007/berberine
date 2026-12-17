/**
 * The value rule of the controls of a program (`ui_sdk.value`), and the plan of an action.
 * @module @berberine/shell/program/value
 */
import { useStateField, useTriggerAction } from '@openuidev/react-lang'
import { useEffect, useState } from 'react'
import { z } from 'zod'

// action() gives a wider type than useTriggerAction takes under exactOptionalPropertyTypes; the values are the same.
export type TriggerPlan = Parameters<ReturnType<typeof useTriggerAction>>[2]

// ui_sdk.value: `value` is what a control shows, a $variable or a value from a Query. A $variable takes the new value
// at once. A value from a Query changes only when the host answers, so the control shows the choice until then, or for
// PENDING_MS after the action ends. `choice` is a $variable that gets the new value before `action` runs, so a Mutation
// can read it.
export const SelectOptionSchema = z.union([z.string(), z.object({ value: z.string(), label: z.string(), disabled: z.boolean().optional() })])
type OptionInput = z.infer<typeof SelectOptionSchema>
export const toOptions = (options: readonly OptionInput[]) => options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option))
/** How long a choice shows after its action ends while the host value stays the same, in ms. */
const PENDING_MS = 1500

/**
 * The value rule of a control (`ui_sdk.value`): the value to show, and `commit`, which takes a choice of the person.
 * `kind` keeps the state fields of each kind of control apart.
 */
export function useChoice<T>(kind: string, label: string, valueProp: unknown, choiceProp: unknown, plan: unknown) {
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
