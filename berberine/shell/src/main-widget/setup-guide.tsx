import { Sparkles } from 'lucide-react'
import { Button } from '../ui/button.tsx'

export const SETUP_PAGE = '/widget/setup.html'

export function SetupGuideButton() {
  return (
    <div className="flex justify-end pb-2">
      <Button variant="outline" size="sm" onClick={() => { window.open(SETUP_PAGE) }} data-brne="setup-guide"><Sparkles />Setup guide</Button>
    </div>
  )
}
