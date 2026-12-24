import { defineComponent } from '@openuidev/lang-core'
import { z } from 'zod'

interface Base { id: string, label: string, hint?: string }

export type Port =
  | (Base & { kind: 'number', min: number, max: number, step?: number, unit?: string, curve?: 'log', start: number })
  | (Base & { kind: 'switch', start: boolean })
  | (Base & { kind: 'choice', options: string[], start: string })
  | (Base & { kind: 'steps', length: number, min: number, max: number, start: number[] })

export type PortRef =
  | { kind: 'prop', key: string }
  | { kind: 'arrayField', key: string, field: string }
  | { kind: 'recordKeys', key: string }

const Knob = defineComponent({
  name: 'Knob', description: 'Round knob for a number port. min and max give a smaller range.',
  props: z.object({ port: z.string(), label: z.string().optional(), min: z.number().optional(), max: z.number().optional() }),
  component: null,
})

const Fader = defineComponent({
  name: 'Fader', description: 'Wide slider for a number port. min and max give a smaller range.',
  props: z.object({ port: z.string(), label: z.string().optional(), min: z.number().optional(), max: z.number().optional() }),
  component: null,
})

const Pad = defineComponent({
  name: 'Pad', description: 'One pad for two number ports: left to right, and bottom to top. edges: [left, right, bottom, top].',
  props: z.object({ x: z.string(), y: z.string(), edges: z.array(z.string()).optional() }),
  component: null,
})

const OnOff = defineComponent({
  name: 'OnOff', description: 'On and off, for a switch port.',
  props: z.object({ port: z.string(), label: z.string().optional() }),
  component: null,
})

const Choice = defineComponent({
  name: 'Choice', description: 'The options of a choice port, next to each other.',
  props: z.object({ port: z.string(), label: z.string().optional() }),
  component: null,
})

const Macro = defineComponent({
  name: 'Macro', description: 'One big knob with a name that you invent. It moves many number ports together, each one from "from" to "to".',
  props: z.object({ label: z.string(), moves: z.array(z.object({ port: z.string(), from: z.number(), to: z.number() })), hint: z.string().optional() }),
  component: null,
})

const Look = defineComponent({
  name: 'Look', description: 'A button that sets many ports at once: an idea to try. values: {port: value}.',
  props: z.object({ label: z.string(), values: z.record(z.string(), z.any()), hint: z.string().optional() }),
  component: null,
})

const Roll = defineComponent({
  name: 'Roll', description: 'The grid of a steps port, to change each step by hand.',
  props: z.object({ port: z.string(), label: z.string().optional() }),
  component: null,
})

const Compare = defineComponent({
  name: 'Compare', description: 'Hold this button to go back to how it was before this drawing.',
  props: z.object({ label: z.string().optional() }),
  component: null,
})

const Goal = defineComponent({
  name: 'Goal', description: 'A task for the user. It gets a check mark when the reading has the value "is".',
  props: z.object({ label: z.string(), reading: z.string(), is: z.string() }),
  component: null,
})

export const slotParts = { Knob, Fader, Pad, OnOff, Choice, Macro, Look, Roll, Compare, Goal }

export type SlotPartName = keyof typeof slotParts

export const slotPorts: Record<SlotPartName, PortRef[]> = {
  Knob: [{ kind: 'prop', key: 'port' }],
  Fader: [{ kind: 'prop', key: 'port' }],
  Pad: [{ kind: 'prop', key: 'x' }, { kind: 'prop', key: 'y' }],
  OnOff: [{ kind: 'prop', key: 'port' }],
  Choice: [{ kind: 'prop', key: 'port' }],
  Macro: [{ kind: 'arrayField', key: 'moves', field: 'port' }],
  Look: [{ kind: 'recordKeys', key: 'values' }],
  Roll: [{ kind: 'prop', key: 'port' }],
  Compare: [],
  Goal: [],
}
