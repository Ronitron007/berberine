/**
 * The entries that only show something: `Stat` and `Empty`. The other ones of this kind are in `../components/`, which a
 * page can also import.
 * @module @berberine/shell/program/facts
 */
import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { Empty as UiEmpty } from '../ui/empty.tsx'
import { Stat as UiStat } from '../ui/stat.tsx'

export const Stat = defineComponent({
  name: 'Stat',
  description: 'Key number: small label, large value, and a note below.',
  props: z.object({ label: z.string(), value: z.union([z.string(), z.number()]), note: z.string().optional() }),
  component: ({ props }) => <UiStat label={props.label} value={props.value} {...(props.note === undefined ? {} : { note: props.note })} />,
})

export const Empty = defineComponent({
  name: 'Empty',
  description: 'Empty state. Use when a list has no rows.',
  props: z.object({ title: z.string(), hint: z.string().optional() }),
  component: ({ props }) => <UiEmpty title={props.title} {...(props.hint === undefined ? {} : { hint: props.hint })} />,
})
