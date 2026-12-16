import type { Meta, StoryObj } from '@storybook/react-vite'
import { Badge } from '@berberine/shell/ui/badge.tsx'

export default { title: 'Facts/Badge', component: Badge, args: { children: 'Review' } } satisfies Meta<typeof Badge>
type Story = StoryObj<typeof Badge>

export const Default: Story = {}
export const Variants: Story = { render: () => (
  <div className="flex flex-wrap gap-2">
    {(['default', 'secondary', 'destructive', 'outline', 'ghost', 'link'] as const).map((variant) => <Badge key={variant} variant={variant}>{variant}</Badge>)}
  </div>
) }
