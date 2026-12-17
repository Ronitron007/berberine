import type { Meta, StoryObj } from '@storybook/react-vite'
import { Bar, BarChart, CartesianGrid, XAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@berberine/shell/ui/chart.tsx'

const data = [['Mon', 4], ['Tue', 7], ['Wed', 3], ['Thu', 9], ['Fri', 6]].map(([day, done]) => ({ day, done }))
export default { title: 'Charts/Chart', component: ChartContainer } satisfies Meta<typeof ChartContainer>
type Story = StoryObj<typeof ChartContainer>

export const Bars: Story = { render: () => (
  <ChartContainer config={{ done: { label: 'Done', color: 'var(--chart-1)' } }} className="h-40 w-full">
    <BarChart data={data}><CartesianGrid vertical={false} /><XAxis dataKey="day" tickLine={false} axisLine={false} /><ChartTooltip content={<ChartTooltipContent />} /><Bar dataKey="done" fill="var(--color-done)" radius={4} /></BarChart>
  </ChartContainer>
) }
