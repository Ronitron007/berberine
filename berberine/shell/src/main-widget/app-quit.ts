/**
 * Quit in the panel of main (`main_widget.panel`).
 * @module @berberine/shell/main-widget/app-quit
 */
import { useState } from 'react'
import { useCall } from '@berberine/widget-kit'

/**
 * main_widget.panel: quit the app through the action `quit` of main. The host asks Electron main, which calls the same
 * function as the menu item Quit of the menu bar icon, so the confirmation is the one of that item. A refusal stays
 * until the next press.
 */
export function useAppQuit(): { busy: boolean, error: string | undefined, quit: () => void } {
  const call = useCall()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  function quit(): void {
    setBusy(true)
    setError(undefined)
    void call('quit', {}).then((answer) => {
      setBusy(false)
      if (!answer.ok) setError(answer.message)
    })
  }
  return { busy, error, quit }
}
