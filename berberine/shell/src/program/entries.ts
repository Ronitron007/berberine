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
import { BarChart, Heatmap, LineChart, Series } from './charts.tsx'
import { Button, Checkbox, ChipGroup, Combobox, Composer, Input, Select, Slider } from './controls.tsx'
import { Avatar, ClampedText, Empty, KeyValue, Message, Skeleton, Stat, StatusDot, StatusLine, Text, TimeText } from './facts.tsx'
import { Icon } from './icon.tsx'
import { Card, Dialog, List, ListRow, Popover, Row } from './layout.tsx'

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
      entries: [Card, Row, List, ListRow, Dialog, Popover, Separator],
      notes: [`A Node is each component of this guide except ${INNER.join(' and ')}. A plain string is not a Node: put it in Text.`],
    },
    {
      name: 'Text and facts',
      entries: [CardHeader, Text, Icon, Avatar, StatusDot, StatusLine, TimeText, ClampedText, Stat, Badge, Progress, Alert, Empty, Skeleton, KeyValue, Message],
      notes: [
        'icon, of Icon, Avatar, Empty, and the avatar of Message: a Lucide name, such as "trash-2". A name that Lucide does not have draws nothing.',
        'A time, of TimeText and Message: an ISO text, such as "2026-12-17T09:30:00Z", or the milliseconds since 1970.',
      ],
    },
    {
      name: 'Controls',
      entries: [Button, Input, Checkbox, Select, Combobox, Slider, ChipGroup, Composer],
      notes: [
        'Select, Combobox, Slider, and ChipGroup share these arguments:',
        '- value: what the control shows, a $variable or a Query field.',
        '- action: runs after a change.',
        '- choice: a $variable that gets the new value before action runs. A Mutation reads it.',
        '- options, of Select, Combobox, and ChipGroup: strings, or {value, label} objects.',
      ],
    },
    {
      name: 'Table and charts',
      entries: [Table, Col, BarChart, LineChart, Series, Heatmap],
      notes: [],
    },
  ]
}

/** The entries that a program can still use, and that the guide does not list (`kit_in_programs.names`). */
const HIDDEN: Entry[] = [TextContent]

/** Each entry of the catalog. */
export const entries = (): Entry[] => [...groups().flatMap((group) => group.entries), ...HIDDEN]

/** The groups as OpenUI takes them. */
export const entryGroups = (): ComponentGroup[] =>
  groups().map(({ name, entries: members, notes }) => ({ name, components: members.map((entry) => entry.name), notes }))

/**
 * The schema of one Node, such as the leading of a ListRow. The guide prints it as `Node`.
 * Each argument gets a union of its own. zod moves a union that is in a circle out of the JSON schema of its argument, and
 * then the parser of OpenUI takes a string in the place of a Node with no error.
 */
export function node(): z.ZodUnion<Entry['ref'][]> {
  const union = z.union(entries().filter((entry) => !INNER.includes(entry.name)).map((entry) => entry.ref))
  tagSchemaId(union, 'Node')
  return union
}

/** The schema of a `children` argument: each Node, in a list of its own (see `node`). */
export function nodes(): z.ZodArray<z.ZodUnion<Entry['ref'][]>> {
  return z.array(node())
}
