import type { Meta, StoryObj } from '@storybook/react-vite'
import { Input } from '@berberine/shell/ui/input.tsx'

export default { title: 'Type/Input', component: Input, args: { 'aria-label': 'Name', placeholder: 'Your name' } } satisfies Meta<typeof Input>
type Story = StoryObj<typeof Input>

export const Default: Story = {}
export const Filled: Story = { args: { defaultValue: 'Health Compass' } }
export const Invalid: Story = { args: { defaultValue: 'not an email', 'aria-invalid': true } }
export const Disabled: Story = { args: { disabled: true } }
