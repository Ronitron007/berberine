import { createLibrary } from '@openuidev/react-lang'
import { entries, entryGroups } from './program/entries.ts'
import { ownNamesWin } from './program/own-names.ts'

export const CATALOG_ID = 'shadcn-widgets@1'

export const widgetLibrary = ownNamesWin(createLibrary({ root: 'Card', components: entries(), componentGroups: entryGroups() }))
