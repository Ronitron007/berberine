/**
 * The five steps of the setup wizard (`first_run.wizard.steps`): Welcome, Pick your agent, Connect, Try it, and Done.
 * The steps reuse the parts of the Connect tab: the search and the order of `connect.tsx`, the row of a named agent,
 * the rows of the custom agents, and the help of a row that waits (`wait-check.tsx`). `wizard.tsx` holds the step
 * that shows and the record writes.
 * @module @berberine/shell/setup/steps
 */
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronRight, Sparkles } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { addStart, AgentSearch, agentRows, connectState, ConnectRow, lastCallText } from '../main-widget/connect.tsx'
import { CUSTOM_AFTER_ADD, CustomAgentRow, customConnected, customRows, OtherAgentRow } from '../main-widget/custom-agents.tsx'
import { DoseMark } from '../main-widget/dose-mark.tsx'
import type { ConnectApp, CustomAgentsPart } from '../main-widget/schema.ts'
import { CopyButton } from '../main-widget/settings.tsx'
import { WaitingHelp } from '../main-widget/wait-check.tsx'
import { EXAMPLES } from './examples.ts'
import { ScrollRegion } from './scroll-region.tsx'

/** The agent that the operator picked: a named agent, or a custom agent, whose ID is unknown until the copy of its entry. */
export type PickedAgent = { kind: 'named', id: string } | { kind: 'custom', id: string | undefined }

/** One new widget of the step Try it. */
export interface MadeWidget { slug: string, title: string }

/**
 * The layout of a step with a list: the title, the text under it, an optional `head` such as the search field, the
 * content in a {@link ScrollRegion}, and the `actions` in a fixed footer. Only the content scrolls, so the actions show
 * at each size of the window.
 */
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

/** Welcome: what berberine is, in three short lines, and the button Get started. */
export function WelcomeStep({ onNext }: { onNext: () => void }) {
  const lines = ['An agent makes live widgets on your desktop.', 'The widgets stay when the chat ends.', 'You control them from the menu bar icon.']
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

/** One agent to pick: its name, the mark Installed, and Connected when it is. */
function AgentChoice({ name, installed, connected, onPick, id }: { name: string, installed: boolean, connected: boolean, onPick: () => void, id: string }) {
  return (
    <li>
      <button type="button" className="brnes-choice" onClick={onPick} data-brne="setup-agent" data-app={id}>
        <span className="brnes-choice-name">{name}</span>
        <span className="brnes-choice-marks">
          {connected ? <span className="brnes-mark" data-kind="connected" data-brne="setup-connected">Connected</span> : null}
          {installed ? <span className="brnes-mark" data-brne="setup-installed">Installed</span> : null}
          <ChevronRight aria-hidden="true" />
        </span>
      </button>
    </li>
  )
}

/**
 * Pick your agent: the search field and the list of `first_run.agents.search`. The agents that this computer has come
 * first with the mark Installed, then the others, then the custom agents. Other MCP agent is always last.
 */
export function PickStep({ apps, custom, onPick }: { apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined, onPick: (agent: PickedAgent) => void }) {
  const [query, setQuery] = useState('')
  const named = agentRows(apps ?? [], query)
  const mine = customRows(custom?.agents ?? [], query)
  return (
    <StepBody title="Pick your agent" lead="berberine adds itself to the agent that you pick." head={<AgentSearch query={query} onQuery={setQuery} />} dw="pick">
      {apps === undefined ? <div className="brnes-loading" aria-busy="true"><div className="brne-skeleton" /><div className="brne-skeleton" /></div> : (
        <ul className="brnes-choices" data-brne="setup-agents">
          {named.map((app) => <AgentChoice key={app.id} id={app.id} name={app.name} installed={app.found} connected={connectState(app) === 'connected'} onPick={() => { onPick({ kind: 'named', id: app.id }) }} />)}
          {mine.map((agent) => <AgentChoice key={agent.id} id={agent.id} name={agent.name} installed={false} connected={customConnected(agent)} onPick={() => { onPick({ kind: 'custom', id: agent.id }) }} />)}
          <AgentChoice id="other" name="Other MCP agent" installed={false} connected={false} onPick={() => { onPick({ kind: 'custom', id: undefined }) }} />
        </ul>
      )}
    </StepBody>
  )
}

/** The name of the picked agent, for the texts of the steps. */
export function pickedName(picked: PickedAgent | undefined, apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined): string {
  if (picked?.kind === 'named') return apps?.find((app) => app.id === picked.id)?.name ?? picked.id
  if (picked?.id !== undefined) return custom?.agents.find((agent) => agent.id === picked.id)?.name ?? picked.id
  return 'your agent'
}

/** True when the picked agent called after its add: its row is Connected. */
export function pickedConnected(picked: PickedAgent | undefined, apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined): boolean {
  if (picked?.kind === 'named') {
    const app = apps?.find((item) => item.id === picked.id)
    return app !== undefined && connectState(app) === 'connected'
  }
  const agent = picked?.id === undefined ? undefined : custom?.agents.find((item) => item.id === picked.id)
  return agent !== undefined && customConnected(agent)
}

/** The data of the step Connect: the answer of `connectApps` and its parsed parts. */
export interface ConnectData { apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined, base: { apps: unknown, custom: unknown } }

/**
 * Connect: the row of the picked agent, with its state and its exact entry or command, or for a custom agent the name
 * field and the two forms to copy. When the row becomes Connected, the step goes on by itself. A row that was already
 * Connected when the step showed gets the button Continue, so Back from Try it does not jump forward again.
 */
export function ConnectStep({ picked, data, now, refresh, onKept, onNext, onRepick }: {
  picked: PickedAgent, data: ConnectData, now: number, refresh: () => void, onKept: (id: string) => void, onNext: () => void, onRepick: () => void
}) {
  const connected = pickedConnected(picked, data.apps, data.custom)
  const [atEntry] = useState(connected)
  useEffect(() => { if (connected && !atEntry) onNext() }, [connected, atEntry, onNext])
  const name = pickedName(picked, data.apps, data.custom)
  const app = picked.kind === 'named' ? data.apps?.find((item) => item.id === picked.id) : undefined
  const agent = picked.kind === 'custom' && picked.id !== undefined ? data.custom?.agents.find((item) => item.id === picked.id) : undefined
  const waiting = (app !== undefined && connectState(app) === 'waiting') || (agent !== undefined && !connected)
  const namedIds = (data.apps ?? []).map((item) => item.id)
  const lastCall = (at: number): string => lastCallText(at, now)
  let row: ReactNode = <div className="brnes-loading" aria-busy="true"><div className="brne-skeleton" /></div>
  if (app !== undefined) row = <ConnectRow app={app} base={data.base.apps} refresh={refresh} now={now} help={false} />
  else if (agent !== undefined && data.custom !== undefined) {
    row = <CustomAgentRow agent={agent} adapterPath={data.custom.adapterPath} refresh={refresh} lastCall={lastCall} />
  } else if (picked.kind === 'custom' && picked.id === undefined && data.custom !== undefined) {
    row = <OtherAgentRow adapterPath={data.custom.adapterPath} namedIds={namedIds} refresh={refresh} onKept={onKept} />
  }
  const lead = picked.kind === 'named'
    ? `Connect adds berberine to ${name}. Then berberine waits for the first call of ${name}, and goes on by itself.`
    : 'Copy one entry into the MCP config of the agent. Then berberine waits for its first call, and goes on by itself.'
  // The help of the wait shows in the footer, so the hint and Check the connection stay in view (first_run.connect.check).
  let help: ReactNode = null
  if (app !== undefined && waiting) help = <WaitingHelp appId={app.id} hint={app.afterAdd} since={addStart(app)} now={now} check={app.check} base={data.base.apps} refresh={refresh} />
  else if (agent !== undefined && waiting) help = <WaitingHelp appId={agent.id} hint={CUSTOM_AFTER_ADD} since={agent.addedAt} now={now} check={data.custom?.check} base={data.base.custom} refresh={refresh} />
  const actions = (
    <>
      {help === null ? null : <div className="brnes-help" data-brne="setup-help">{help}</div>}
      <div className="brnes-actions">
        <Button variant="outline" onClick={onRepick} data-brne="setup-repick">Pick another agent</Button>
        {waiting ? <span className="brnes-waiting" data-brne="setup-waiting"><span className="brnes-pulse" aria-hidden="true" />Waiting for the first call of {name}</span> : null}
        {connected && atEntry ? <Button onClick={onNext} data-brne="setup-continue">Continue<ArrowRight /></Button> : null}
      </div>
    </>
  )
  return (
    <StepBody title={`Connect ${name}`} lead={lead} actions={actions} dw="connect">
      <ul className="brnes-plate brnem-settings-list" data-brne="setup-row">{row}</ul>
    </StepBody>
  )
}

/**
 * Try it: the example requests, each with a Copy button. `made` is called with the first widget that is not in the list
 * of the widgets when the step showed. The button I made a widget goes on too.
 */
export function TryStep({ agentName, widgets, onMade, onNext }: { agentName: string, widgets: readonly MadeWidget[] | undefined, onMade: (widget: MadeWidget) => void, onNext: () => void }) {
  const [start, setStart] = useState<ReadonlySet<string> | undefined>(() => widgets === undefined ? undefined : new Set(widgets.map((item) => item.slug)))
  useEffect(() => {
    if (widgets === undefined) return
    if (start === undefined) { setStart(new Set(widgets.map((item) => item.slug))); return }
    const fresh = widgets.find((item) => !start.has(item.slug))
    if (fresh !== undefined) onMade(fresh)
  }, [widgets, start, onMade])
  return (
    <StepBody title="Try it" lead={`Give one of these requests to ${agentName}. When the new widget shows, the setup goes on by itself.`} dw="try" actions={(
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

/** Done: the new widget, if one came, where the widgets are, and the button Finish, which closes the window. */
export function DoneStep({ made, onFinish }: { made: MadeWidget | undefined, onFinish: () => void }) {
  return (
    <section className="brnes-step brnes-welcome" data-brne="setup-step-done">
      <div className="brnes-hero brnes-hero--done"><Check aria-hidden="true" /></div>
      <h1 className="brnes-title brnes-title--big">You are set</h1>
      {made === undefined ? null : <p className="brnes-lead" data-brne="setup-made-widget"><strong>{made.title}</strong> is your first widget.</p>}
      <ul className="brnes-points">
        <li><Check aria-hidden="true" />Find your widgets on the desktop.</li>
        <li><Check aria-hidden="true" />Open the panel from the menu bar icon to open, minimise, and connect.</li>
      </ul>
      <Button size="lg" onClick={onFinish} data-brne="setup-finish">Finish</Button>
    </section>
  )
}
