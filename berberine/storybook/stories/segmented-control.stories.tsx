import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Columns3, List } from '@berberine/shell/ui/icons.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { ringOutside } from './focus-ring.ts'

const options = [{ value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, { value: 'done', label: 'Done' }]
export default { title: 'Choose/SegmentedControl', component: SegmentedControl, args: { label: 'Show', options, value: 'all', onValueChange: fn() } } satisfies Meta<typeof SegmentedControl>
type Story = StoryObj<typeof SegmentedControl>

const Live: Story['render'] = function Render(args) {
  const [value, setValue] = useState(args.value)
  return <SegmentedControl {...args} value={value} onValueChange={(next) => { args.onValueChange(next); setValue(next) }} />
}

export const Default: Story = { render: Live, play: async ({ canvas, canvasElement }) => {
  const mark = canvasElement.querySelector<HTMLElement>('[data-slot=segmented-control-indicator]')
  const inside = (name: string) => {
    const [a, b] = [mark?.getBoundingClientRect(), canvas.getByText(name).getBoundingClientRect()]
    return a !== undefined && a.left <= b.left && a.right >= b.right
  }
  await waitFor(async () => { await expect(mark).toBeVisible(); await expect(inside('All')).toBe(true) })
  await userEvent.click(canvas.getByText('Done'))
  await waitFor(async () => { await expect(inside('Done')).toBe(true) })
} }
export const Keyboard: Story = { render: Live, play: async ({ canvas, args }) => {
  await userEvent.tab()
  await userEvent.keyboard('{ArrowRight}')
  await expect(args.onValueChange).toHaveBeenLastCalledWith('open')
  await expect(canvas.getByRole('radio', { name: 'Open' })).toBeChecked()
  await expect(ringOutside(canvas.getByText('Open').closest('[data-brne=segmented-control-item]')!)).toBeLessThanOrEqual(0)
  await userEvent.click(canvas.getByText('Done'))
  await expect(args.onValueChange).toHaveBeenLastCalledWith('done')
  await expect(canvas.getByRole('radiogroup', { name: 'Show' })).toBeVisible()
} }
export const WithIcons: Story = { render: Live, args: { label: 'View', hideLabel: true, value: 'list', options: [{ value: 'list', label: 'List', icon: <List /> }, { value: 'board', label: 'Board', icon: <Columns3 /> }] } }
export const FiveOptions: Story = { render: Live, args: { options: ['Backlog', 'To do', 'In progress', 'In review', 'Done'].map((label) => ({ value: label, label })), value: 'In progress' } }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas, args }) => {
  await expect(canvas.getByRole('radio', { name: 'Open' })).toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(canvas.getByText('Open'), { pointerEventsCheck: 0 })
  await expect(args.onValueChange).not.toHaveBeenCalled()
} }
export const OneLetterInATightBox: Story = { render: (args, context) => <div className="flex w-fit">{Live(args, context)}</div>, args: { label: 'Range', hideLabel: true, value: 'W', options: ['D', 'W', 'M', 'Y'].map((label) => ({ value: label, label })) }, play: async ({ canvasElement }) => {
  const widths = [...canvasElement.querySelectorAll<HTMLElement>('[data-brne=segmented-control-item]')].map((item) => item.offsetWidth)
  await expect(widths).toHaveLength(4)
  await expect(Math.min(...widths)).toBeGreaterThanOrEqual(24)
} }
