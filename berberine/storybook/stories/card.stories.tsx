import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from '@berberine/shell/ui/button.tsx'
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
