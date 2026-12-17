import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Composer, type ComposerAnswer } from '@berberine/shell/ui/composer.tsx'

export default {
  title: 'Type/Composer',
  component: Composer,
  args: { label: 'Message', value: '', placeholder: 'Write to the council', onValueChange: fn(), onSend: fn((_text: string): ComposerAnswer => ({ ok: true })) },
} satisfies Meta<typeof Composer>
type Story = StoryObj<typeof Composer>

const Live: Story['render'] = function Render(args) {
  const [value, setValue] = useState(args.value)
  return <Composer {...args} value={value} onValueChange={(next) => { args.onValueChange(next); setValue(next) }} />
}
const MOD_ENTER = navigator.platform.startsWith('Mac') ? '{Meta>}{Enter}{/Meta}' : '{Control>}{Enter}{/Control}'

/** A send that waits until the test ends it. Each run of a story starts a new one. */
let sent = Promise.withResolvers<ComposerAnswer>()
const beforeEach = () => { sent = Promise.withResolvers() }
const onSend = fn(() => sent.promise)

export const Default: Story = { render: Live, args: { note: 'Posting as Rohan' } }
export const Sends: Story = { render: Live, play: async ({ canvas, args }) => {
  const box = canvas.getByRole('textbox', { name: 'Message' })
  await userEvent.type(box, 'Hello{Enter}you{Enter}')
  await expect(args.onSend).not.toHaveBeenCalled()
  await expect(box).toHaveValue('Hello\nyou\n')
  await userEvent.keyboard(MOD_ENTER)
  await expect(args.onSend).toHaveBeenCalledExactlyOnceWith('Hello\nyou')
  await waitFor(async () => { await expect(box).toHaveValue('') })
  await userEvent.type(box, 'More')
  await userEvent.click(canvas.getByRole('button', { name: 'Send' }))
  await expect(args.onSend).toHaveBeenLastCalledWith('More')
  await waitFor(async () => { await expect(box).toHaveValue('') })
  await expect(box).toHaveFocus()
} }
export const AnEmptyTextStays: Story = { render: Live, play: async ({ canvas, args }) => {
  const box = canvas.getByRole('textbox', { name: 'Message' })
  const button = canvas.getByRole('button', { name: 'Send' })
  await userEvent.type(box, '  {Enter} ')
  await userEvent.keyboard(MOD_ENTER)
  await expect(button).toHaveAttribute('aria-disabled', 'true')
  await userEvent.click(button, { pointerEventsCheck: 0 })
  await expect(args.onSend).not.toHaveBeenCalled()
} }
export const WhileItSends: Story = { render: Live, beforeEach, args: { value: 'A long answer', onSend }, play: async ({ canvas }) => {
  const box = canvas.getByRole('textbox', { name: 'Message' })
  const button = canvas.getByRole('button', { name: 'Send' })
  await userEvent.click(button)
  await expect(button).toHaveAttribute('aria-busy', 'true')
  await expect(button).toHaveFocus()
  await userEvent.click(button, { pointerEventsCheck: 0 })
  await userEvent.type(box, ' and more')
  await userEvent.keyboard(MOD_ENTER)
  await expect(onSend).toHaveBeenCalledTimes(1)
  await expect(box).toHaveValue('A long answer')
} }
/** The Composer goes away before the answer, such as in a closed Popover. The answer must not empty the next draft. */
export const GoesAwayDuringTheSend: Story = {
  beforeEach,
  args: { value: 'The first', onSend },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    const [thread, setThread] = useState(1)
    return (
      <>
        <Composer {...args} key={thread} value={value} onValueChange={(next) => { args.onValueChange(next); setValue(next) }} />
        <Button size="sm" onClick={() => { setThread(thread + 1) }}>Next thread</Button>
      </>
    )
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Send' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Next thread' }))
    const box = canvas.getByRole('textbox', { name: 'Message' })
    // The same text again: the old Composer can not tell it from the text that it sent.
    await expect(box).toHaveValue('The first')
    sent.resolve({ ok: true })
    await new Promise((done) => { setTimeout(done, 100) })
    await expect(box).toHaveValue('The first')
    await userEvent.type(box, ' and more')
    await expect(box).toHaveValue('The first and more')
  },
}
export const AFailedSendKeepsTheText: Story = { render: Live, beforeEach, args: { value: 'Keep me', onSend }, play: async ({ canvas, args }) => {
  const box = canvas.getByRole('textbox', { name: 'Message' })
  await userEvent.click(box)
  await userEvent.keyboard(MOD_ENTER)
  sent.resolve({ ok: false, message: 'The council is closed.' })
  await expect(await canvas.findByRole('alert')).toHaveTextContent('The council is closed.')
  await expect(box).toHaveValue('Keep me')
  await expect(args.onValueChange).not.toHaveBeenCalled()
  await userEvent.type(box, '!')
  await expect(canvas.queryByRole('alert')).toBeNull()
} }
export const AnErrorKeepsTheText: Story = { render: Live, args: { value: 'Keep me', onSend: fn(() => Promise.reject(new Error('The host did not answer.'))) }, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Send' }))
  await expect(await canvas.findByRole('alert')).toHaveTextContent('The host did not answer.')
  await expect(canvas.getByRole('textbox')).toHaveValue('Keep me')
} }
/** The parent changes the text during the send. Then the send does not empty the new text. */
export const ANewTextDuringTheSend: Story = { beforeEach, args: { onSend }, render: function Render(args) {
  const [value, setValue] = useState('The first thread')
  return <><Composer {...args} value={value} onValueChange={setValue} /><Button size="sm" onClick={() => { setValue('The second thread') }}>Next thread</Button></>
}, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Send' }))
  await userEvent.click(canvas.getByRole('button', { name: 'Next thread' }))
  sent.resolve({ ok: true })
  await waitFor(async () => { await expect(canvas.getByRole('button', { name: 'Send' })).toHaveAttribute('aria-busy', 'false') })
  await expect(canvas.getByRole('textbox')).toHaveValue('The second thread')
} }
export const WithAQuote: Story = { args: { sendLabel: 'Reply', value: 'I agree.' }, render: function Render(args) {
  const [value, setValue] = useState(args.value)
  const [quote, setQuote] = useState(true)
  return (
    <Composer
      {...args}
      value={value}
      onValueChange={setValue}
      quote={quote ? <><strong className="block">Ada · #3</strong>{'We keep the old name, because each link in the docs uses it, and a new name breaks them all. '.repeat(3)}</> : undefined}
      onQuoteRemove={() => { args.onQuoteRemove?.(); setQuote(false) }}
    />
  )
}, play: async ({ canvas, canvasElement }) => {
  await expect(canvasElement.querySelector<HTMLElement>('[data-brne=composer-quote]')?.offsetHeight).toBeLessThan(60)
  const box = canvas.getByRole('textbox', { name: 'Message' })
  await userEvent.click(canvas.getByRole('button', { name: 'Remove the quote' }))
  await expect(canvas.queryByText('Ada · #3')).toBeNull()
  await expect(box).toHaveFocus()
  await expect(box).toHaveValue('I agree.')
} }
export const EscapeRemovesTheQuote: Story = { render: Live, args: { quote: 'A short message', onQuoteRemove: fn() }, play: async ({ canvas, args }) => {
  await userEvent.click(canvas.getByRole('textbox', { name: 'Message' }))
  await userEvent.keyboard('{Escape}')
  await expect(args.onQuoteRemove).toHaveBeenCalledTimes(1)
} }
export const Disabled: Story = { args: { disabled: true, value: 'You can not send this.' }, play: async ({ canvas, args }) => {
  await expect(canvas.getByRole('textbox')).toBeDisabled()
  await expect(canvas.getByRole('button', { name: 'Send' })).toBeDisabled()
  await userEvent.click(canvas.getByRole('button', { name: 'Send' }), { pointerEventsCheck: 0 })
  await expect(args.onSend).not.toHaveBeenCalled()
} }
