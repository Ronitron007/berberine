import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { Stat } from '@berberine/shell/ui/stat.tsx'
import { contrast } from './contrast.ts'

export default { title: 'Facts/Stat', component: Stat, args: { label: 'Steps', value: '8,412' } } satisfies Meta<typeof Stat>
type Story = StoryObj<typeof Stat>

const part = (name: string) => document.querySelector<HTMLElement>(`[data-brne=stat${name}]`)

export const Default: Story = { play: async () => { await expect(part('')?.children).toHaveLength(2) } }
export const Everything: Story = { args: { label: 'Weight', value: 72.4, unit: 'kg', change: '-0.6', changeTone: 'success', note: 'since Monday' }, play: async () => {
  await expect(part('-value')).toHaveTextContent(/^72.4$/)
  await expect(part('')).toHaveTextContent('Weight72.4kg-0.6 since Monday')
} }
/** The page picks the colour: less weight can be good, and fewer steps can not. */
export const Changes: Story = { render: () => (
  <div className="grid grid-cols-2 gap-4">
    <Stat label="Steps" value="8,412" change="+340" changeTone="success" />
    <Stat label="Sleep" value="5:10" unit="h" change="-1:20" changeTone="warning" />
    <Stat label="Failed runs" value={4} change="+3" changeTone="destructive" note="today" />
    <Stat label="Posts" value={0} change="0" note={false} />
  </div>
), play: async () => {
  const changes = [...document.querySelectorAll('[data-brne=stat-change]')]
  await expect(new Set(changes.map((change) => getComputedStyle(change).color)).size).toBe(4)
  for (const change of changes) await expect(contrast(change)).toBeGreaterThanOrEqual(4.5)
} }
export const Hero: Story = { args: { size: 'hero', label: 'Spent this month', value: '$1,284', change: '+12%', changeTone: 'warning', note: 'of a budget of $1,500' } }
export const Large: Story = { args: { size: 'lg', label: 'Heart rate', value: 58, unit: 'bpm' } }
/** A long value is cut off, and the unit stays. */
export const LongValue: Story = { args: { size: 'hero', value: '1,234,567,890', unit: 'kr', label: 'A label that is far too long for the one line that it has', note: 'A long note wraps to the next line, so nothing of it is lost.' }, play: async () => {
  const unit = part('-unit')!.getBoundingClientRect()
  await expect(unit.width).toBeGreaterThan(10)
  await expect(unit.right).toBeLessThanOrEqual(part('')!.getBoundingClientRect().right + 0.5)
} }
