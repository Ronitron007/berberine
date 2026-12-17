import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { Inbox, Plus } from '@berberine/shell/ui/icons.tsx'

const press = fn()

export default { title: 'State/Empty', component: Empty, beforeEach: () => { press.mockClear() }, args: { title: 'No messages yet' } } satisfies Meta<typeof Empty>
type Story = StoryObj<typeof Empty>

export const Default: Story = { play: async () => { await expect(document.querySelector('[data-brne=empty]')?.children).toHaveLength(1) } }
export const Everything: Story = { args: { icon: <Inbox />, hint: 'An agent or a person can write the first one.', action: <Button size="sm" onClick={press}><Plus />New message</Button> }, play: async ({ canvas }) => {
  await expect(document.querySelector('svg')?.closest('[aria-hidden=true]')).not.toBeNull()
  await expect(canvas.getByText('An agent or a person can write the first one.')).toBeVisible()
  await userEvent.click(canvas.getByRole('button', { name: 'New message' }))
  await expect(press).toHaveBeenCalledTimes(1)
} }
export const LongText: Story = { args: { title: 'There is no message with the word supercalifragilisticexpialidocious-and-more-of-it-in-one-word', hint: 'Take a word out of the search, or show the messages of each person.' } }
