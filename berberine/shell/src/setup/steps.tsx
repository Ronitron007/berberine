import { useState } from 'react'
import { ArrowRight, Check, ChevronRight, RefreshCw } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { useCall } from '@berberine/widget-kit'
import { AgentSearch, agentRows, connectState } from '../main-widget/connect.tsx'
import { customConnected, customRows } from '../main-widget/custom-agents.tsx'
import { DoseMark } from '../main-widget/dose-mark.tsx'
import { WelcomeUsage } from '../main-widget/usage.tsx'
import type { ConnectApp, CustomAgentsPart } from '../main-widget/schema.ts'
import { CopyButton } from '../main-widget/settings.tsx'
import type { MessageCopy } from './ask-steps.tsx'
import { FEATURED, friendlyName, type PickedAgent } from './picked.ts'
import { StepBody } from './step-body.tsx'
import { SwitcherLine } from './switcher-line.tsx'

export interface OpenWidget { slug: string, name: string }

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
      <WelcomeUsage />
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

export function DoneStep({ name, connected, text, onCopy, widgets, onFinish }: {
  name: string, connected: boolean, text: string, onCopy: (copy: MessageCopy) => void, widgets: readonly OpenWidget[], onFinish: () => void
}) {
  const call = useCall()
  const [refused, setRefused] = useState<string | undefined>(undefined)
  async function open(slug: string): Promise<void> {
    setRefused(undefined)
    const answer = await call('open', { slug, front: true })
    if (!answer.ok) setRefused(answer.message)
  }
  return (
    <section className="brnes-step brnes-welcome" data-brne="setup-step-done">
      {connected ? <div className="brnes-hero brnes-hero--done"><Check aria-hidden="true" /></div> : null}
      <div className="brnes-end" role="status">
        <h1 className="brnes-title brnes-title--big">{connected ? 'You are set' : 'One step left'}</h1>
        {connected ? null : <p className="brnes-lead" data-brne="setup-left">berberine has not heard from {name} yet. Send the message in a new chat.</p>}
      </div>
      <ul className="brnes-points">
        <li><Check aria-hidden="true" />To find your widgets, click the capsule icon in the menu bar.</li>
        <li><Check aria-hidden="true" />A widget stays when you close the chat.</li>
        <li><Check aria-hidden="true" />To change a widget, ask in the chat.</li>
        <SwitcherLine />
      </ul>
      {refused === undefined ? null : <p className="brnes-problem" role="alert" data-brne="setup-open-error">{refused}</p>}
      {widgets.length === 0 ? null : (
        <span className="brnes-open" data-brne="setup-open-widgets">
          {widgets.map(({ slug, name }) => <Button key={slug} variant="outline" onClick={() => { void open(slug) }} data-brne="setup-open-widget" data-widget={slug}>Open {name}</Button>)}
        </span>
      )}
      <span className="brnes-actions">
        <CopyButton text={text} label="the message again" words="Copy the message again" dw="setup-copy-again" size="lg" onCopy={() => { setRefused(undefined); onCopy({ ok: true, text }) }} onFail={() => { setRefused('Copy did not work. Go back, select the message, and press ⌘C.') }} />
        <Button size="lg" onClick={onFinish} data-brne="setup-finish">Finish</Button>
      </span>
    </section>
  )
}
