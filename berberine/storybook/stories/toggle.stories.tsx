import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { Bold, Pin } from '@berberine/shell/ui/icons.tsx'
import { Toggle } from '@berberine/shell/ui/toggle.tsx'

export default { title: 'Press/Toggle', component: Toggle, args: { label: 'Pin', icon: <Pin />, pressed: false, onPressedChange: fn() } } satisfies Meta<typeof Toggle>
type Story = StoryObj<typeof Toggle>

const Live: Story['render'] = function Render(args) {
  const [pressed, setPressed] = useState(args.pressed)
  return <Toggle {...args} pressed={pressed} onPressedChange={(next) => { args.onPressedChange(next); setPressed(next) }} />
}

export const Default: Story = { render: Live }
export const Pressed: Story = { render: Live, args: { pressed: true } }
export const IconOnly: Story = { render: Live, args: { label: 'Bold', hideLabel: true, icon: <Bold /> }, play: async ({ canvas, args }) => {
  await userEvent.tab()
  await userEvent.keyboard(' ')
  await expect(args.onPressedChange).toHaveBeenLastCalledWith(true)
  await expect(canvas.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
} }
export const Disabled: Story = { args: { disabled: true } }
