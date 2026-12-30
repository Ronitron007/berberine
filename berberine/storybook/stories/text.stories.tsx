import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { Text } from '@berberine/shell/ui/text.tsx'

export default { title: 'Content/Text', component: Text, args: { children: 'The council has an answer for you.' } } satisfies Meta<typeof Text>
type Story = StoryObj<typeof Text>

export const Default: Story = {}
export const Sizes: Story = { render: () => (
  <div className="flex flex-col gap-2">
    {(['xs', 'sm', 'base', 'lg', 'xl'] as const).map((size) => <Text key={size} size={size}>The size {size}</Text>)}
    <Text muted>A quiet text</Text>
    <Text heavy>A heavy text</Text>
  </div>
) }
export const Headings: Story = { render: () => (
  <div className="flex flex-col gap-1">
    <Text heading={2}>Today</Text>
    <Text muted>Two things wait for you.</Text>
    <Text heading={3} size="sm" className="mt-2">Reviews</Text>
    <Text>One pull request is open.</Text>
  </div>
), play: async ({ canvas }) => {
  const { fontSize: body } = getComputedStyle(canvas.getByText('One pull request is open.'))
  await expect(canvas.getAllByRole('heading').map((heading) => `${heading.tagName} ${heading.textContent} ${getComputedStyle(heading).fontSize}`)).toEqual(['H2 Today 16px', `H3 Reviews ${body}`])
} }
export const LongText: Story = { args: { children: 'A path such as /Users/ada/Documents/a-very-long-folder-name/and-another-one/notes-of-the-meeting.md stays in the window.' } }
