import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Collapsible } from '@berberine/shell/ui/collapsible.tsx'
import { Textarea } from '@berberine/shell/ui/textarea.tsx'

export default { title: 'Layout/Collapsible', component: Collapsible, args: { title: 'Sources', note: '3 files', children: 'notes.md, plan.md, and today.md', onOpenChange: fn() } } satisfies Meta<typeof Collapsible>
type Story = StoryObj<typeof Collapsible>

/** A field that keeps its text in its own state, so an unmount of the panel would lose it. */
function Draft() {
  const [text, setText] = useState('')
  return <Textarea label="Draft" value={text} onValueChange={setText} />
}

export const Closed: Story = { play: async ({ canvas, args }) => {
  const heading = canvas.getByRole('button', { name: /Sources/ })
  await expect(heading).toHaveAttribute('aria-expanded', 'false')
  await userEvent.tab()
  await userEvent.keyboard('{Enter}')
  await expect(args.onOpenChange).toHaveBeenLastCalledWith(true)
  await waitFor(async () => { await expect(canvas.getByText(/notes.md/)).toBeVisible() })
  await userEvent.keyboard('{Enter}')
  await waitFor(async () => { await expect(heading).toHaveAttribute('aria-expanded', 'false') })
} }
export const KeepsADraft: Story = { args: { title: 'Reply', note: undefined, children: <Draft /> }, play: async ({ canvas }) => {
  const heading = canvas.getByRole('button', { name: 'Reply' })
  await userEvent.click(heading)
  await userEvent.type(await canvas.findByRole('textbox', { name: 'Draft' }), 'half a thought')
  await userEvent.click(heading)
  await waitFor(async () => { await expect(canvas.queryByRole('textbox', { name: 'Draft' })).toBeNull() })
  await userEvent.click(heading)
  await expect(await canvas.findByRole('textbox', { name: 'Draft' })).toHaveValue('half a thought')
} }
export const Open: Story = { args: { defaultOpen: true } }
export const Stacked: Story = { render: () => (
  <div className="flex flex-col gap-2">
    <Collapsible title="Today" note="4" defaultOpen>Four items wait for you.</Collapsible>
    <Collapsible title="This week" note="11">Eleven items.</Collapsible>
    <Collapsible title="A long heading that does not fit in a window of 320 points" note="2">Two items.</Collapsible>
  </div>
) }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas, args }) => {
  await userEvent.click(canvas.getByRole('button', { name: /Sources/ }), { pointerEventsCheck: 0 })
  await expect(args.onOpenChange).not.toHaveBeenCalled()
} }
