import type { Meta, StoryObj } from '@storybook/react-vite'
import { Dialog } from '@berberine/shell/ui/dialog.tsx'

export default { title: 'Popups/Dialog', component: Dialog, parameters: { tall: true }, args: { label: 'Open the dialog', title: 'Clear the board?', children: 'All shapes go away. You can undo this.' } } satisfies Meta<typeof Dialog>
type Story = StoryObj<typeof Dialog>

export const Default: Story = {}
