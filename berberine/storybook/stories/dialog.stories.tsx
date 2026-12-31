import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Dialog, DialogActions } from '@berberine/shell/ui/dialog.tsx'

export default { title: 'Popups/Dialog', component: Dialog, parameters: { tall: true }, args: { label: 'Open the dialog', title: 'Clear the board?', children: 'All shapes go away. You can undo this.' } } satisfies Meta<typeof Dialog>
type Story = StoryObj<typeof Dialog>

export const Default: Story = {}
export const WithButtons: Story = { args: { children: <>All shapes go away.<DialogActions><Button variant="outline">Keep them</Button><Button variant="destructive">Clear</Button></DialogActions></> } }
