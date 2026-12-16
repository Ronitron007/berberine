import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { StatusLine } from '@berberine/shell/ui/status-line.tsx'

export default { title: 'State/StatusLine', component: StatusLine, args: { text: 'Saved' } } satisfies Meta<typeof StatusLine>
type Story = StoryObj<typeof StatusLine>

export const Default: Story = {}
/** The line stays in the page with no text, so a screen reader hears the first change too, and nothing moves. */
export const Changes: Story = {
  render: function Render() {
    const [text, setText] = useState('')
    return (
      <div className="flex flex-col items-start gap-2">
        <StatusLine text={text} />
        <Button size="sm" variant="outline" onClick={() => { setText('Saved') }}>Save</Button>
      </div>
    )
  },
  play: async ({ canvas }) => {
    const line = canvas.getByRole('status')
    const button = canvas.getByRole('button', { name: 'Save' })
    const { top } = button.getBoundingClientRect()
    await expect(line).toBeEmptyDOMElement()
    await userEvent.click(button)
    await expect(canvas.getByRole('status')).toBe(line)
    await expect(line).toHaveTextContent('Saved')
    await expect(button.getBoundingClientRect().top).toBe(top)
  },
}
/** A text that is too long for one line wraps, so nothing of it is lost. */
export const LongText: Story = { args: { text: 'GitHub is not there, so this is the data from 14:02 on Tuesday 4 November.' }, play: async ({ canvas }) => {
  const line = canvas.getByRole('status')
  await expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth)
  await expect(line.offsetHeight).toBeGreaterThan(16)
} }
