import type { Meta, StoryObj } from '@storybook/react-vite'
import { Plus } from 'lucide-react'
import { Button } from '@berberine/shell/ui/button.tsx'

export default { title: 'Press/Button', component: Button, args: { children: 'Save' } } satisfies Meta<typeof Button>
type Story = StoryObj<typeof Button>

export const Default: Story = {}
export const Variants: Story = { render: () => (
  <div className="flex flex-wrap gap-2">
    {(['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const).map((variant) => <Button key={variant} variant={variant}>{variant}</Button>)}
  </div>
) }
export const Sizes: Story = { render: () => (
  <div className="flex flex-wrap items-center gap-2">
    <Button size="xs">xs</Button><Button size="sm">sm</Button><Button>default</Button><Button size="lg">lg</Button>
    <Button size="icon" aria-label="Add"><Plus /></Button>
  </div>
) }
export const Disabled: Story = { args: { disabled: true } }
