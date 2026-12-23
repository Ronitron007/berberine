import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CallProvider, openChannel, type WidgetChannel } from '@berberine/widget-kit'
import { SetupWizard } from './wizard.tsx'
import '../scroll-thumb.ts'
import '../styles.css'
import '../main-widget/main.css'
import './setup.css'

const MAIN_SLUG = 'main'

function SetupPage({ channel }: { channel: WidgetChannel }) {
  const [changes, setChanges] = useState(0)
  useEffect(() => channel.subscribe({
    hello: () => { setChanges((count) => count + 1) },
    data: () => { setChanges((count) => count + 1) },
    program: () => undefined,
    removed: () => undefined,
    state: () => undefined,
  }), [channel])
  return (
    <CallProvider tools={channel.tools}>
      <SetupWizard changes={changes} sendAtHide={channel.sendAtHide} close={() => { window.close() }} />
    </CallProvider>
  )
}

const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<SetupPage channel={openChannel(MAIN_SLUG)} />)
