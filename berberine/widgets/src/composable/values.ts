/**
 * The values of the ports of a slot widget (composable slot, unit `slot.host`): the start values, the fit of a new value
 * to its port, and the guide text of the ports. From the prototype `parts/slot/host/slot.ts`.
 * @module @berberine/widgets/composable/values
 */
import type { Port, Value, Values } from './types.ts'
import { SlotRefusal } from './types.ts'

/** The start value of each port. Each array is a copy, so a state never shares one with a port. */
export const startValues = (ports: readonly Port[]): Values =>
  Object.fromEntries(ports.map((port) => [port.id, Array.isArray(port.start) ? [...port.start] : port.start]))

const inRange = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/**
 * A value that fits its port: a number goes into the range of the port, and each other wrong value is refused.
 * @throws {SlotRefusal} for a value of the wrong type.
 */
export function fit(port: Port, value: unknown): Value {
  const refuse = (want: string): never => { throw new SlotRefusal(`${port.id} takes ${want}, not ${JSON.stringify(value)}. Nothing changed.`) }
  switch (port.kind) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? inRange(value, port.min, port.max) : refuse(`a number from ${String(port.min)} to ${String(port.max)}`)
    case 'switch':
      return typeof value === 'boolean' ? value : refuse('true or false')
    case 'choice':
      return typeof value === 'string' && port.options.includes(value) ? value : refuse(`one of ${port.options.join(', ')}`)
    case 'steps':
      return Array.isArray(value) && value.length === port.length && value.every((step) => typeof step === 'number' && Number.isInteger(step))
        ? (value as number[]).map((step) => inRange(step, port.min, port.max))
        : refuse(`${String(port.length)} whole numbers from ${String(port.min)} to ${String(port.max)}`)
  }
}

/**
 * The values of `values` that fit their ports.
 * @throws {SlotRefusal} for an id that is not a port, and for a value of the wrong type.
 */
export function fitAll(ports: readonly Port[], values: Readonly<Record<string, unknown>>): Values {
  const byId = new Map(ports.map((port) => [port.id, port]))
  return Object.fromEntries(Object.entries(values).map(([id, value]) => {
    const port = byId.get(id)
    if (port === undefined) throw new SlotRefusal(`there is no port "${id}". The ports are: ${ports.map((one) => one.id).join(', ')}. Nothing changed.`)
    return [id, fit(port, value)]
  }))
}

/** The range of a port, in words. */
function range(port: Port): string {
  switch (port.kind) {
    case 'number': return `${String(port.min)} to ${String(port.max)}${port.unit === undefined ? '' : ` ${port.unit}`}`
    case 'switch': return 'true or false'
    case 'choice': return port.options.join(', ')
    case 'steps': return `${String(port.length)} whole numbers, ${String(port.min)} to ${String(port.max)}`
  }
}

/**
 * The guide of a slot widget for an agent: what the widget is, how to draw, an example, the parts, and the ports.
 * @param parts - the guide of the slot parts from the catalog, or the refusal text when the catalog is unavailable.
 */
export function guideText(about: string, ports: readonly Port[], slots: readonly string[], parts: string): string {
  const number = ports.find((port) => port.kind === 'number')
  const example = number === undefined
    ? 'root = Card([Row([TextContent("A drawing"), Compare()])])'
    : `root = Card([Row([Macro("${number.label}", [{port: "${number.id}", from: ${String(number.min)}, to: ${String(number.max)}}]), Compare()])])`
  return [
    about,
    '',
    `The main part of this widget is fixed. You draw controls in its slot with "draw", for what the user asked just now. Draw few controls: one to four. After "draw" or "edit", call "look": it gives the rev, whether the drawing passed the check of the host ("validated"), whether the page showed it ("shown"), and the errors that the page found. "edit" changes only the statements that you send. Give it the rev of your last look: it refuses when the slot changed since. The slots: ${slots.join(', ')}.`,
    '',
    'Example:',
    example,
    '',
    '## Parts',
    parts,
    '',
    '## Ports',
    ...ports.map((port) => `- ${port.id} (${port.kind}): ${port.label}. ${range(port)}.${port.hint === undefined ? '' : ` ${port.hint}`}`),
  ].join('\n')
}
