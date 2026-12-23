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
import { Empty, KeyValue, Message, Skeleton, Stat, StatusDot, StatusLine, Text, TimeText } from './facts.tsx'
import { Icon } from './icon.tsx'
import { Stage } from './stage.tsx'
import { Card, Dialog, List, ListRow, Popover, Row } from './layout.tsx'

type Entry = LibraryDefinition['components'][number]

const INNER = ['Col', 'Series']

function groups(): { name: string, entries: Entry[], notes: string[] }[] {
  return [
    {
      name: 'Layout',
      entries: [Card, Row, List, ListRow, Dialog, Popover, Separator],
      notes: [`A Node is each component of this guide except ${INNER.join(' and ')}. A plain string is not a Node: put it in Text.`],
    },
    {
      name: 'Text and facts',
      entries: [CardHeader, Text, Icon, StatusDot, StatusLine, TimeText, Stat, Badge, Progress, Alert, Empty, Skeleton, KeyValue, Message],
      notes: [
        'icon, of Icon, Empty, and the avatar of Message: a Lucide name, such as "trash-2". A name that Lucide does not have draws nothing.',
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
      entries: [Table, Col, BarChart, LineChart, Series, Heatmap, Stage],
      notes: [],
    },
  ]
}

const HIDDEN: Entry[] = [TextContent]

export const entries = (): Entry[] => [...groups().flatMap((group) => group.entries), ...HIDDEN]

export const entryGroups = (): ComponentGroup[] =>
  groups().map(({ name, entries: members, notes }) => ({ name, components: members.map((entry) => entry.name), notes }))

export function node(): z.ZodUnion<Entry['ref'][]> {
  const union = z.union(entries().filter((entry) => !INNER.includes(entry.name)).map((entry) => entry.ref))
  tagSchemaId(union, 'Node')
  return union
}

export function nodes(): z.ZodArray<z.ZodUnion<Entry['ref'][]>> {
  return z.array(node())
}
