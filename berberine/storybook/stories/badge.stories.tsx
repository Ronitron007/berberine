import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { Clock } from 'lucide-react'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { contrast } from './contrast.ts'

export default { title: 'Facts/Badge', component: Badge, args: { children: 'Review' } } satisfies Meta<typeof Badge>
type Story = StoryObj<typeof Badge>

export const Default: Story = {}
export const Variants: Story = { render: () => (
  <div className="flex flex-wrap gap-2">
    {(['default', 'secondary', 'destructive', 'outline', 'ghost', 'link'] as const).map((variant) => <Badge key={variant} variant={variant}>{variant}</Badge>)}
  </div>
) }
export const Tones: Story = { render: () => (
  <div className="flex flex-wrap gap-2">
    <Badge variant="success">Merged</Badge>
    <Badge variant="warning">Waits for you</Badge>
    <Badge variant="info">Draft</Badge>
    <Badge variant="destructive">Failed</Badge>
    <Badge variant="warning"><Clock />Late</Badge>
  </div>
), play: async ({ canvas }) => {
  const iconsOf = (text: string) => [...canvas.getByText(text).querySelectorAll('svg')].filter((icon) => icon.checkVisibility()).map((icon) => icon.classList.contains('lucide-triangle-alert'))
  await expect(iconsOf('Waits for you')).toEqual([true])
  await expect(iconsOf('Late')).toEqual([false])
  await expect(iconsOf('Failed')).toEqual([])
  const badges = ['Merged', 'Waits for you', 'Draft', 'Failed'].map((text) => canvas.getByText(text))
  for (const badge of badges) await expect(contrast(badge)).toBeGreaterThanOrEqual(4.5)
  await expect(new Set(badges.map((badge) => { const style = getComputedStyle(badge); return `${style.backgroundColor} ${style.color}` })).size).toBe(4)
} }
