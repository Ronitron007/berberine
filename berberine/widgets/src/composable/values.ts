import type { Port, Value, Values } from './types.ts'
import { SlotRefusal } from './types.ts'

export const startValues = (ports: readonly Port[]): Values =>
  Object.fromEntries(ports.map((port) => [port.id, Array.isArray(port.start) ? [...port.start] : port.start]))

const inRange = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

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

export function fitAll(ports: readonly Port[], values: Readonly<Record<string, unknown>>): Values {
  const byId = new Map(ports.map((port) => [port.id, port]))
  return Object.fromEntries(Object.entries(values).map(([id, value]) => {
    const port = byId.get(id)
    if (port === undefined) throw new SlotRefusal(`there is no port "${id}". The ports are: ${ports.map((one) => one.id).join(', ')}. Nothing changed.`)
    return [id, fit(port, value)]
  }))
}

function range(port: Port): string {
  switch (port.kind) {
    case 'number': return `${String(port.min)} to ${String(port.max)}${port.unit === undefined ? '' : ` ${port.unit}`}`
    case 'switch': return 'true or false'
    case 'choice': return port.options.join(', ')
    case 'steps': return `${String(port.length)} whole numbers, ${String(port.min)} to ${String(port.max)}`
  }
}

export function guideText(about: string, ports: readonly Port[], slots: readonly string[], parts: string): string {
  const number = ports.find((port) => port.kind === 'number')
  const example = number === undefined
    ? 'root = Card([Row([TextContent("A drawing"), Compare()])])'
    : `root = Card([Row([Macro("${number.label}", [{port: "${number.id}", from: ${String(number.min)}, to: ${String(number.max)}}]), Compare()])])`
  return [
    about,
    '',
    `The main part of this widget is fixed. You draw a program in its slot with "draw", for what the user asked just now. "draw" and "edit" answer when the page showed the new rev: the rev, whether the page showed it ("shown"), and the errors that the page found. A minimised window answers at once with shown false. "edit" changes only the statements that you send. Give it the name of the drawing and the rev of your last draw or edit in this slot: it works also when the user opened another drawing, and refuses when the drawing changed since. A slot keeps each drawing: give a new thing a new name, and drop a drawing only when the user asks. The slots: ${slots.join(', ')}.`,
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
