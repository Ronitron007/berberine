import type { Meta, StoryObj } from '@storybook/react-vite'
import { Separator } from '@berberine/shell/ui/separator.tsx'

export default { title: 'Layout/Separator', component: Separator } satisfies Meta<typeof Separator>
type Story = StoryObj<typeof Separator>

export const Default: Story = { render: () => <div className="flex flex-col gap-2">Above<Separator />Below</div> }
export const Vertical: Story = { render: () => <div className="flex h-5 items-center gap-2">Left<Separator orientation="vertical" />Right</div> }
