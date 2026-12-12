/**
 * berberine window lock: the lock mark of the header of a widget window, and its unlock (`window_manager.header` in
 * `docs/specs/window-manager.md`). The header shows the lock mark while the window is locked, also at rest. A click on
 * the mark unlocks the window: Electron main sends `locked` false to the Host, the same field that the lock control of
 * the panel sends, as an operator choice. The header has no control that locks a window.
 * @module berberine-window-lock
 */
import type { BrowserWindow } from 'electron'
import type { PendingChoice, WidgetWindowData } from './berberine-window-place.ts'

/** The tooltip of the lock mark (`window_manager.header`). */
export const LOCK_MARK_TOOLTIP = 'Position locked. Click to unlock.'

/** The Lucide shape `lock` of lucide 0.575.0, as the body of an SVG of 24 by 24. */
export const LOCK_SHAPE = '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'

/**
 * A click on the lock mark of a window: the window moves again at once, and the Host gets `locked` false as an operator
 * choice. A window that is gone, or that is not locked now, changes nothing, so a click never locks a window.
 * @param window - the widget window, or undefined when it is gone.
 * @param data - the window data of its slug, which this changes in place.
 * @param choose - keeps the choice and sends it to the Host.
 */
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
