import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor } from 'storybook/test'
import { Program } from './program.tsx'

// The entries of the controls that Rohan kept on 2026-12-20, and the Heatmap, each drawn from an OpenUI program.

export default { title: 'Programs/Controls', component: Program } satisfies Meta<typeof Program>
type Story = StoryObj<typeof Program>

/** A Button with an icon, a Button that asks first, and a Button that copies. They are one entry. */
export const ButtonKinds: Story = {
  args: { text: 'root = Card([Row([Button("Remind me", null, "outline", null, "bell"), Button("Delete", Action([@Set($gone, "yes")]), "ghost", null, "trash-2", true), Button("Copy link", null, null, null, null, null, "https://berberine.app")]), StatusLine("Deleted: " + $gone)])\n$gone = "no"' },
  play: async ({ canvas }) => {
    const remove = await canvas.findByRole('button', { name: 'Delete' })
    await userEvent.click(remove)
    await expect(remove).toHaveTextContent('Delete?')
    await expect(canvas.getByRole('status')).toHaveTextContent('Deleted: no')
  },
}

export const ChipGroup: Story = {
  args: { text: 'root = Card([ChipGroup("Show", ["Bugs", "Ideas", "Docs", "Questions"], $show), Text("On: " + @Count($show))])\n$show = ["Bugs"]' },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Ideas' }))
    await waitFor(() => expect(canvas.getByText('On: 2')).toBeVisible())
  },
}

export const Composer: Story = {
  args: { text: 'root = Card([Text("Last sent: " + $last, "xs", null, true), Composer("Message", $draft, Action([@Set($last, $draft)]), "Write a message", null, "Posting as Ada")])\n$draft = ""\n$last = "nothing"' },
  play: async ({ canvas }) => {
    const box = await canvas.findByRole('textbox', { name: 'Message' })
    await userEvent.type(box, 'Hello')
    await userEvent.click(canvas.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(box).toHaveValue(''))
    await expect(canvas.getByText('Last sent: Hello')).toBeVisible()
  },
}

export const Heatmap: Story = {
  args: { text: 'root = Card([Heatmap("Commits by day and hour", ["Mon", "Tue", "Wed", "Thu", "Fri"], ["9", "10", "11", "12", "13", "14", "15", "16"], [[0, 2, 5, 3, 1, 4, 6, 2], [1, 3, 7, 4, 0, 2, 5, 3], [2, 4, 8, 6, 2, 3, 4, 1], [0, 1, 3, 2, null, 5, 7, 4], [1, 2, 2, 1, 0, 1, 2, 0]], "commits")])' },
}
