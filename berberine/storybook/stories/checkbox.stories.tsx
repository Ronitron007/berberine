import type { Meta, StoryObj } from '@storybook/react-vite'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'

export default { title: 'Choose/Checkbox', component: Checkbox } satisfies Meta<typeof Checkbox>
type Story = StoryObj<typeof Checkbox>

export const Default: Story = { render: (args) => <label className="flex items-center gap-2"><Checkbox {...args} /> Show done items</label> }
export const Checked: Story = { ...Default, args: { defaultChecked: true } }
export const Disabled: Story = { ...Default, args: { disabled: true } }
