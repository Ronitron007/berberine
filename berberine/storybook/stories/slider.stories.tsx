import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Slider } from '@berberine/shell/ui/slider.tsx'

export default { title: 'Choose/Slider', component: Slider, args: { label: 'Volume', min: 0, max: 100, value: 40, onValueCommit: () => {} } } satisfies Meta<typeof Slider>
type Story = StoryObj<typeof Slider>

export const Default: Story = { render: function Render(args) {
  const [value, setValue] = useState(args.value)
  return <Slider {...args} value={value} onValueCommit={setValue} />
} }
export const Disabled: Story = { args: { disabled: true } }
