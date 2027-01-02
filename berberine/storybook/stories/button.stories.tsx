import type { Meta, StoryObj } from '@storybook/react-vite'
import { Plus } from 'lucide-react'
import { expect, fn, userEvent } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'

export default { title: 'Press/Button', component: Button, args: { children: 'Save' } } satisfies Meta<typeof Button>
type Story = StoryObj<typeof Button>

export const Default: Story = {}
export const Variants: Story = { render: () => (
  <div className="flex flex-wrap gap-2">
    {(['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const).map((variant) => <Button key={variant} variant={variant}>{variant}</Button>)}
  </div>
) }
export const Sizes: Story = { render: () => (
  <div className="flex flex-wrap items-center gap-2">
    <Button size="xs">xs</Button><Button size="sm">sm</Button><Button>default</Button><Button size="lg">lg</Button>
    <Button size="icon" aria-label="Add"><Plus /></Button>
  </div>
) }
export const Disabled: Story = { args: { disabled: true } }

const send = fn((event: { preventDefault: () => void }) => { event.preventDefault() })
const press = fn()
export const Busy: Story = {
  beforeEach: () => { send.mockClear(); press.mockClear() },
  render: () => (
    <form className="flex flex-wrap items-center gap-2" onSubmit={send}>
      <Button data-testid="still">Save the list</Button><Button busy onClick={press} data-testid="busy">Save the list</Button>
      <Button type="button" variant="outline" busy><Plus />Add</Button><Button type="button" variant="destructive" size="sm" busy>Delete</Button>
      <Button type="button" variant="ghost" size="xs" busy>Later</Button><Button type="button" size="icon" busy aria-label="Send"><Plus /></Button>
      <Button asChild busy variant="secondary"><a href="#gone" onClick={press}>Open</a></Button>
    </form>
  ),
  play: async ({ canvas }) => {
    const [still, busy] = [canvas.getByTestId('still'), canvas.getByTestId('busy')]
    await expect(busy.getBoundingClientRect().width).toBe(still.getBoundingClientRect().width)
    await expect(busy).toHaveAccessibleName('Save the list')
    busy.focus()
    await userEvent.click(busy)
    await userEvent.keyboard('{Enter}')
    await userEvent.click(canvas.getByRole('link', { name: 'Open' }))
    await expect(press).not.toHaveBeenCalled()
    await expect(send).not.toHaveBeenCalled()
    await expect(window.location.hash).toBe('')
    await expect(getComputedStyle(busy, '::before').borderTopStyle).toBe('solid')
    await expect(getComputedStyle(busy).opacity).toBe('1')
  },
}
