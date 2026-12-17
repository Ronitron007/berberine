import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Select } from '@berberine/shell/ui/select.tsx'

const options = [{ value: 'todo', label: 'To do' }, { value: 'doing', label: 'In progress' }, { value: 'done', label: 'Done' }, { value: 'dropped', label: 'Dropped', disabled: true }]
export default { title: 'Choose/Select', component: Select, parameters: { tall: true }, args: { label: 'Status', options, value: null, onValueChange: () => {} } } satisfies Meta<typeof Select>
type Story = StoryObj<typeof Select>

export const Default: Story = { render: function Render(args) {
  const [value, setValue] = useState(args.value)
  return <Select {...args} value={value} onValueChange={setValue} />
} }
export const Chosen: Story = { ...Default, args: { value: 'doing' } }
export const Disabled: Story = { args: { disabled: true } }
