/**
 * The button Setup guide at the top of the Connect tab (`first_run.wizard.reopen`). The page of the panel can not open a
 * window, so the button asks for the setup page with `window.open`. Electron main denies that window and opens the
 * setup window in its place (`apps/desktop/src/berberine-menu-bar.ts`).
 * @module @berberine/shell/main-widget/setup-guide
 */
import { Sparkles } from 'lucide-react'
import { Button } from '../ui/button.tsx'

/** The setup page on the origin of the panel. Same page as `SETUP_URL` of `apps/desktop/src/berberine-setup-window.ts`. */
export const SETUP_PAGE = '/widget/setup.html'

export function SetupGuideButton() {
  return (
    <div className="flex justify-end pb-2">
      <Button variant="outline" size="sm" onClick={() => { window.open(SETUP_PAGE) }} data-brne="setup-guide"><Sparkles />Setup guide</Button>
    </div>
  )
}
