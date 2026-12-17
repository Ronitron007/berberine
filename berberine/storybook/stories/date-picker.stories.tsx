import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { DatePicker, type DatePickerProps } from '@berberine/shell/ui/date-picker.tsx'

type One = Extract<DatePickerProps, { range?: false }>
type Two = Extract<DatePickerProps, { range: true }>

/** The parent of one date. With `refuse`, it keeps the old date. */
function LiveOne({ refuse = false, ...args }: One & { refuse?: boolean }) {
  const [value, setValue] = useState(args.value)
  return <DatePicker {...args} value={value} onValueChange={(next) => { args.onValueChange(next); if (!refuse) setValue(next) }} />
}
/** The parent of a range. With `refuseEmpty`, it keeps the old range when a person empties it. */
function LiveTwo({ refuseEmpty = false, ...args }: Two & { refuseEmpty?: boolean }) {
  const [value, setValue] = useState(args.value)
  return <DatePicker {...args} range value={value} onValueChange={(next) => { args.onValueChange(next); if (!refuseEmpty || next !== null) setValue(next) }} />
}

export default {
  title: 'Type/DatePicker',
  component: DatePicker,
  parameters: { tall: true },
  args: { label: 'Due date', value: '2026-10-16', onValueChange: fn() },
  render: (args) => args.range === true ? <LiveTwo {...args} /> : <LiveOne {...args} />,
} satisfies Meta<typeof DatePicker>
type Story = StoryObj<typeof DatePicker>

const day = (date: string) => screen.getByRole('gridcell', { name: new RegExp(date, 'u') })
const closed = () => waitFor(async () => { await expect(screen.queryByRole('dialog')).toBeNull() })

export const Default: Story = {}
export const Empty: Story = { args: { value: null } }
export const Picks: Story = { play: async ({ canvas, args }) => {
  const button = canvas.getByRole('button', { name: 'Due date, choose a day' })
  await userEvent.click(button)
  await waitFor(async () => { await expect(screen.getByRole('dialog', { name: 'Due date' })).toBeVisible() })
  await expect(day('October 16, 2026')).toHaveAttribute('aria-selected', 'true')
  await userEvent.click(day('October 1, 2026'))
  await expect(args.onValueChange).toHaveBeenCalledExactlyOnceWith('2026-10-01')
  await expect(canvas.getByRole('textbox', { name: 'Due date' })).toHaveValue('10/01/2026')
  await closed()
  await expect(button).toHaveFocus()
} }
export const Types: Story = { play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Due date' })
  for (const [text, date, shown] of [['12/31/2026', '2026-12-31', '12/31/2026'], ['1 jan 2027', '2027-01-01', '01/01/2027'], ['2028-02-29', '2028-02-29', '02/29/2028']]) {
    await userEvent.clear(field)
    await userEvent.type(field, `${text}{Enter}`)
    await expect(args.onValueChange).toHaveBeenLastCalledWith(date)
    await expect(field).toHaveValue(shown)
  }
  await userEvent.clear(field)
  await userEvent.tab()
  await expect(args.onValueChange).toHaveBeenLastCalledWith(null)
} }
export const Keyboard: Story = { play: async ({ canvas, args }) => {
  await userEvent.tab()
  await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}')
  await waitFor(async () => { await expect(day('October 16, 2026')).toHaveFocus() })
  await userEvent.keyboard('{Escape}')
  await closed()
  await expect(args.onValueChange).not.toHaveBeenCalled()
  canvas.getByRole('button').focus()
  await userEvent.keyboard('{Enter}')
  await waitFor(async () => { await expect(day('October 16, 2026')).toHaveFocus() })
  await userEvent.keyboard('{ArrowRight}')
  await expect(getComputedStyle(day('October 17, 2026')).outlineStyle).toBe('solid')
  await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}')
  await expect(args.onValueChange).toHaveBeenCalledExactlyOnceWith('2026-11-07')
} }
export const NotADate: Story = { args: { help: 'The day the note is due.' }, play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Due date' })
  await userEvent.clear(field)
  await userEvent.type(field, 'soon{Enter}')
  await expect(field).toBeInvalid()
  await expect(field).toHaveValue('soon')
  await expect(canvas.getByText('Type a day as MM/DD/YYYY.')).toBeVisible()
  await expect(field).toHaveAccessibleDescription(expect.stringContaining('Type a day as MM/DD/YYYY.'))
  await expect(args.onValueChange).not.toHaveBeenCalled()
} }
export const Limits: Story = { args: { min: '2026-10-05', max: '2026-10-25' }, play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Due date' })
  await userEvent.clear(field)
  await userEvent.type(field, '10/26/2026{Enter}')
  await expect(canvas.getByText('Type a day as MM/DD/YYYY, from 10/05/2026 to 10/25/2026.')).toBeVisible()
  await userEvent.click(canvas.getByRole('button', { name: 'Due date, choose a day' }))
  await expect(day('October 4, 2026')).toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(day('October 4, 2026'), { pointerEventsCheck: 0 })
  await expect(args.onValueChange).not.toHaveBeenCalled()
} }
export const Range: Story = { args: { label: 'Days', range: true, value: ['2026-10-12', '2026-10-20'] }, play: async ({ canvas, args }) => {
  const first = canvas.getByRole('textbox', { name: 'Days first day' })
  const last = canvas.getByRole('textbox', { name: 'Days last day' })
  await userEvent.click(canvas.getByRole('button', { name: 'Days, choose two days' }))
  await userEvent.click(day('October 21, 2026'))
  await expect(args.onValueChange).not.toHaveBeenCalled()
  await userEvent.click(day('October 28, 2026'))
  await expect(args.onValueChange).toHaveBeenCalledExactlyOnceWith(['2026-10-21', '2026-10-28'])
  await expect([first, last].map((field) => (field as HTMLInputElement).value)).toEqual(['10/21/2026', '10/28/2026'])
  await closed()
  await userEvent.clear(last)
  await userEvent.type(last, '10/01/2026{Enter}')
  await expect(last).toBeInvalid()
  await expect(last).toHaveAccessibleDescription('Type two days as MM/DD/YYYY, the first day first.')
  await userEvent.clear(last)
  await userEvent.type(last, '11/02/2026{Enter}')
  await expect(args.onValueChange).toHaveBeenLastCalledWith(['2026-10-21', '2026-11-02'])
} }
/** A pick of only the first day is no range. After the calendar closes, both fields show the value again. */
/** The value has no day then, so the other field goes empty too. The same range can come back. */
export const EmptiesOneDay: Story = { args: { label: 'Days', range: true, value: ['2026-10-12', '2026-10-20'] }, play: async ({ canvas, args }) => {
  const first = canvas.getByRole('textbox', { name: 'Days first day' })
  const last = canvas.getByRole('textbox', { name: 'Days last day' })
  await userEvent.clear(first)
  await userEvent.tab()
  await expect(args.onValueChange).toHaveBeenCalledExactlyOnceWith(null)
  await expect(first).toHaveValue('')
  await expect(last).toHaveValue('')
  await userEvent.type(first, '10/12/2026{Enter}')
  await userEvent.type(last, '10/20/2026{Enter}')
  await expect(args.onValueChange).toHaveBeenLastCalledWith(['2026-10-12', '2026-10-20'])
  await expect(first).toHaveValue('10/12/2026')
  // The first day is a typed text now, so it stays, and the last day alone makes the range again.
  await userEvent.clear(last)
  await userEvent.keyboard('{Enter}')
  await expect(args.onValueChange).toHaveBeenLastCalledWith(null)
  await expect(first).toHaveValue('10/12/2026')
  await userEvent.type(last, '10/20/2026{Enter}')
  await expect(args.onValueChange).toHaveBeenLastCalledWith(['2026-10-12', '2026-10-20'])
} }
/** Between one date and a range, each with a value. */
export const ChangesItsMode: Story = { render: function Render() {
  const [range, setRange] = useState(false)
  return (
    <>
      {range ? <DatePicker label="Days" range value={['2026-10-12', '2026-10-20']} onValueChange={fn()} /> : <DatePicker label="Days" value="2026-10-16" onValueChange={fn()} />}
      <Button size="sm" onClick={() => { setRange(!range) }}>Change</Button>
    </>
  )
}, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Change' }))
  await expect(canvas.getAllByRole('textbox').map((field) => (field as HTMLInputElement).value)).toEqual(['10/12/2026', '10/20/2026'])
  await userEvent.click(canvas.getByRole('button', { name: 'Change' }))
  await expect(canvas.getByRole('textbox')).toHaveValue('10/16/2026')
} }
/** The parent changes the value by itself, also while one field is empty, the DatePicker is off, or a day is past the limit. */
export const FollowsTheParent: Story = { render: function Render(args) {
  const [value, setValue] = useState<[string, string] | null>(['2026-10-12', '2026-10-20'])
  const [off, setOff] = useState(false)
  return (
    <>
      <DatePicker label="Days" range value={value} max="2026-12-31" disabled={off} onValueChange={(next) => { args.onValueChange(next as never); setValue(next) }} />
      <Button size="sm" onClick={() => { setValue(['2026-11-01', '2026-11-02']) }}>November</Button>
      <Button size="sm" onClick={() => { setValue(null) }}>None</Button>
      <Button size="sm" onClick={() => { setOff(true); setValue(['2027-02-01', '2027-02-03']) }}>Off</Button>
    </>
  )
}, play: async ({ canvas, args }) => {
  const shown = () => canvas.getAllByRole('textbox').map((field) => (field as HTMLInputElement).value)
  await userEvent.clear(canvas.getByRole('textbox', { name: 'Days first day' }))
  await userEvent.click(canvas.getByRole('button', { name: 'November' }))
  await waitFor(async () => { await expect(shown()).toEqual(['11/01/2026', '11/02/2026']) })
  await userEvent.click(canvas.getByRole('button', { name: 'None' }))
  await waitFor(async () => { await expect(shown()).toEqual(['', '']) })
  await userEvent.click(canvas.getByRole('button', { name: 'Off' }))
  await waitFor(async () => { await expect(shown()).toEqual(['02/01/2027', '02/03/2027']) })
  await expect(args.onValueChange).toHaveBeenCalledExactlyOnceWith(null)
} }
export const HalfARange: Story = { args: { label: 'Days', range: true, value: ['2026-10-12', '2026-10-20'] }, play: async ({ canvas, canvasElement, args }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Days, choose two days' }))
  await userEvent.click(day('October 21, 2026'))
  await userEvent.click(canvasElement)
  await closed()
  await expect(canvas.getByRole('textbox', { name: 'Days first day' })).toHaveValue('10/12/2026')
  await expect(canvas.getByRole('textbox', { name: 'Days last day' })).toHaveValue('10/20/2026')
  await expect(args.onValueChange).not.toHaveBeenCalled()
} }
export const Refused: Story = { render: (args) => args.range === true ? <></> : <LiveOne {...args} refuse />, play: async ({ canvas, args }) => {
  const field = canvas.getByRole('textbox', { name: 'Due date' })
  await userEvent.clear(field)
  await userEvent.type(field, '10/20/2026{Enter}')
  await expect(args.onValueChange).toHaveBeenCalledExactlyOnceWith('2026-10-20')
  await expect(field).toHaveValue('10/16/2026')
} }
export const RefusedRange: Story = { args: { label: 'Days', range: true, value: ['2026-10-12', '2026-10-20'] }, render: (args) => args.range === true ? <LiveTwo {...args} refuseEmpty /> : <></>, play: async ({ canvas, args }) => {
  const last = canvas.getByRole('textbox', { name: 'Days last day' })
  await userEvent.clear(last)
  await userEvent.keyboard('{Enter}')
  await expect(args.onValueChange).toHaveBeenCalledExactlyOnceWith(null)
  await waitFor(async () => { await expect(last).toHaveValue('10/20/2026') })
  await expect(canvas.getByRole('textbox', { name: 'Days first day' })).toHaveValue('10/12/2026')
} }
export const Invalid: Story = { args: { error: 'The office is closed on this day.' }, play: async ({ canvas }) => {
  await expect(canvas.getByRole('textbox')).toBeInvalid()
  await expect(canvas.getByText('The office is closed on this day.')).toBeVisible()
} }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas, args }) => {
  await expect(canvas.getByRole('textbox')).toBeDisabled()
  await userEvent.click(canvas.getByRole('button'), { pointerEventsCheck: 0 })
  await expect(screen.queryByRole('dialog')).toBeNull()
  await expect(args.onValueChange).not.toHaveBeenCalled()
} }
