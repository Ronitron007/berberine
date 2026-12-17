import type { Meta, StoryObj } from '@storybook/react-vite'
import { Progress } from '@berberine/shell/ui/progress.tsx'

export default { title: 'State/Progress', component: Progress, args: { value: 60, 'aria-label': 'Upload' } } satisfies Meta<typeof Progress>
type Story = StoryObj<typeof Progress>

export const Default: Story = {}
export const Empty: Story = { args: { value: 0 } }
export const Full: Story = { args: { value: 100 } }
