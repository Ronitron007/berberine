import type { Meta, StoryObj } from '@storybook/react-vite'
import { Popover } from '@berberine/shell/ui/popover.tsx'

export default { title: 'Popups/Popover', component: Popover, parameters: { tall: true }, args: { label: 'Details', children: 'A small box next to its button.' } } satisfies Meta<typeof Popover>
type Story = StoryObj<typeof Popover>

export const Default: Story = {}
