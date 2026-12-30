import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { Textarea } from '@berberine/shell/ui/textarea.tsx'
import { lineOf } from './line-of.ts'

export default { title: 'Type/Textarea', component: Textarea, args: { label: 'Message', value: '', placeholder: 'Write to the board', onValueChange: fn() } } satisfies Meta<typeof Textarea>
type Story = StoryObj<typeof Textarea>

const Live: Story['render'] = function Render(args) {
  const [value, setValue] = useState(args.value)
  return <Textarea {...args} value={value} onValueChange={(next) => { args.onValueChange(next); setValue(next) }} />
}

export const Default: Story = { render: Live }
export const GrowsWithTheText: Story = { render: Live, play: async ({ canvas }) => {
  const box = canvas.getByRole('textbox', { name: 'Message' })
  const start = box.offsetHeight
  await expect(start).toBeGreaterThan(2 * lineOf(box))
  await userEvent.type(box, 'One{Enter}Two{Enter}Three{Enter}Four')
  await expect(box).toHaveValue('One\nTwo\nThree\nFour')
  await expect(box.offsetHeight).toBeGreaterThan(start)
  await userEvent.type(box, '{Enter}line'.repeat(20))
  await expect(box.offsetHeight).toBeLessThan(260)
} }
export const CommandEnterSends: Story = { render: Live, args: { onSubmit: fn(), help: 'Command+Enter sends it.' }, play: async ({ canvas, args }) => {
  const box = canvas.getByRole('textbox', { name: 'Message' })
  await userEvent.type(box, 'Hello{Enter}you')
  await expect(args.onSubmit).not.toHaveBeenCalled()
  await userEvent.keyboard(navigator.platform.startsWith('Mac') ? '{Meta>}{Enter}{/Meta}' : '{Control>}{Enter}{/Control}')
  await expect(args.onSubmit).toHaveBeenCalledExactlyOnceWith('Hello\nyou')
  await expect(box).toHaveValue('Hello\nyou')
  await expect(box).toHaveAccessibleDescription('Command+Enter sends it.')
} }
export const Invalid: Story = { args: { value: 'x', error: 'Write at least one sentence.' }, play: async ({ canvas }) => {
  await expect(canvas.getByRole('textbox')).toBeInvalid()
  await expect(canvas.getByText('Write at least one sentence.')).toBeVisible()
} }
export const Disabled: Story = { args: { disabled: true, value: 'You can not change this.' }, play: async ({ canvas, args }) => {
  await expect(canvas.getByRole('textbox')).toBeDisabled()
  await userEvent.type(canvas.getByRole('textbox'), 'x')
  await expect(args.onValueChange).not.toHaveBeenCalled()
} }
