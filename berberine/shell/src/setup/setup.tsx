import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CallProvider, changeCounter, ChangeProvider, openChannel, useChangeCount, type WidgetChannel } from '@berberine/widget-kit'
import { SetupWizard } from './wizard.tsx'
import '../scroll-thumb.ts'
import '../styles.css'
import '../main-widget/main.css'
import './setup.css'

const MAIN_SLUG = 'main'

function Wizard({ channel }: { channel: WidgetChannel }) {
  return <SetupWizard changes={useChangeCount()} sendAtHide={channel.sendAtHide} close={() => { window.close() }} />
}

function SetupPage({ channel }: { channel: WidgetChannel }) {
  const [counter] = useState(changeCounter)
  useEffect(() => channel.subscribe({
    hello: counter.bump,
    data: counter.bump,
    program: () => undefined,
    removed: () => undefined,
    state: () => undefined,
  }), [channel, counter])
  return (
    <ChangeProvider value={counter}>
      <CallProvider tools={channel.tools}>
        <Wizard channel={channel} />
      </CallProvider>
    </ChangeProvider>
  )
}

const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<SetupPage channel={openChannel(MAIN_SLUG)} />)
