import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Combobox } from '@berberine/shell/ui/combobox.tsx'

const options = ['Board', 'Canvas', 'Code viewer', 'Council', 'Music', 'Notes', 'Tracker'].map((label) => ({ value: label, label }))
export default { title: 'Choose/Combobox', component: Combobox, parameters: { tall: true }, args: { label: 'Widget', options, value: null, onValueChange: () => {} } } satisfies Meta<typeof Combobox>
type Story = StoryObj<typeof Combobox>

export const Default: Story = { render: function Render(args) {
  const [value, setValue] = useState(args.value)
  return <Combobox {...args} value={value} onValueChange={setValue} />
} }
export const Chosen: Story = { ...Default, args: { value: 'Notes' } }
