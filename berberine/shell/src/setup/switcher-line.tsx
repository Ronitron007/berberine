import { useEffect, useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import { Check } from 'lucide-react'
import { ShortcutsAnswerSchema } from '../main-widget/shortcuts.tsx'

function switcherKeys(settings: unknown): readonly string[] {
  const { shortcuts } = (settings ?? {}) as { shortcuts?: unknown }
  const parsed = ShortcutsAnswerSchema.safeParse(shortcuts)
  if (!parsed.success || !parsed.data.ok || !parsed.data.available) return []
  return parsed.data.rows.find((row) => row.id === 'switcher' && row.status === 'on')?.keys ?? []
}

const caps = (keys: readonly string[]) => keys.map((key) => <kbd key={key} className="brnes-key">{key}</kbd>)

export function SwitcherLine() {
  const call = useCall()
  const [keys, setKeys] = useState<readonly string[]>([])
  useEffect(() => {
    let shown = true
    void call('settings', {}).then((answer) => { if (shown && answer.ok) setKeys(switcherKeys(answer.result)) })
    return () => { shown = false }
  }, [call])
  if (keys.length === 0) return null
  return <li data-brne="setup-switcher"><Check aria-hidden="true" /><span>To switch widgets, hold {caps(keys.slice(0, -1))}, press {caps(keys.slice(-1))}, and let go.</span></li>
}
