import type { DefinedComponent, Library } from '@openuidev/lang-core'
import type { z } from 'zod'
import { widgetLibrary } from '../library.tsx'
import { slotParts } from './parts.ts'

export const SLOT_PARENTS = ['Card.children', 'Row.children', 'List.children', 'Dialog.children', 'Popover.children']

export function withSlots<C>(parts: DefinedComponent<z.core.$ZodObject, C>[]): { component: DefinedComponent<z.core.$ZodObject, C>, slots: string[] }[] {
  return parts.map((component) => ({ component, slots: SLOT_PARENTS }))
}

const schemas: Required<Library<unknown, never>> = widgetLibrary

export const slotLibrary = schemas.extend({ components: { add: withSlots(Object.values(slotParts)) } })
