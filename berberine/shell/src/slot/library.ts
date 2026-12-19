/**
 * The library of a slot (composable slot, unit `slot.catalog`): the entries of `shadcn-widgets@1` and the slot parts of
 * `parts.ts`, which stand in the children of Card, Row, List, Dialog, and Popover. Its slot parts have no renderer, so the
 * library only gives the schema, for `scripts/slot-catalog.ts`. It imports no CSS, so tsx loads it in Node.
 * @module @berberine/shell/slot/library
 */
import type { DefinedComponent, Library } from '@openuidev/lang-core'
import type { z } from 'zod'
import { widgetLibrary } from '../library.tsx'
import { slotParts } from './parts.ts'

/** The children props that take a slot part. */
export const SLOT_PARENTS = ['Card.children', 'Row.children', 'List.children', 'Dialog.children', 'Popover.children']

/** Each part with the parents that take it, as `extend` of a library adds it. */
export function withSlots<C>(parts: DefinedComponent<z.core.$ZodObject, C>[]): { component: DefinedComponent<z.core.$ZodObject, C>, slots: string[] }[] {
  return parts.map((component) => ({ component, slots: SLOT_PARENTS }))
}

/** `widgetLibrary` as a library of schemas: here a part has a React renderer or none. */
const schemas: Required<Library<unknown, never>> = widgetLibrary

/** The library of a slot. The root is `Card`. Its `toJSONSchema()` is the schema of `dist/slot-catalog.json`. */
export const slotLibrary = schemas.extend({ components: { add: withSlots(Object.values(slotParts)) } })
