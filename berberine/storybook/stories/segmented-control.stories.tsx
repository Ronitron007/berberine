import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { Columns3, List } from '@berberine/shell/ui/icons.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'

const options = [{ value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, { value: 'done', label: 'Done' }]
export default { title: 'Choose/SegmentedControl', component: SegmentedControl, args: { label: 'Show', options, value: 'all', onValueChange: fn() } } satisfies Meta<typeof SegmentedControl>
type Story = StoryObj<typeof SegmentedControl>

const Live: Story['render'] = function Render(args) {
  const [value, setValue] = useState(args.value)
  return <SegmentedControl {...args} value={value} onValueChange={(next) => { args.onValueChange(next); setValue(next) }} />
}

export const Default: Story = { render: Live }
export const Keyboard: Story = { render: Live, play: async ({ canvas, args }) => {
  await userEvent.tab()
  await userEvent.keyboard('{ArrowRight}')
  await expect(args.onValueChange).toHaveBeenLastCalledWith('open')
  await expect(canvas.getByRole('radio', { name: 'Open' })).toBeChecked()
  await userEvent.click(canvas.getByText('Done'))
  await expect(args.onValueChange).toHaveBeenLastCalledWith('done')
  await expect(canvas.getByRole('radiogroup', { name: 'Show' })).toBeVisible()
} }
export const WithIcons: Story = { render: Live, args: { label: 'View', hideLabel: true, value: 'list', options: [{ value: 'list', label: 'List', icon: <List /> }, { value: 'board', label: 'Board', icon: <Columns3 /> }] } }
export const FiveOptions: Story = { render: Live, args: { options: ['Backlog', 'To do', 'In progress', 'In review', 'Done'].map((label) => ({ value: label, label })), value: 'In progress' } }
export const Disabled: Story = { args: { disabled: true } }
