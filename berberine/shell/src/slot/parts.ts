/**
 * The parts that an agent draws in a slot (composable slot, unit `slot.catalog`). This file holds the one definition of
 * each part: its name, its description, and its props, with no renderer. The props come from the prototype
 * `parts/slot/page/parts.tsx`. `OnOff` is the `Toggle` of the prototype, because the kit keeps `Switch` and `Toggle` for
 * its own entries (`docs/specs/kit-in-programs.md`, plan delta D1). The page binds a renderer to each part, and the host
 * checks a drawing with the schema of `dist/slot-catalog.json`.
 * @module @berberine/shell/slot/parts
 */
import { defineComponent } from '@openuidev/lang-core'
import { z } from 'zod'

interface Base { id: string, label: string, hint?: string }

/** A port of a slot widget: a named thing that the user and the agent both set. A slot part names it by its `id`. */
export type Port =
  | (Base & { kind: 'number', min: number, max: number, step?: number, unit?: string, curve?: 'log', start: number })
  | (Base & { kind: 'switch', start: boolean })
  | (Base & { kind: 'choice', options: string[], start: string })
  | (Base & { kind: 'steps', length: number, min: number, max: number, start: number[] })

/**
 * A prop of a slot part that names ports. `toJSONSchema` drops the metadata of zod, so the catalog lists these by hand:
 * - `prop`: the string prop `key` is a port id.
 * - `arrayField`: the field `field` of each object of the array prop `key` is a port id.
 * - `recordKeys`: each key of the record prop `key` is a port id.
 */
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

/** The slot parts by name, in the order of the guide. Each one has `component: null`: the page gives the renderer. */
export const slotParts = { Knob, Fader, Pad, OnOff, Choice, Macro, Look, Roll, Compare, Goal }

/** The name of a slot part. */
export type SlotPartName = keyof typeof slotParts

/**
 * The props of each slot part that name ports. `Goal` names a reading, not a port, and `Compare` names nothing.
 * The host checks each port id of a drawing against the ports of its widget with this table.
 */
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
