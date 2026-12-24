import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, RefreshCw } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { ConnectRow, connectState, lastCallText } from '../main-widget/connect.tsx'
import { CustomAgentRow, OtherAgentRow } from '../main-widget/custom-agents.tsx'
import type { ConnectApp } from '../main-widget/schema.ts'
import { AdapterCheckView } from '../main-widget/wait-check.tsx'
import { pickedAgent, pickedApp, pickedConnected, pickedName, type ConnectData, type PickedAgent } from './picked.ts'
import { StepBody } from './step-body.tsx'

interface ConnectStepProps {
  picked: PickedAgent
  data: ConnectData
  now: number
  refresh: () => void
  heard: () => Promise<boolean>
  onKept: (id: string) => void
  onNext: (unheard: boolean) => void
  onRepick: () => void
}

function MissingCli({ app, name, refresh }: { app: ConnectApp, name: string, refresh: () => void }) {
  return (
    <div className="brnes-note" role="status" data-brne="setup-prereq" data-missing={app.missing}>
      <p><strong>{name} needs one more setup step on this Mac.</strong> berberine connects to {name} through the <code>{app.missing}</code> command-line tool, and this Mac does not have it.</p>
      <details>
        <summary>Show the manual steps</summary>
        <p>Install the Codex command-line tool from developers.openai.com/codex/cli. Then click Check again. Connect then runs this command:</p>
        <code className="brnem-preview">{app.preview}</code>
      </details>
      <span className="brnes-actions">
        <Button variant="outline" size="sm" onClick={refresh} data-brne="setup-check-again"><RefreshCw />Check again</Button>
      </span>
    </div>
  )
}

function agentRow({ picked, data, now, refresh, onKept }: ConnectStepProps): ReactNode {
  const app = pickedApp(picked, data)
  if (app !== undefined) return <ConnectRow app={app} base={data.base.apps} refresh={refresh} now={now} help={false} blocked={app.missing !== undefined && !app.entry} details />
  const { custom } = data
  if (custom === undefined) return <div className="brnes-loading" aria-busy="true"><div className="brne-skeleton" /></div>
  const agent = pickedAgent(picked, data)
  if (agent !== undefined) return <CustomAgentRow agent={agent} adapterPath={custom.adapterPath} refresh={refresh} lastCall={(at) => lastCallText(at, now)} />
  return <OtherAgentRow adapterPath={custom.adapterPath} namedIds={(data.apps ?? []).map((item) => item.id)} refresh={refresh} onKept={onKept} />
}

function RestartPart({ name, connected, closed, noRestart, ask, hint, heard, onNext, check }: {
  name: string, connected: boolean, closed: boolean, noRestart: boolean, ask: string, hint: string, heard: () => Promise<boolean>, onNext: (unheard: boolean) => void, check: ReactNode
}) {
  const [silent, setSilent] = useState(false)
  const [checking, setChecking] = useState(false)
  const shown = useRef(false)
  useEffect(() => {
    shown.current = true
    return () => { shown.current = false }
  }, [])
  const ready = connected || closed || noRestart
  async function press(): Promise<void> {
    if (ready) { onNext(false); return }
    setChecking(true)
    const answered = await heard()
    if (!shown.current) return
    setChecking(false)
    if (answered || silent) onNext(!answered)
    else setSilent(true)
  }
  let state = 'ask'
  let words: ReactNode = <p className="brnes-part-text" data-brne="connect-after-add">{ask}</p>
  if (connected) {
    state = 'connected'
    words = <p className="brnes-part-text" data-tone="good"><Check aria-hidden="true" />Connected to {name}.</p>
  } else if (noRestart) {
    state = 'no-restart'
    words = <p className="brnes-part-text">{name} needs no restart. {ask}</p>
  } else if (closed) {
    state = 'closed'
    words = <p className="brnes-part-text">{name} is not open, so it needs no restart.</p>
  } else if (silent) {
    state = 'silent'
    words = <p className="brnes-part-text"><strong>We still can't hear from {name}. Can you make sure it restarted?</strong> {hint}</p>
  }
  const label = checking ? 'Checking…' : ready ? 'Continue' : 'I have restarted'
  return (
    <li className="brnes-part" data-brne="setup-restart" data-state={state}>
      <span className="brnes-part-mark" data-done={connected} aria-hidden="true">{connected ? <Check /> : 2}</span>
      <div className="brnes-part-body">
        <strong className="brnes-part-title">{ready ? 'Ready' : `Restart ${name}`}</strong>
        <div role="status">{words}</div>
        <Button className="self-start" onClick={() => { void press() }} disabled={checking} data-brne="setup-restarted">{label}{ready ? <ArrowRight /> : null}</Button>
        {state === 'silent' ? check : null}
      </div>
    </li>
  )
}

export function ConnectStep(props: ConnectStepProps) {
  const { picked, data, refresh, heard, onNext, onRepick } = props
  const name = pickedName(picked, data)
  const app = pickedApp(picked, data)
  const agent = pickedAgent(picked, data)
  const connected = pickedConnected(picked, data)
  const saved = agent !== undefined || connected || (app !== undefined && connectState(app) === 'waiting')
  const row = <ul className="brnes-plate brnem-settings-list" data-brne="setup-row">{agentRow(props)}</ul>
  const actions = <div className="brnes-actions"><Button variant="outline" onClick={onRepick} data-brne="setup-repick">Choose another app</Button></div>
  if (!saved) {
    const shared = app?.id === 'codex' ? ' ChatGPT and Codex share it, so Disconnect turns it off in both.' : ''
    const lead = picked.kind === 'named'
      ? `Connect adds one entry named berberine to the settings of ${name}, and changes nothing else. Disconnect in the menu bar panel removes it.${shared} Widgets run with the permissions of your Mac user.`
      : 'Copy one entry into the MCP config of the agent.'
    return (
      <StepBody title={`Connect ${name}`} lead={lead} actions={actions} dw="connect">
        {app !== undefined && !app.found ? <p className="brnes-note" role="status" data-brne="setup-not-found">berberine can not find {name} on this Mac. Install it and open it once, or choose another app.</p> : null}
        {app?.missing === undefined ? null : <MissingCli app={app} name={name} refresh={refresh} />}
        {row}
      </StepBody>
    )
  }
  const byHand = app === undefined && !connected
  const check = <AdapterCheckView appId={app?.id ?? agent?.id ?? ''} check={app?.check ?? data.custom?.check} base={app === undefined ? data.base.custom : data.base.apps} refresh={refresh} lead="Still nothing after a restart? berberine can test its own side." />
  return (
    <StepBody title={`Connect ${name}`} lead={byHand ? `Paste the entry that you copied into the MCP config of ${name}.` : `berberine is now in the settings of ${name}.`} actions={actions} dw="connect">
      <ol className="brnes-parts">
        <li className="brnes-part" data-brne="setup-added">
          <span className="brnes-part-mark" data-done="true" aria-hidden="true"><Check /></span>
          <div className="brnes-part-body">
            <span className="brnes-part-head"><strong className="brnes-part-title">Add berberine to {name}</strong><Button variant="outline" size="xs" disabled data-brne="setup-added-button"><Check />{byHand ? 'Copied' : 'Added'}</Button></span>
            <details className="brnes-other" data-brne="setup-row-details"><summary>Connection details</summary>{row}</details>
          </div>
        </li>
        <RestartPart name={name} connected={connected} closed={app?.open === false} noRestart={app?.noRestart === true} ask={app?.afterAdd ?? `Restart ${name}, or start a new chat in it.`} hint={app?.noCall ?? ''} heard={heard} onNext={onNext} check={check} />
      </ol>
    </StepBody>
  )
}
