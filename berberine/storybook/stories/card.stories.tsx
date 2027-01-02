import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@berberine/shell/ui/card.tsx'

export default { title: 'Layout/Card', component: Card } satisfies Meta<typeof Card>
type Story = StoryObj<typeof Card>

export const Default: Story = { render: () => (
  <Card>
    <CardHeader><CardTitle>Reading list</CardTitle><CardDescription>3 articles wait</CardDescription><CardAction><Button size="xs" variant="outline">Add</Button></CardAction></CardHeader>
    <CardContent>Malleable software, by Ink and Switch.</CardContent>
    <CardFooter className="text-muted-foreground">Updated today</CardFooter>
  </Card>
) }

const [open, add] = [fn(), fn()]
const beforeEach = () => { open.mockClear(); add.mockClear() }
const Pressable = () => (
  <Card onPress={open} label="Open the reading list">
    <CardHeader><CardTitle>Reading list</CardTitle><CardDescription>3 articles wait</CardDescription><CardAction><Button size="xs" variant="outline" onClick={add}>Add</Button></CardAction></CardHeader>
    <CardContent><label className="flex items-center gap-2"><Checkbox />Tell me about new ones</label></CardContent>
    <CardFooter className="text-muted-foreground">Updated today</CardFooter>
  </Card>
)
export const APersonCanPressIt: Story = { render: Pressable, beforeEach, play: async ({ canvas }) => {
  const button = canvas.getByRole('button', { name: 'Open the reading list' })
  await userEvent.click(canvas.getByText('Reading list'))
  await expect(open).toHaveBeenCalledTimes(1)
  await userEvent.click(button)
  await expect(open).toHaveBeenCalledTimes(2)
  button.focus()
  await userEvent.keyboard('{Enter}')
  await userEvent.keyboard(' ')
  await expect(open).toHaveBeenCalledTimes(4)
} }
export const AControlInItKeepsItsPress: Story = { render: Pressable, beforeEach, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Add' }))
  await userEvent.click(canvas.getByText('Tell me about new ones'))
  await expect(canvas.getByRole('checkbox')).toBeChecked()
  await expect(add).toHaveBeenCalledTimes(1)
  await expect(open).not.toHaveBeenCalled()
} }
