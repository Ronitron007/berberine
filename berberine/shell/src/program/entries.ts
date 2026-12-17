/**
 * The entries of the catalog `shadcn-widgets@1`, in the groups of the guide (`kit_in_programs.guide`), and the list of
 * Nodes that each `children` argument takes (`kit_in_programs.rules.children`).
 * A new entry needs only its place in a group here. The group then puts it in the catalog, in the guide, and in the list.
 * @module @berberine/shell/program/entries
 */
import { tagSchemaId, type ComponentGroup, type LibraryDefinition } from '@openuidev/react-lang'
import { z } from 'zod'
import { Alert } from '../components/alert.tsx'
import { ShadcnBadgeComponent as Badge } from '../components/badge.tsx'
import { CardHeader } from '../components/card-header.tsx'
import { Progress } from '../components/progress.tsx'
import { Separator } from '../components/separator.tsx'
import { Col, Table } from '../components/table.tsx'
import { TextContent } from '../components/text-content.tsx'
import { BarChart, LineChart, Series } from './charts.tsx'
import { Button, Checkbox, Combobox, Input, Select, Slider } from './controls.tsx'
import { Empty, Stat } from './facts.tsx'
import { Card, Dialog, List, Popover, Row } from './layout.tsx'

type Entry = LibraryDefinition['components'][number]

/** The entries that stand only in their own parent. */
const INNER = ['Col', 'Series']

/**
 * The groups, in the order of the guide. The notes say what the entries of a group share, so their descriptions do not.
 * This is a function, because layout.tsx imports `nodes` from this file: the list must not read `Card` while the files load.
 */
function groups(): { name: string, entries: Entry[], notes: string[] }[] {
  return [
    {
      name: 'Layout',
      entries: [Card, Row, List, Dialog, Popover, Separator],
      notes: [`A Node is each component of this guide except ${INNER.join(' and ')}. A plain string is not a Node: put it in TextContent.`],
    },
    {
      name: 'Text and facts',
      entries: [CardHeader, TextContent, Stat, Badge, Progress, Alert, Empty],
      notes: [],
    },
    {
      name: 'Controls',
      entries: [Button, Input, Checkbox, Select, Combobox, Slider],
      notes: [
        'Select, Combobox, and Slider share these arguments:',
        '- value: what the control shows, a $variable or a Query field.',
        '- action: runs after a change.',
        '- choice: a $variable that gets the new value before action runs. A Mutation reads it.',
        '- options, of Select and Combobox: strings, or {value, label} objects.',
      ],
    },
    {
      name: 'Table and charts',
      entries: [Table, Col, BarChart, LineChart, Series],
      notes: [],
    },
  ]
}

/** Each entry of the catalog. */
export const entries = (): Entry[] => groups().flatMap((group) => group.entries)

/** The groups as OpenUI takes them. */
export const entryGroups = (): ComponentGroup[] =>
  groups().map(({ name, entries: members, notes }) => ({ name, components: members.map((entry) => entry.name), notes }))

/**
 * The schema of a `children` argument: each Node. The guide prints the list as `Node`.
 * Each argument gets a union of its own. zod moves a union that is in a circle out of the JSON schema of its argument, and
 * then the parser of OpenUI takes a string in the children with no error.
 */
export function nodes(): z.ZodArray<z.ZodUnion<Entry['ref'][]>> {
  const union = z.union(entries().filter((entry) => !INNER.includes(entry.name)).map((entry) => entry.ref))
  tagSchemaId(union, 'Node')
  return z.array(union)
}
