export interface Lamp { id: string, name: string, room: string, on: boolean }

export type Lights =
  | { kind: 'loading' }
  | { kind: 'failed', reason: string }
  | { kind: 'ready', lamps: Lamp[] }

const lamp = (name: string, room: string, on: boolean): Lamp => ({ id: `${room}/${name}`, name, room, on })

export const FIXTURES = {
  evening: { kind: 'ready', lamps: [lamp('Reading lamp', 'Living room', true), lamp('Shelf strip', 'Living room', true), lamp('Hall light', 'Hall', false)] },
  empty: { kind: 'ready', lamps: [] },
  loading: { kind: 'loading' },
  failed: { kind: 'failed', reason: 'The bridge in the hall does not answer.' },
  many: { kind: 'ready', lamps: ['Sofa', 'Shelf', 'Window', 'Desk', 'Bed left', 'Bed right', 'Sink', 'Table', 'Hall', 'Stairs', 'Porch', 'Garden'].map((name, at) => lamp(name, at < 4 ? 'Living room' : at < 8 ? 'Upstairs' : 'Outside', at % 3 !== 0)) },
  long: { kind: 'ready', lamps: [lamp('The lamp with the crooked shade that grandmother brought from Lisbon', 'The small room behind the kitchen', true), lamp('Donaudampfschifffahrtsgesellschaftslampe', 'Wohnzimmer', false)] },
} satisfies Record<string, Lights>
export type Fixture = keyof typeof FIXTURES
