import { useStateField, useTriggerAction } from '@openuidev/react-lang'
import { useEffect, useState } from 'react'
import { z } from 'zod'

export type TriggerPlan = Parameters<ReturnType<typeof useTriggerAction>>[2]

export const SelectOptionSchema = z.union([z.string(), z.object({ value: z.string(), label: z.string(), disabled: z.boolean().optional() })])
type OptionInput = z.infer<typeof SelectOptionSchema>
export const toOptions = (options: readonly OptionInput[]) => options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option))
const PENDING_MS = 1500

export function useChoice<T>(kind: string, label: string, valueProp: unknown, choiceProp: unknown, plan: unknown) {
  const trigger = useTriggerAction()
  const shown = useStateField(`${kind}:${label}`, valueProp)
  const choice = useStateField(`${kind}:${label}:choice`, choiceProp)
  const [pending, setPending] = useState<{ value: T, base: unknown } | null>(null)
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
