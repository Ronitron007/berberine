import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ClampedText } from '@berberine/shell/ui/clamped-text.tsx'
import { CopyButton } from '@berberine/shell/ui/copy-button.tsx'
import { Bot } from '@berberine/shell/ui/icons.tsx'
import { List } from '@berberine/shell/ui/list.tsx'
import { Message } from '@berberine/shell/ui/message.tsx'

const reply = fn()
/** An old moment, so the text of the time does not change from day to day. */
const TIME = '2025-11-04T14:02:00Z'

export default { title: 'Records/Message', component: Message, beforeEach: () => { reply.mockClear() }, args: { author: 'Ada Lovelace', time: TIME, children: 'The plan is good. I start with the window.' } } satisfies Meta<typeof Message>
type Story = StoryObj<typeof Message>

export const Default: Story = { play: async ({ canvas }) => {
  const post = canvas.getByRole('article', { name: 'Ada Lovelace' })
  await expect(post.querySelector('time')).toHaveAttribute('datetime', '2025-11-04T14:02:00.000Z')
  // The name stands beside the Avatar, so a screen reader hears it one time.
  await expect(within(post).queryByRole('img')).toBeNull()
  await expect(post.querySelector('[data-brne=message-quote], [data-brne=message-actions]')).toBeNull()
} }
const actions = <><Button size="xs" variant="outline" onClick={reply}>Reply</Button><CopyButton variant="ghost" hideLabel label="Copy the message" text="Yes." /></>
export const Everything: Story = { args: { author: 'Opus', avatar: { mark: <Bot /> }, quote: { author: 'Ada Lovelace', text: 'The plan is good. I start with the window, and then I do the data, the host, and at last the checks of each part.' }, children: 'Yes.\nThen the data can wait.', actions }, play: async ({ canvas }) => {
  const quote = document.querySelector('blockquote')!
  await expect(quote).toHaveTextContent(/^Ada Lovelace: The plan is good/)
  await expect(quote.clientHeight).toBe(32)
  // The line break shows.
  await expect(document.querySelector<HTMLElement>('[data-brne=message-text]')!.offsetHeight).toBe(40)
  await userEvent.click(canvas.getByRole('button', { name: 'Reply' }))
  await expect(reply).toHaveBeenCalledTimes(1)
} }
/** Messages with lines between them, as in a thread. */
export const Thread: Story = { render: () => (
  <List label="Thread">
    <li className="py-2.5"><Message author="Ada Lovelace" time={TIME}>Is the third unit too large?</Message></li>
    <li className="py-2.5"><Message author="Opus" avatar={{ mark: <Bot /> }} time={TIME} quote={{ text: 'Is the third unit too large?' }}><ClampedText lines={2} text="It is. It changes the host and the page in one step, so a fault in one hides the other. Make two units of it, and start with the page, because a person sees it." /></Message></li>
    <li className="py-2.5"><Message author="Rohan" time={TIME}>Good. Do it.</Message></li>
  </List>
), play: async ({ canvas }) => {
  await expect(canvas.getAllByRole('article').map((post) => post.getAttribute('aria-labelledby') !== null && within(post).getByText(/^(Ada Lovelace|Opus|Rohan)$/).textContent)).toEqual(['Ada Lovelace', 'Opus', 'Rohan'])
  await expect(canvas.getByRole('button', { name: 'Show more' })).toBeVisible()
} }
export const LongTexts: Story = { args: { author: 'Augusta Ada King, Countess of Lovelace, born Byron', quote: { text: 'averyveryverylongwordthatdoesnotbreakandgoesonandonandonuntilitistoolongforthewindow' }, children: 'See /Users/ada/Documents/a-very-long-folder-name/and-another-one/notes-of-the-meeting.md' } }
export const OnlyAnAuthor: Story = { render: () => <Message author="Ada Lovelace" actions={false}>{null}</Message>, play: async () => {
  await expect(document.querySelector('[data-brne=message] time, [data-brne=message-text], [data-brne=message-actions]')).toBeNull()
} }
