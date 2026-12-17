/**
 * The component set `shadcn-widgets@1`: the entries that a program uses by name (`kit_in_programs`). The entries are in
 * `program/` and in `components/`. They started as the widget-sized subset of the OpenUI shadcn example
 * (thesysdev/openui examples/design-systems/shadcn @ 9bc3192) and the widget-only parts. The charts and the controls on UI
 * SDK (`ui_sdk.select`, `ui_sdk.controls`) render from lazy chunks.
 * A page imports this file as `@berberine/shell/library`.
 * @module @berberine/shell/library
 */
import { createLibrary } from '@openuidev/react-lang'
import { entries, entryGroups } from './program/entries.ts'
import { ownNamesWin } from './program/own-names.ts'

/** The id of this component set. A program that names another id is refused. */
export const CATALOG_ID = 'shadcn-widgets@1'

/** The library of `shadcn-widgets@1`. The root is `Card`. A page adds its own components with `extend`. */
export const widgetLibrary = ownNamesWin(createLibrary({ root: 'Card', components: entries(), componentGroups: entryGroups() }))
