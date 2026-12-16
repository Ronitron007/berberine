import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Collapsible } from '@berberine/shell/ui/collapsible.tsx'

export default { title: 'Layout/Collapsible', component: Collapsible, args: { title: 'Sources', note: '3 files', children: 'notes.md, plan.md, and today.md', onOpenChange: fn() } } satisfies Meta<typeof Collapsible>
type Story = StoryObj<typeof Collapsible>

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
export const Open: Story = { args: { defaultOpen: true } }
export const Stacked: Story = { render: () => (
  <div className="flex flex-col gap-2">
    <Collapsible title="Today" note="4" defaultOpen>Four items wait for you.</Collapsible>
    <Collapsible title="This week" note="11">Eleven items.</Collapsible>
    <Collapsible title="A long heading that does not fit in a window of 320 points" note="2">Two items.</Collapsible>
  </div>
) }
export const Disabled: Story = { args: { disabled: true } }
