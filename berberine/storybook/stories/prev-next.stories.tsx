import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { PrevNext, type PrevNextProps } from '@berberine/shell/ui/prev-next.tsx'
import { Toolbar } from '@berberine/shell/ui/toolbar.tsx'

const press = fn()
const count = 12

/** The moves of a game, as a page keeps them. */
function Moves({ start = 10, ...props }: { start?: number } & Partial<PrevNextProps>) {
  const [move, setMove] = useState(start)
  return (
    <PrevNext
      label="Move"
      position={`${String(move)} / ${String(count)}`}
      onPrevious={move > 1 ? () => { setMove(move - 1) } : undefined}
      onNext={move < count ? () => { setMove(move + 1) } : undefined}
      onNow={() => { setMove(count) }}
      atNow={move === count}
      {...props}
    />
  )
}

export default { title: 'Move/PrevNext', component: PrevNext, beforeEach: () => { press.mockClear() }, render: () => <Moves /> } satisfies Meta<typeof PrevNext>
type Story = StoryObj<typeof PrevNext>

const position = () => document.querySelector('[data-brne=prev-next-position]')

export const Default: Story = {}
export const ToTheLastAndBack: Story = { play: async ({ canvas }) => {
  await expect(canvas.getByRole('group', { name: 'Move' })).toBeVisible()
  const next = canvas.getByRole('button', { name: 'Next' })
  next.focus()
  await userEvent.keyboard('{Enter}')
  await waitFor(() => expect(document.querySelector('[data-ui-sdk-announcer]')).toHaveTextContent('11 / 12'))
  await userEvent.keyboard('{Enter}{Enter}{Enter}')
  await expect(position()).toHaveTextContent('12 / 12')
  // The button is off at the last one, and keeps the focus.
  await expect(next).toHaveAttribute('aria-disabled', 'true')
  await expect(next).toHaveFocus()
  const now = canvas.getByRole('button', { name: 'Now' })
  await expect(now).toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(canvas.getByRole('button', { name: 'Previous' }))
  await userEvent.click(canvas.getByRole('button', { name: 'Previous' }))
  await expect(position()).toHaveTextContent('10 / 12')
  await userEvent.click(now)
  await expect(position()).toHaveTextContent('12 / 12')
  await expect(now).toHaveFocus()
} }
/** The days of a diary. The page gives its own words. */
export const Days: Story = { args: { label: 'Day', position: 'Tuesday 4 November', onPrevious: press, onNext: undefined, previousLabel: 'Previous day', nextLabel: 'Next day', onNow: press, nowLabel: 'Today', className: 'w-full' }, render: (args) => <PrevNext {...args} />, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Next day' }), { pointerEventsCheck: 0 })
  await expect(press).not.toHaveBeenCalled()
  await userEvent.click(canvas.getByRole('button', { name: 'Previous day' }))
  await userEvent.click(canvas.getByRole('button', { name: 'Today' }))
  await expect(press).toHaveBeenCalledTimes(2)
} }
export const LongPosition: Story = { args: { label: 'Chapter', position: 'The long chapter with a name that does not fit in a small window', onPrevious: press, onNext: press, onNow: press }, render: (args) => <PrevNext {...args} /> }
export const WithNoNow: Story = { render: () => <PrevNext label="Mark" position="1 / 7" onPrevious={undefined} onNext={press} /> }
export const Disabled: Story = { render: () => <Moves disabled onPrevious={press} onNext={press} onNow={press} />, play: async ({ canvas }) => {
  for (const button of canvas.getAllByRole('button')) {
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    button.focus()
    await userEvent.keyboard('{Enter}')
  }
  await expect(press).not.toHaveBeenCalled()
} }
/** The arrow keys of a Toolbar reach each button. */
export const InAToolbar: Story = { render: () => <Toolbar label="Game"><Moves /><Button size="sm" variant="outline">Undo</Button></Toolbar>, play: async ({ canvas }) => {
  await userEvent.tab()
  for (const name of ['Previous', 'Next', 'Now', 'Undo']) {
    await expect(canvas.getByRole('button', { name })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
  }
} }
