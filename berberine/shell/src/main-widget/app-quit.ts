import { useState } from 'react'
import { useCall } from '@berberine/widget-kit'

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
