import type { Meta, StoryObj } from '@storybook/react-vite'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@berberine/shell/ui/table.tsx'

export default { title: 'Records/Table', component: Table } satisfies Meta<typeof Table>
type Story = StoryObj<typeof Table>

export const Default: Story = { render: () => (
  <Table>
    <TableCaption>Widgets by state writes</TableCaption>
    <TableHeader><TableRow><TableHead>Widget</TableHead><TableHead className="text-right">Writes</TableHead></TableRow></TableHeader>
    <TableBody>
      {[['Tracker', 3390], ['Smoke queue', 2329], ['Music', 178]].map(([name, writes]) => <TableRow key={name}><TableCell>{name}</TableCell><TableCell className="text-right">{writes}</TableCell></TableRow>)}
    </TableBody>
  </Table>
) }
