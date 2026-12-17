import type { Meta, StoryObj } from '@storybook/react-vite'
import { Switch } from '@berberine/shell/ui/switch.tsx'

export default { title: 'Choose/Switch', component: Switch } satisfies Meta<typeof Switch>
type Story = StoryObj<typeof Switch>

export const Default: Story = { render: (args) => <label className="flex items-center justify-between gap-2">Keep on top <Switch {...args} /></label> }
export const On: Story = { ...Default, args: { defaultChecked: true } }
export const Disabled: Story = { ...Default, args: { disabled: true } }
