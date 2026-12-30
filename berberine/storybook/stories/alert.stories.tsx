import type { Meta, StoryObj } from '@storybook/react-vite'
import { Info } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@berberine/shell/ui/alert.tsx'

export default { title: 'State/Alert', component: Alert } satisfies Meta<typeof Alert>
type Story = StoryObj<typeof Alert>

export const Variants: Story = { render: () => (
  <div className="flex flex-col gap-2">
    {(['default', 'info', 'success', 'warning', 'destructive'] as const).map((variant) => (
      <Alert key={variant} variant={variant}>{variant === 'warning' ? null : <Info />}<AlertTitle>{variant}</AlertTitle><AlertDescription>One short sentence that helps.</AlertDescription></Alert>
    ))}
  </div>
) }
