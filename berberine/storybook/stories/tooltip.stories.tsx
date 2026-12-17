import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, screen, spyOn, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Trash2 } from '@berberine/shell/ui/icons.tsx'
import { Input } from '@berberine/shell/ui/input.tsx'
import { Tooltip } from '@berberine/shell/ui/tooltip.tsx'

const press = fn()
export default {
  title: 'Popups/Tooltip',
  component: Tooltip,
  parameters: { tall: true },
  args: { text: 'Delete the note', children: <Button size="icon" variant="outline" onClick={press}><Trash2 /></Button> },
  decorators: [(Story) => <div className="flex justify-center pt-12"><Story /></div>],
} satisfies Meta<typeof Tooltip>
type Story = StoryObj<typeof Tooltip>

export const NamesAnIconButton: Story = { play: async ({ canvas }) => {
  const button = canvas.getByRole('button', { name: 'Delete the note' })
  await userEvent.tab()
  await expect(button).toHaveFocus()
  await waitFor(async () => { await expect(screen.getByRole('tooltip')).toBeVisible() })
  press.mockClear()
  await userEvent.keyboard('{Enter}')
  await expect(press).toHaveBeenCalledTimes(1)
  await userEvent.tab({ shift: true })
  await userEvent.tab()
} }
export const LongText: Story = { args: { text: 'aVeryLongFileNameWithNoPlaceToBreakThatIsWiderThanTheWindow.markdown' }, play: async () => {
  await userEvent.tab()
  await waitFor(async () => { await expect(screen.getByRole('tooltip')).toBeVisible() })
  const tip = screen.getByRole('tooltip')
  await expect(tip.scrollWidth).toBeLessThanOrEqual(tip.clientWidth)
} }
export const WithShortcut: Story = { args: { text: 'Send', shortcut: 'mod+enter', children: <Button>Send</Button> }, play: async ({ canvas }) => {
  await userEvent.hover(canvas.getByRole('button', { name: 'Send' }))
  await waitFor(async () => { await expect(screen.getByRole('tooltip')).toBeVisible() }, { timeout: 3000 })
} }
/** The wrong use: the tooltip steps aside, and the field keeps its name and its typing. */
export const OnAField: Story = {
  args: { text: 'The name of the note', children: <Input aria-label="Name" /> },
  beforeEach: () => {
    const log = spyOn(console, 'error').mockImplementation(() => {})
    return () => { log.mockRestore() }
  },
  play: async ({ canvas }) => {
    const field = await canvas.findByRole('textbox', { name: 'Name' })
    await userEvent.type(field, 'Plan')
    await expect(field).toHaveValue('Plan')
    await expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull()
    await expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('must be one Button or one link'))
  },
}
