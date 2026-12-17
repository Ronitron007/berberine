import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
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
/** The tones of a state. Each one has a fill of its own. */
export const Tones: Story = { render: () => (
  <div className="flex flex-wrap gap-2">
    <Badge variant="success">Merged</Badge>
    <Badge variant="warning">Waits for you</Badge>
    <Badge variant="info">Draft</Badge>
    <Badge variant="destructive">Failed</Badge>
  </div>
), play: async ({ canvas }) => {
  const badges = ['Merged', 'Waits for you', 'Draft', 'Failed'].map((text) => canvas.getByText(text))
  for (const badge of badges) await expect(contrast(badge)).toBeGreaterThanOrEqual(4.5)
  await expect(new Set(badges.map((badge) => getComputedStyle(badge).backgroundColor)).size).toBe(4)
} }
