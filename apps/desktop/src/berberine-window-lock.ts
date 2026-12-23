import type { BrowserWindow } from 'electron'
import type { PendingChoice, WidgetWindowData } from './berberine-window-place.ts'

export const LOCK_MARK_TOOLTIP = 'Position locked. Click to unlock.'

export const LOCK_SHAPE = '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'

export function unlockChosen(
  window: Pick<BrowserWindow, 'isDestroyed' | 'setMovable'> | undefined,
  data: WidgetWindowData | undefined,
  choose: (choice: PendingChoice) => void,
): void {
  if (window === undefined || data === undefined || window.isDestroyed() || !data.locked) return
  data.locked = false
  window.setMovable(true)
  choose({ locked: false })
}
