/**
 * The setup page (`first_run.wizard.window`): the fourth entry of the shell build, `setup.html`. The setup window loads it
 * from the widget origin of main, which forwards only `/api/widgets/main/` to the host. Thus the page reaches the host
 * only through the queries and the actions of main, over the page channel of `@berberine/widget-kit`. Each `data` frame
 * of the stream of main makes the wizard read its queries again. This unit opens no window: `first_run.window` does.
 * @module @berberine/shell/setup
 */
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { openChannel, type WidgetChannel } from '@berberine/widget-kit'
import { CallProvider } from '../main-widget/call.tsx'
import { SetupWizard } from './wizard.tsx'
import '../styles.css'
import '../main-widget/main.css'
import './setup.css'

/** The slug whose queries and actions the page calls. */
const MAIN_SLUG = 'main'

/** The wizard with the channel of main. `changes` counts the `data` and `hello` frames of the stream. */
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
