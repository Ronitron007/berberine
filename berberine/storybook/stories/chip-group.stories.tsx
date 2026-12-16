import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { ChipGroup } from '@berberine/shell/ui/chip-group.tsx'

const options = [{ value: 'kit', label: 'Kit', count: 12 }, { value: 'voice', label: 'Voice', count: 3 }, { value: 'windows', label: 'Windows', count: 8 }, { value: 'release', label: 'Release', count: 1 }]
export default { title: 'Choose/ChipGroup', component: ChipGroup, args: { label: 'Topics', options, value: ['kit'], onValueChange: fn() } } satisfies Meta<typeof ChipGroup>
type Story = StoryObj<typeof ChipGroup>

const Live: Story['render'] = function Render(args) {
  const [value, setValue] = useState(args.value)
  return <ChipGroup {...args} value={value} onValueChange={(next) => { args.onValueChange(next); setValue(next) }} />
}

export const Default: Story = { render: Live }
export const Many: Story = { render: Live, play: async ({ canvas, args }) => {
  await userEvent.click(canvas.getByRole('button', { name: /Voice/ }))
  await expect(args.onValueChange).toHaveBeenLastCalledWith(['kit', 'voice'])
  await userEvent.click(canvas.getByRole('button', { name: /Kit/ }))
  await expect(args.onValueChange).toHaveBeenLastCalledWith(['voice'])
  await expect(canvas.getByRole('button', { name: /Voice/ })).toHaveAttribute('aria-pressed', 'true')
} }
export const OneOrNone: Story = { render: Live, args: { multiple: false }, play: async ({ canvas, args }) => {
  await userEvent.click(canvas.getByRole('button', { name: /Voice/ }))
  await expect(args.onValueChange).toHaveBeenLastCalledWith(['voice'])
  await userEvent.click(canvas.getByRole('button', { name: /Voice/ }))
  await expect(args.onValueChange).toHaveBeenLastCalledWith([])
} }
export const WithColors: Story = { render: Live, args: { label: 'Sleep', value: ['deep'], options: [{ value: 'deep', label: 'Deep', color: 'var(--chart-1)' }, { value: 'rem', label: 'REM', color: 'var(--chart-2)' }, { value: 'light', label: 'Light', color: 'var(--chart-3)' }] } }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas, args }) => {
  await userEvent.click(canvas.getByRole('button', { name: /Voice/ }), { pointerEventsCheck: 0 })
  await expect(args.onValueChange).not.toHaveBeenCalled()
} }
