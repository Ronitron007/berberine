import type { Meta, StoryObj } from '@storybook/react-vite'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@berberine/shell/ui/tabs.tsx'

export default { title: 'Move/Tabs', component: Tabs } satisfies Meta<typeof Tabs>
type Story = StoryObj<typeof Tabs>

export const Default: Story = { render: () => (
  <Tabs defaultValue="all">
    <TabsList><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="review">Review</TabsTrigger><TabsTrigger value="done">Done</TabsTrigger></TabsList>
    <TabsContent value="all">Every item.</TabsContent>
    <TabsContent value="review">Items that wait for a review.</TabsContent>
    <TabsContent value="done">Finished items.</TabsContent>
  </Tabs>
) }
