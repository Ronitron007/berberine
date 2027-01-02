import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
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
export const IconOnlyShowsItsLabel: Story = { render: Live, parameters: { tall: true }, args: { label: 'Bold', hideLabel: true, icon: <Bold /> }, decorators: [(Story) => <div className="pt-12"><Story /></div>], play: async ({ canvas }) => {
  await userEvent.hover(canvas.getByRole('button', { name: 'Bold' }))
  await waitFor(async () => { await expect(canvas.getByRole('tooltip')).toBeVisible() }, { timeout: 3000 })
} }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas, args }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Pin' }), { pointerEventsCheck: 0 })
  await expect(args.onPressedChange).not.toHaveBeenCalled()
} }
export const Busy: Story = { args: { busy: true }, play: async ({ canvas, args }) => {
  const toggle = canvas.getByRole('button', { name: 'Pin' })
  toggle.focus()
  await userEvent.click(toggle)
  await userEvent.keyboard(' ')
  await expect(args.onPressedChange).not.toHaveBeenCalled()
  await expect(toggle).toHaveFocus()
} }
