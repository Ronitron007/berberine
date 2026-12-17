import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fireEvent, fn, userEvent, waitFor } from 'storybook/test'
import { Button, buttonVariants } from '@berberine/shell/ui/button.tsx'
import { ConfirmButton } from '@berberine/shell/ui/confirm-button.tsx'
import { Trash2 } from '@berberine/shell/ui/icons.tsx'
import { Popover } from '@berberine/shell/ui/popover.tsx'

export default { title: 'Press/ConfirmButton', component: ConfirmButton, args: { label: 'Delete', onConfirm: fn() } } satisfies Meta<typeof ConfirmButton>
type Story = StoryObj<typeof ConfirmButton>

const wait = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms) })

export const Default: Story = {}
export const AsksThenConfirms: Story = { args: { label: 'Clear', confirmLabel: 'Clear it all' }, play: async ({ canvas, args }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Clear' }))
  const button = canvas.getByRole('button', { name: 'Clear it all' })
  await waitFor(async () => { await expect(document.querySelector('[data-ui-sdk-announcer=""]')).toHaveTextContent('Clear it all Press again to confirm.') })
  await wait(600)
  await expect(args.onConfirm).not.toHaveBeenCalled()
  await userEvent.click(button)
  await expect(args.onConfirm).toHaveBeenCalledTimes(1)
  await expect(button).toHaveAccessibleName('Clear')
} }
export const Asks: Story = { play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Delete' }))
  const button = canvas.getByRole('button', { name: 'Delete?' })
  await expect(button).toBeVisible()
  await expect(button).toHaveAttribute('data-variant', 'destructive')
} }
export const ADoubleClickDoesNotConfirm: Story = { play: async ({ canvas, args }) => {
  const button = canvas.getByRole('button', { name: 'Delete' })
  await userEvent.dblClick(button)
  await expect(args.onConfirm).not.toHaveBeenCalled()
  // A slow double-click of the system setting still gives the count 2.
  await wait(600)
  await fireEvent.click(button, { detail: 2 })
  await expect(args.onConfirm).not.toHaveBeenCalled()
  await expect(button).toHaveAccessibleName('Delete?')
} }
export const Keyboard: Story = { play: async ({ canvas, args }) => {
  const button = canvas.getByRole('button', { name: 'Delete' })
  await userEvent.tab()
  // A held Enter key asks one time.
  await userEvent.keyboard('{Enter>30/}')
  await wait(600)
  await userEvent.keyboard('{Enter>5}')
  await userEvent.keyboard('{/Enter}')
  await expect(args.onConfirm).toHaveBeenCalledTimes(1)
  await userEvent.keyboard(' ')
  await expect(button).toHaveAccessibleName('Delete?')
  await userEvent.keyboard('{Escape}')
  await expect(button).toHaveAccessibleName('Delete')
  await expect(button).toHaveFocus()
  await expect(args.onConfirm).toHaveBeenCalledTimes(1)
} }
export const GoesBackWhenTheFocusLeaves: Story = { decorators: [(Story) => <div className="flex gap-2"><Story /><Button size="sm" variant="outline">Other</Button></div>], play: async ({ canvas }) => {
  const button = canvas.getByRole('button', { name: 'Delete' })
  await userEvent.tab()
  await userEvent.keyboard('{Enter}')
  await expect(button).toHaveAccessibleName('Delete?')
  await userEvent.tab()
  await expect(button).toHaveAccessibleName('Delete')
} }
export const GoesBackByItself: Story = { play: async ({ canvas, args }) => {
  const button = canvas.getByRole('button', { name: 'Delete' })
  await userEvent.click(button)
  await wait(4000)
  await expect(button).toHaveAccessibleName('Delete?')
  await waitFor(async () => { await expect(button).toHaveAccessibleName('Delete') }, { timeout: 3000 })
  await expect(args.onConfirm).not.toHaveBeenCalled()
} }
export const IconOnly: Story = { args: { hideLabel: true, icon: <Trash2 />, variant: 'ghost', label: 'Delete the note', confirmLabel: 'Delete?' }, play: async ({ canvas, args }) => {
  const button = canvas.getByRole('button', { name: 'Delete the note' })
  await userEvent.click(button)
  await expect(canvas.getByText('Delete?', { selector: 'button *' })).toBeVisible()
  await expect(button).toHaveAccessibleName('Delete?')
  await wait(600)
  await userEvent.click(button)
  await expect(args.onConfirm).toHaveBeenCalledTimes(1)
} }
/** Escape stops the question first. The popup around the button stays open. */
export const InAPopover: Story = { parameters: { tall: true }, render: (args) => <Popover label="More" trigger="More" triggerClassName={buttonVariants({ variant: 'outline', size: 'sm' })}><ConfirmButton {...args} /></Popover>, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'More' }))
  const button = await canvas.findByRole('button', { name: 'Delete' })
  await userEvent.click(button)
  await userEvent.keyboard('{Escape}')
  // Time for a popup to fade away.
  await wait(400)
  await expect(button).toBeVisible()
  await expect(button).toHaveAccessibleName('Delete')
} }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas, args }) => {
  const button = canvas.getByRole('button', { name: 'Delete' })
  await userEvent.click(button, { pointerEventsCheck: 0 })
  await expect(button).toHaveAccessibleName('Delete')
  await expect(args.onConfirm).not.toHaveBeenCalled()
} }
