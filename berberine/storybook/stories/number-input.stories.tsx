import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { NumberInput } from '@berberine/shell/ui/number-input.tsx'

export default { title: 'Type/NumberInput', component: NumberInput, args: { label: 'Weight', value: 72, unit: 'kg', onValueChange: fn(), onValueCommit: fn() } } satisfies Meta<typeof NumberInput>
type Story = StoryObj<typeof NumberInput>

const Live: Story['render'] = function Render(args) {
  const [value, setValue] = useState(args.value)
  return <NumberInput {...args} value={value} onValueChange={(next) => { args.onValueChange(next); setValue(next) }} />
}

export const Default: Story = { render: Live }
export const Empty: Story = { render: Live, args: { value: null, placeholder: 'For example 72' }, play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Weight' })
  await userEvent.type(field, '70')
  await expect(args.onValueChange).toHaveBeenLastCalledWith(70)
  await userEvent.clear(field)
  await expect(args.onValueChange).toHaveBeenLastCalledWith(null)
} }
export const Keyboard: Story = { render: Live, args: { min: 0, max: 100 }, play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Weight' })
  await expect(field).toHaveAccessibleDescription('kg')
  await userEvent.tab()
  for (const [keys, value] of [['{ArrowUp}', 73], ['{ArrowDown}{ArrowDown}', 71], ['{Shift>}{ArrowUp}{/Shift}', 81], ['{PageDown}', 71], ['{End}', 100], ['{Home}', 0]] as const) {
    await userEvent.keyboard(keys)
    await expect(args.onValueChange).toHaveBeenLastCalledWith(value)
    await expect(args.onValueCommit).toHaveBeenLastCalledWith(value)
  }
} }
export const Buttons: Story = { render: Live, args: { value: 2, min: 1, max: 3, unit: 'people', label: 'Guests' }, play: async ({ canvas, args }) => {
  const [less, more] = [canvas.getByRole('button', { name: 'Decrease Guests' }), canvas.getByRole('button', { name: 'Increase Guests' })]
  await userEvent.click(more)
  await expect(args.onValueChange).toHaveBeenCalledExactlyOnceWith(3)
  await expect(args.onValueCommit).toHaveBeenCalledExactlyOnceWith(3)
  await expect(more).toBeDisabled()
  await userEvent.click(less)
  await expect(canvas.getByRole('textbox')).toHaveValue('2')
} }
export const TypedOverTheLimit: Story = { render: Live, args: { value: 5, min: 1, max: 12, unit: 'hours', label: 'Sleep' }, play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Sleep' })
  await userEvent.clear(field)
  await userEvent.type(field, '40')
  // 4 is inside the limits, and 40 is not.
  await expect(args.onValueChange).toHaveBeenLastCalledWith(4)
  await userEvent.tab()
  await expect(args.onValueChange).toHaveBeenLastCalledWith(12)
  await expect(args.onValueCommit).toHaveBeenCalledExactlyOnceWith(12)
  await expect(field).toHaveValue('12')
} }
export const Decimals: Story = { render: Live, args: { value: 98.6, step: 0.1, unit: '°F', label: 'Temperature' }, play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Temperature' })
  await userEvent.type(field, '{ArrowUp}{ArrowUp}')
  await expect(args.onValueChange).toHaveBeenLastCalledWith(98.8)
  await userEvent.clear(field)
  await userEvent.type(field, '99.46{Enter}')
  await expect(args.onValueChange).toHaveBeenLastCalledWith(99.5)
  await expect(field).toHaveValue('99.5')
} }
/** The parent keeps the old number. */
export const Refused: Story = { play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Weight' })
  await userEvent.click(canvas.getByRole('button', { name: 'Increase Weight' }))
  await expect(args.onValueChange).toHaveBeenLastCalledWith(73)
  await expect(field).toHaveValue('72')
  await userEvent.clear(field)
  await userEvent.type(field, '90{Enter}')
  await expect(field).toHaveValue('72')
} }
export const Invalid: Story = { args: { error: 'This is more than last week by 20 kg.', help: 'In the morning, before breakfast.' }, play: async ({ canvas }) => {
  await expect(canvas.getByRole('textbox')).toBeInvalid()
  await expect(canvas.getByText('This is more than last week by 20 kg.')).toBeVisible()
} }
/** Two in one row of a small window, with a long unit. */
export const Narrow: Story = { render: (args) => (
  <div className="grid grid-cols-2 gap-2">
    <NumberInput {...args} value={120} unit="mmHg" label="Systolic" />
    <NumberInput {...args} value={1234567} unit="millilitres per minute" label="Flow" />
  </div>
) }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas, args }) => {
  await expect(canvas.getByRole('textbox')).toBeDisabled()
  await userEvent.click(canvas.getByRole('button', { name: 'Increase Weight' }), { pointerEventsCheck: 0 })
  await expect(args.onValueChange).not.toHaveBeenCalled()
} }
