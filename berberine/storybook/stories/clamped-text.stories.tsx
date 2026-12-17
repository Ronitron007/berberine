import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ClampedText } from '@berberine/shell/ui/clamped-text.tsx'

const LONG = 'The council read the plan two times. Opus finds the order of the units good, and it asks for a check of the old data first. Fable wants the window before the data, because a person sees the window. Both say that the third unit is too large for one change.'

export default { title: 'Content/ClampedText', component: ClampedText, args: { text: LONG } } satisfies Meta<typeof ClampedText>
type Story = StoryObj<typeof ClampedText>

const body = () => document.querySelector<HTMLElement>('[data-brne=clamped-text] p')!
const button = () => document.querySelector<HTMLElement>('[data-brne=clamped-text] button')
/** Time for the measure after a change of the size. */
const settle = () => new Promise((resolve) => { setTimeout(resolve, 100) })

export const Default: Story = { play: async ({ canvas }) => {
  await expect(body().offsetHeight).toBe(60)
  // The whole text is in the page for a screen reader.
  await expect(body()).toHaveTextContent(LONG)
  const more = canvas.getByRole('button', { name: 'Show more' })
  await userEvent.click(more)
  await expect(body().offsetHeight).toBe(body().scrollHeight)
  await expect(body().offsetHeight).toBeGreaterThan(100)
  await expect(canvas.getByRole('button', { name: 'Show less' })).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  await expect(body().offsetHeight).toBe(60)
  await expect(canvas.getByRole('button', { name: 'Show more' })).toHaveFocus()
} }
/** A text that fits has no button, also when it takes each line that it may have. */
export const ShortTexts: Story = { render: () => (
  <div className="flex flex-col gap-3">
    <ClampedText text="One line." />
    <ClampedText text={'One\nTwo\nThree'} />
    <ClampedText text="" />
    <ClampedText lines={1} text="नमस्ते रोहन, यह एक पंक्ति है" />
    <ClampedText lines={1} text="🐝 สวัสดี กี่ ปั๊ม" />
  </div>
), play: async () => {
  await settle()
  await expect(button()).toBeNull()
} }
export const OneLineTooMany: Story = { args: { text: 'One\nTwo\nThree\nFour' }, play: async ({ canvas }) => { await expect(canvas.getByRole('button', { name: 'Show more' })).toBeVisible() } }
/** A page with a width and a text that change. */
function Changes() {
  const [width, setWidth] = useState(280)
  const [text, setText] = useState('This text has two lines in a narrow box.')
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => { setWidth(width === 280 ? 120 : 280) }}>Width</Button>
        <Button size="sm" variant="outline" onClick={() => { setText(text === LONG ? 'Short.' : LONG) }}>Text</Button>
      </div>
      <div style={{ width }}><ClampedText lines={2} text={text} /></div>
    </div>
  )
}
export const MeasuresAgain: Story = { render: () => <Changes />, play: async ({ canvas }) => {
  const press = async (name: string) => { await userEvent.click(canvas.getByRole('button', { name })) }
  await settle()
  await expect(button()).toBeNull()
  await press('Width')
  await waitFor(() => expect(button()).toHaveTextContent('Show more'))
  // An open text that fits in a wider box needs no "Show less".
  await press('Show more')
  await expect(button()).toHaveTextContent('Show less')
  await press('Width')
  await waitFor(() => expect(button()).toBeNull())
  await press('Text')
  await waitFor(() => expect(button()).not.toBeNull())
  await press('Text')
  await waitFor(() => expect(button()).toBeNull())
} }
/** "Show less" at the end of a long text keeps the button in view. */
export const KeepsThePlace: Story = { render: () => (
  <div className="h-48 overflow-auto p-1.5" data-testid="box">
    <p className="m-0 pb-2 text-sm">A post above</p>
    <ClampedText text={Array.from({ length: 5 }, () => LONG).join('\n')} />
    <p className="m-0 h-96 pt-2 text-sm">A long post below</p>
  </div>
), play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Show more' }))
  button()!.scrollIntoView({ block: 'center' })
  await userEvent.click(canvas.getByRole('button', { name: 'Show less' }))
  const [box, less] = [canvas.getByTestId('box').getBoundingClientRect(), button()!.getBoundingClientRect()]
  await expect(less.top).toBeGreaterThanOrEqual(box.top)
  await expect(less.bottom).toBeLessThanOrEqual(box.bottom)
} }
export const LongWord: Story = { args: { lines: 2, moreLabel: 'Read it all', text: 'https://berberine.app/a-very-long-address/that-has-no-space/and-goes-on-and-on-and-on/until-it-has-more-than-two-lines-in-the-window' } }
