import { useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronRight, RefreshCw, Sparkles } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { useCall } from '@berberine/widget-kit'
import { addStart, AgentSearch, agentRows, connectState, ConnectRow, lastCallText } from '../main-widget/connect.tsx'
import { CUSTOM_AFTER_ADD, CustomAgentRow, customConnected, customRows, OtherAgentRow } from '../main-widget/custom-agents.tsx'
import { DoseMark } from '../main-widget/dose-mark.tsx'
import type { ConnectApp, CustomAgentsPart } from '../main-widget/schema.ts'
import { CopyButton } from '../main-widget/settings.tsx'
import { AdapterCheckView, waitedLong } from '../main-widget/wait-check.tsx'
import { CHECK_REQUEST, EXAMPLES, STARTER } from './examples.ts'
import { ScrollRegion } from './scroll-region.tsx'

export type PickedAgent = { kind: 'named', id: string } | { kind: 'custom', id: string | undefined }

export interface MadeWidget { slug: string, title: string }

export const FEATURED: Readonly<Record<string, string>> = { 'claude-desktop': 'Claude', 'codex': 'ChatGPT' }

export const friendlyName = (app: ConnectApp): string => FEATURED[app.id] ?? app.name

type ChoiceMark = 'connected' | 'needs-repair' | 'needs-setup' | 'installed' | undefined

export function choiceMark(app: ConnectApp): ChoiceMark {
  const state = connectState(app)
  if (state === 'connected') return 'connected'
  if (state === 'needs-repair') return 'needs-repair'
  if (state === 'waiting') return 'needs-setup'
  if (!app.found) return undefined
  return app.missing === undefined ? 'installed' : 'needs-setup'
}

const MARK_TEXT: Record<Exclude<ChoiceMark, undefined>, string> = { 'connected': 'Connected', 'needs-repair': 'Needs repair', 'needs-setup': 'Needs setup', 'installed': 'Installed' }

function StepBody({ title, lead, head, children, actions, dw }: { title: string, lead: ReactNode, head?: ReactNode, children: ReactNode, actions?: ReactNode, dw: string }) {
  return (
    <section className="brnes-step" data-brne={`setup-step-${dw}`}>
      <h1 className="brnes-title">{title}</h1>
      <p className="brnes-lead">{lead}</p>
      {head}
      <ScrollRegion>{children}</ScrollRegion>
      {actions === undefined ? null : <div className="brnes-step-foot" data-brne="setup-step-foot">{actions}</div>}
    </section>
  )
}

export function WelcomeStep({ onNext }: { onNext: () => void }) {
  const lines = ['Ask your chat app for a widget in plain words.', 'The widget stays on your desktop when the chat ends.', 'Find your widgets from the menu bar icon.']
  return (
    <section className="brnes-step brnes-welcome" data-brne="setup-step-welcome">
      <div className="brnes-hero"><DoseMark className="size-14" /></div>
      <h1 className="brnes-title brnes-title--big">Welcome to berberine</h1>
      <ul className="brnes-points">
        {lines.map((line) => <li key={line}><Check aria-hidden="true" />{line}</li>)}
      </ul>
      <Button size="lg" onClick={onNext} data-brne="setup-start">Get started<ArrowRight /></Button>
    </section>
  )
}

function AgentChoice({ name, mark, onPick, id }: { name: string, mark: ChoiceMark, onPick: () => void, id: string }) {
  return (
    <li>
      <button type="button" className="brnes-choice" onClick={onPick} data-brne="setup-agent" data-app={id} data-mark={mark ?? 'none'}>
        <span className="brnes-choice-name">{name}</span>
        <span className="brnes-choice-marks">
          {mark === undefined ? null : <span className="brnes-mark" data-kind={mark} data-brne={`setup-${mark}`}>{MARK_TEXT[mark]}</span>}
          <ChevronRight aria-hidden="true" />
        </span>
      </button>
    </li>
  )
}

export function PickStep({ apps, custom, onPick, refresh, onLater }: {
  apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined, onPick: (agent: PickedAgent) => void, refresh: () => void, onLater: () => void
}) {
  const [query, setQuery] = useState('')
  const featured = agentRows((apps ?? []).filter((app) => app.id in FEATURED), '')
  const others = agentRows((apps ?? []).filter((app) => !(app.id in FEATURED)), query)
  const mine = customRows(custom?.agents ?? [], query)
  const noneFound = apps !== undefined && !apps.some((app) => app.found) && (custom?.agents.length ?? 0) === 0
  return (
    <StepBody title="Which chat app do you use on this Mac?" dw="pick"
      lead="You type your requests in that app. berberine shows the result as a widget on your desktop.">
      {apps === undefined ? <div className="brnes-loading" aria-busy="true"><div className="brne-skeleton" /><div className="brne-skeleton" /></div> : (
        <>
          <ul className="brnes-choices brnes-choices--featured" data-brne="setup-featured">
            {featured.map((app) => <AgentChoice key={app.id} id={app.id} name={friendlyName(app)} mark={choiceMark(app)} onPick={() => { onPick({ kind: 'named', id: app.id }) }} />)}
          </ul>
          {noneFound ? (
            <div className="brnes-note" role="status" data-brne="setup-none-found">
              <p><strong>berberine needs a chat app on this Mac.</strong> Install the Claude or ChatGPT desktop app, open it once, and then check again. Chats in a browser or on a phone can not connect.</p>
              <p>You can also set up later. Right-click the menu bar icon and choose Setup Guide.</p>
              <span className="brnes-actions">
                <Button variant="outline" size="sm" onClick={refresh} data-brne="setup-check-again"><RefreshCw />Check again</Button>
                <Button variant="ghost" size="sm" onClick={onLater} data-brne="setup-later">Set up later</Button>
              </span>
            </div>
          ) : null}
          <details className="brnes-other" data-brne="setup-other" open={query !== '' ? true : undefined}>
            <summary>Other apps</summary>
            <p className="brnes-lead">Codex, Claude Code, Cursor, VS Code, and other apps that support MCP.</p>
            <AgentSearch query={query} onQuery={setQuery} />
            <ul className="brnes-choices" data-brne="setup-agents">
              {others.map((app) => <AgentChoice key={app.id} id={app.id} name={app.name} mark={choiceMark(app)} onPick={() => { onPick({ kind: 'named', id: app.id }) }} />)}
              {mine.map((agent) => <AgentChoice key={agent.id} id={agent.id} name={agent.name} mark={customConnected(agent) ? 'connected' : undefined} onPick={() => { onPick({ kind: 'custom', id: agent.id }) }} />)}
              <AgentChoice id="other" name="Other MCP agent" mark={undefined} onPick={() => { onPick({ kind: 'custom', id: undefined }) }} />
            </ul>
          </details>
        </>
      )}
    </StepBody>
  )
}

export function pickedName(picked: PickedAgent | undefined, apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined): string {
  if (picked?.kind === 'named') {
    const app = apps?.find((item) => item.id === picked.id)
    return app === undefined ? picked.id : friendlyName(app)
  }
  if (picked?.id !== undefined) return custom?.agents.find((agent) => agent.id === picked.id)?.name ?? picked.id
  return 'your agent'
}

export function pickedConnected(picked: PickedAgent | undefined, apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined): boolean {
  if (picked?.kind === 'named') {
    const app = apps?.find((item) => item.id === picked.id)
    return app !== undefined && connectState(app) === 'connected'
  }
  const agent = picked?.id === undefined ? undefined : custom?.agents.find((item) => item.id === picked.id)
  return agent !== undefined && customConnected(agent)
}

export interface ConnectData { apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined, base: { apps: unknown, custom: unknown } }

function RequestToCopy({ text, label, dw }: { text: string, label: string, dw: string }) {
  const [note, setNote] = useState<string | undefined>(undefined)
  return (
    <div className="brnes-request" data-brne={dw}>
      <span className="brnes-request-text" data-brne={`${dw}-text`}>{text}</span>
      <CopyButton text={text} label={label} dw={`${dw}-copy`}
        onCopy={() => { setNote('Copied. Paste it into a new chat.') }}
        onFail={() => { setNote('Copy did not work. Select the request and press ⌘C.') }} />
      <span className="brnes-request-note" role="status">{note}</span>
    </div>
  )
}

function FirstRequest({ name, connected, hint, since, now, help }: { name: string, connected: boolean, hint: string, since: number | undefined, now: number, help: ReactNode }) {
  const long = !connected && waitedLong(since, now)
  let status: ReactNode
  if (connected) status = <p className="brnes-state" data-brne="setup-state" data-state="connected"><Check aria-hidden="true" />Connected to {name}.</p>
  else if (long) status = <p className="brnes-state" data-brne="setup-state" data-state="no-call"><strong>We have not heard from {name} yet.</strong> {hint}</p>
  else status = <p className="brnes-state" data-brne="setup-state" data-state="saved"><strong>One more step.</strong> <span data-brne="connect-after-add">{hint}</span></p>
  return (
    <div className="brnes-first" data-brne="setup-first-request">
      {status}
      <p className="brnes-lead">Paste this into a new chat in {name}:</p>
      <RequestToCopy text={STARTER.request} label="the first request" dw="setup-request" />
      {long ? (
        <div className="brnes-help" data-brne="setup-help">
          <span className="text-[11px] text-muted-foreground">To test the connection, ask {name} this. When the connection works, {name} answers with your list of widgets.</span>
          <RequestToCopy text={CHECK_REQUEST} label="the test request" dw="setup-test-request" />
          {help}
        </div>
      ) : null}
    </div>
  )
}

export function ConnectStep({ picked, data, now, refresh, onKept, onTry, onMade, onRepick }: {
  picked: PickedAgent, data: ConnectData, now: number, refresh: () => void, onKept: (id: string) => void, onTry: () => void, onMade: () => void, onRepick: () => void
}) {
  const connected = pickedConnected(picked, data.apps, data.custom)
  const name = pickedName(picked, data.apps, data.custom)
  const app = picked.kind === 'named' ? data.apps?.find((item) => item.id === picked.id) : undefined
  const agent = picked.kind === 'custom' && picked.id !== undefined ? data.custom?.agents.find((item) => item.id === picked.id) : undefined
  const state = app === undefined ? undefined : connectState(app)
  const saved = state === 'waiting' || state === 'connected' || agent !== undefined
  const blocked = app?.missing !== undefined && !saved
  const namedIds = (data.apps ?? []).map((item) => item.id)
  const lastCall = (at: number): string => lastCallText(at, now)
  let row: ReactNode = <div className="brnes-loading" aria-busy="true"><div className="brne-skeleton" /></div>
  if (app !== undefined) row = <ConnectRow app={app} base={data.base.apps} refresh={refresh} now={now} help={false} blocked={blocked} details />
  else if (agent !== undefined && data.custom !== undefined) {
    row = <CustomAgentRow agent={agent} adapterPath={data.custom.adapterPath} refresh={refresh} lastCall={lastCall} />
  } else if (picked.kind === 'custom' && picked.id === undefined && data.custom !== undefined) {
    row = <OtherAgentRow adapterPath={data.custom.adapterPath} namedIds={namedIds} refresh={refresh} onKept={onKept} />
  }

  let help: ReactNode = null
  if (app !== undefined && state === 'waiting') help = <AdapterCheckView appId={app.id} check={app.check} base={data.base.apps} refresh={refresh} />
  else if (agent !== undefined && !connected) help = <AdapterCheckView appId={agent.id} check={data.custom?.check} base={data.base.custom} refresh={refresh} />
  const hint = app?.afterAdd ?? CUSTOM_AFTER_ADD
  const since = app === undefined ? agent?.addedAt : addStart(app)

  const shared = app?.id === 'codex'
    ? ' ChatGPT and Codex share it, so Disconnect turns it off in both.'
    : ''
  let lead: ReactNode
  if (saved) lead = `berberine is in the settings of ${name}. Now ask ${name} for a widget.`
  else if (picked.kind === 'named') lead = `Connect adds one entry named berberine to the settings of ${name}, and changes nothing else. Disconnect in the menu bar panel removes it.${shared} Widgets run with the permissions of your Mac user.`
  else lead = 'Copy one entry into the MCP config of the agent. Then ask the agent for a widget.'

  const actions = (
    <div className="brnes-actions">
      <Button variant="outline" onClick={onRepick} data-brne="setup-repick">Choose another app</Button>
      {saved ? (
        <span className="brnes-actions">
          {connected ? <span className="brnes-waiting" data-brne="setup-waiting"><span className="brnes-pulse" aria-hidden="true" />Waiting for your new widget</span> : null}
          <Button variant="ghost" onClick={onTry} data-brne="setup-more">More ideas</Button>
          <Button variant="outline" onClick={onMade} data-brne="setup-made">I made a widget</Button>
        </span>
      ) : null}
    </div>
  )
  return (
    <StepBody title={saved ? `Send your first request in ${name}` : `Connect ${name}`} lead={lead} actions={actions} dw="connect">
      {app !== undefined && !app.found && !saved ? (
        <p className="brnes-note" role="status" data-brne="setup-not-found">berberine can not find {name} on this Mac. Install it and open it once, or choose another app.</p>
      ) : null}
      {blocked ? (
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
      ) : null}
      {saved ? (
        <>
          <FirstRequest name={name} connected={connected} hint={hint} since={since} now={now} help={help} />
          <details className="brnes-other" data-brne="setup-row-details">
            <summary>Connection details</summary>
            <ul className="brnes-plate brnem-settings-list" data-brne="setup-row">{row}</ul>
          </details>
        </>
      ) : <ul className="brnes-plate brnem-settings-list" data-brne="setup-row">{row}</ul>}
    </StepBody>
  )
}

export function TryStep({ agentName, onNext }: { agentName: string, onNext: () => void }) {
  return (
    <StepBody title="More ideas" lead={`Give one of these requests to ${agentName}. When the new widget shows, the setup goes on by itself.`} dw="try" actions={(
      <div className="brnes-actions">
        <span className="brnes-waiting" data-brne="setup-waiting"><span className="brnes-pulse" aria-hidden="true" />Waiting for a new widget</span>
        <Button variant="outline" onClick={onNext} data-brne="setup-made">I made a widget</Button>
      </div>
    )}>
      <ul className="brnes-examples">
        {EXAMPLES.map((example) => (
          <li key={example.title} className="brnes-example" data-brne="setup-example">
            <span className="brnes-example-title"><Sparkles aria-hidden="true" />{example.title}</span>
            <span className="brnes-example-text">{example.request}</span>
            <CopyButton text={example.request} label={`the request ${example.title}`} dw="setup-copy-example" />
          </li>
        ))}
      </ul>
    </StepBody>
  )
}

export function DoneStep({ made, onFinish }: { made: MadeWidget | undefined, onFinish: () => void }) {
  const call = useCall()
  const [refused, setRefused] = useState<string | undefined>(undefined)
  async function open(slug: string): Promise<void> {
    setRefused(undefined)
    const answer = await call('open', { slug, front: true })
    if (!answer.ok) setRefused(answer.message)
  }
  return (
    <section className="brnes-step brnes-welcome" data-brne="setup-step-done">
      <div className="brnes-hero brnes-hero--done"><Check aria-hidden="true" /></div>
      <h1 className="brnes-title brnes-title--big">{made === undefined ? 'You are set' : 'Your widget is ready'}</h1>
      {made === undefined ? null : <p className="brnes-lead" data-brne="setup-made-widget"><strong>{made.title}</strong> is your first widget.</p>}
      <ul className="brnes-points">
        <li><Check aria-hidden="true" />To find it again, click the capsule icon in the menu bar, then Widgets.</li>
        <li><Check aria-hidden="true" />The widget stays when you close the chat.</li>
        <li><Check aria-hidden="true" />To change it, ask in the chat.</li>
      </ul>
      {refused === undefined ? null : <p className="brnes-note" role="alert" data-brne="setup-open-error">{refused}</p>}
      <span className="brnes-actions">
        {made === undefined ? null : <Button size="lg" variant="outline" onClick={() => { void open(made.slug) }} data-brne="setup-open-widget">Open widget</Button>}
        <Button size="lg" onClick={onFinish} data-brne="setup-finish">Finish</Button>
      </span>
    </section>
  )
}
