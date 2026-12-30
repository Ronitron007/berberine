import type { Meta, StoryObj } from '@storybook/react-vite'
import { Bar, BarChart, CartesianGrid, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, XAxis, YAxis } from 'recharts'
import { expect, waitFor } from 'storybook/test'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@berberine/shell/ui/chart.tsx'

const data = [['Mon', 4], ['Tue', 7], ['Wed', 3], ['Thu', 9], ['Fri', 6]].map(([day, done]) => ({ day, done }))
export default { title: 'Charts/Chart', component: ChartContainer } satisfies Meta<typeof ChartContainer>
type Story = StoryObj<typeof ChartContainer>

export const Bars: Story = { render: () => (
  <ChartContainer config={{ done: { label: 'Done', color: 'var(--chart-1)' } }} className="h-40 w-full">
    <BarChart data={data}><CartesianGrid vertical={false} /><XAxis dataKey="day" tickLine={false} axisLine={false} /><ChartTooltip content={<ChartTooltipContent />} /><Bar dataKey="done" fill="var(--color-done)" radius={4} /></BarChart>
  </ChartContainer>
) }

async function readsTheSkin(canvasElement: HTMLElement) {
  await waitFor(() => expect(canvasElement.querySelectorAll('.recharts-text').length).toBeGreaterThan(2))
  const muted = document.createElement('span')
  muted.className = 'text-muted-foreground'
  canvasElement.append(muted)
  const colour = getComputedStyle(muted).color
  muted.remove()
  const texts = [...canvasElement.querySelectorAll('.recharts-text')]
  await expect([...new Set(texts.map((text) => getComputedStyle(text).fill))]).toEqual([colour])
  const greys = [...canvasElement.querySelectorAll('.recharts-surface line')].filter((line) => ['rgb(102, 102, 102)', 'rgb(204, 204, 204)'].includes(getComputedStyle(line).stroke))
  await expect(greys).toEqual([])
}

export const Axes: Story = {
  render: () => (
    <ChartContainer config={{ done: { label: 'Done', color: 'var(--chart-1)' } }} className="h-40 w-full">
      <BarChart data={data}><CartesianGrid vertical={false} /><XAxis dataKey="day" /><YAxis width={28} /><Bar dataKey="done" fill="var(--color-done)" radius={4} isAnimationActive={false} /></BarChart>
    </ChartContainer>
  ),
  play: ({ canvasElement }) => readsTheSkin(canvasElement),
}

export const Round: Story = {
  render: () => (
    <ChartContainer config={{ done: { label: 'Done', color: 'var(--chart-1)' } }} className="h-56 w-full">
      <RadarChart data={data}><PolarGrid /><PolarAngleAxis dataKey="day" /><PolarRadiusAxis /><Radar dataKey="done" fill="var(--color-done)" fillOpacity={0.5} isAnimationActive={false} /></RadarChart>
    </ChartContainer>
  ),
  play: ({ canvasElement }) => readsTheSkin(canvasElement),
}
