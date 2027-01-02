import { useEffect, useRef, useState } from 'react'
import { Plug, Search, Unplug, Wrench } from 'lucide-react'
import { useCall, usePageVisible } from '@berberine/widget-kit'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { Input } from '../ui/input.tsx'
import { CustomAgentsView, customConnected, customRows } from './custom-agents.tsx'
import { ConnectAppSchema, ConnectChangeSchema, CustomAgentsPartSchema, type ConnectApp, type ConnectChange } from './schema.ts'
import { CallError, CopyButton, Loading, Section, SectionProblem } from './settings.tsx'
import { WaitingHelp } from './wait-check.tsx'

export type ConnectState = 'needs-repair' | 'connected' | 'waiting' | 'not-found' | 'not-connected'

function calledSinceAdd(app: ConnectApp): boolean {
  if (app.lastRequestAt === undefined) return false
  return app.change?.kind !== 'add' || app.lastRequestAt >= app.change.startedAt
}

export const addStart = (app: ConnectApp): number | undefined => app.change?.kind === 'add' ? app.change.startedAt : undefined

const STATE_RULES: readonly (readonly [ConnectState, (app: ConnectApp) => boolean])[] = [
  ['needs-repair', (app) => app.entry && app.command !== app.adapterPath],
  ['connected', (app) => app.entry && calledSinceAdd(app)],
  ['waiting', (app) => app.entry],
  ['not-found', (app) => !app.found],
]

export function connectState(app: ConnectApp): ConnectState {
  return STATE_RULES.find(([, holds]) => holds(app))?.[0] ?? 'not-connected'
}

export function lastCallText(at: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000)
  if (minutes < 1) return 'Last call just now'
  if (minutes < 60) return `Last call ${String(minutes)} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Last call ${String(hours)} h ago`
  return `Last call ${String(Math.floor(hours / 24))} d ago`
}

export function useClock(everyMs: number): number {
  const visible = usePageVisible()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!visible) return
    setNow(Date.now())
    const timer = setInterval(() => { setNow(Date.now()) }, everyMs)
    return () => { clearInterval(timer) }
  }, [visible, everyMs])
  return now
}

type ConnectAction = 'connectApp' | 'disconnectApp'
type ConnectButton = 'connect' | 'disconnect' | 'repair'

const STATE_VIEW: Record<ConnectState, { text: string, tone: string, button: ConnectButton | undefined }> = {
  'needs-repair': { text: 'Needs repair', tone: 'failed', button: 'repair' },
  'connected': { text: 'Connected', tone: 'live', button: 'disconnect' },
  'waiting': { text: 'Waiting for the first call', tone: 'safe-mode', button: 'disconnect' },
  'not-connected': { text: 'Not connected', tone: 'turned-off', button: 'connect' },
  'not-found': { text: 'Not found', tone: 'turned-off', button: undefined },
}

const BUTTON: Record<ConnectButton, { action: ConnectAction, text: string, dw: string, Icon: typeof Plug }> = {
  connect: { action: 'connectApp', text: 'Connect', dw: 'connect', Icon: Plug },
  disconnect: { action: 'disconnectApp', text: 'Disconnect', dw: 'disconnect', Icon: Unplug },
  repair: { action: 'connectApp', text: 'Repair', dw: 'repair', Icon: Wrench },
}

const ANSWER_SCHEMA = z.object({ change: ConnectChangeSchema })
const ANSWER_WAIT_MS = 60_000

function newestChange(app: ConnectApp, started: ConnectChange | undefined, now: number): ConnectChange | undefined {
  if (started === undefined || now - started.startedAt > ANSWER_WAIT_MS) return app.change
  return app.change !== undefined && app.change.startedAt >= started.startedAt ? app.change : started
}

function EntryText({ app, state }: { app: ConnectApp, state: ConnectState }) {
  return (
    <>
      {state === 'needs-repair' ? (
        <span className="flex min-w-0 flex-col gap-0.5 text-[11px] text-muted-foreground">
          The entry starts another program. Repair writes the entry below.
          <code className="brnem-preview" title={app.command} data-brne="connect-current-command">{app.command ?? 'The entry has no command.'}</code>
        </span>
      ) : null}
      <span className="brnem-path text-[11px]" data-brne="connect-changes">Changes to your <code>{app.configFile}</code></span>
      <code className="brnem-preview" title={app.preview} data-brne="connect-preview">{app.preview}</code>
    </>
  )
}

function ChangeFailure({ app, change }: { app: ConnectApp, change: ConnectChange | undefined }) {
  if (change?.state !== 'done' || change.outcome.ok) return null
  if (change.kind === 'add' ? app.entry && app.command === app.adapterPath : !app.entry) return null
  const { code, message, command } = change.outcome
  return (
    <div className="brnem-callout flex flex-col gap-1.5" data-tone="error" role="alert" data-brne="connect-error" data-code={code}>
      <span><strong>{change.kind === 'add' ? 'Connect' : 'Disconnect'} failed</strong> with <code className="font-mono">{code}</code>. {message}</span>
      {code === 'cli-not-found' && command !== undefined ? (
        <span className="flex min-w-0 items-center gap-2">
          <code className="brnem-preview min-w-0 flex-1" data-brne="connect-command">{command}</code>
          <CopyButton text={command} label="the command" dw="copy-connect-command" />
        </span>
      ) : null}
    </div>
  )
}

export function ConnectRow({ app, base, refresh, now, help = true, blocked = false, details = false }: {
  app: ConnectApp, base: unknown, refresh: () => void, now: number, help?: boolean, blocked?: boolean, details?: boolean
}) {
  const call = useCall()
  const [started, keep] = useState<ConnectChange | undefined>(undefined)
  const [calling, setCalling] = useState(false)
  const [refused, setRefused] = useState<string | undefined>(undefined)
  const state = connectState(app)
  const view = STATE_VIEW[state]
  const change = newestChange(app, started, now)
  const busy = calling || change?.state === 'running'

  async function press(action: ConnectAction): Promise<void> {
    setCalling(true)
    setRefused(undefined)
    const answer = await call(action, { app: app.id })
    setCalling(false)
    if (answer.ok) {
      const parsed = ANSWER_SCHEMA.safeParse(answer.result)
      if (parsed.success) keep(parsed.data.change)
    } else {
      setRefused(answer.code === undefined ? answer.message : `${answer.code}: ${answer.message}`)
    }
    refresh()
  }

  const button = view.button === undefined ? undefined : BUTTON[view.button]
  const busyText = change?.state === 'running' && change.kind === 'remove' ? 'Disconnecting…' : state === 'needs-repair' ? 'Repairing…' : 'Connecting…'
  return (
    <li className="brnem-connect-row" data-brne="connect-app" data-app={app.id} data-state={state} data-busy={busy ? 'true' : 'false'}>
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate font-medium text-foreground">{app.name}</span>
        <span className="flex flex-none items-center gap-2">
          <span className="brnem-status" data-kind={view.tone} data-brne="connect-state">
            <span className="brnem-status-dot" aria-hidden="true" />
            {view.text}
          </span>
          {button === undefined ? null : (
            <Button variant="outline" size="xs" disabled={busy || (blocked && button.action === 'connectApp')} aria-label={`${button.text} ${app.name}`}
              onClick={() => { void press(button.action) }} data-brne={button.dw} data-app={app.id}>
              <button.Icon />{busy ? busyText : button.text}
            </Button>
          )}
        </span>
      </div>
      {details ? (
        <details className="brnem-tech" data-brne="connect-details">
          <summary>Details</summary>
          <EntryText app={app} state={state} />
        </details>
      ) : <EntryText app={app} state={state} />}
      {app.lastRequestAt === undefined ? null : <span className="text-[11px] text-muted-foreground" data-brne="connect-last-call">{lastCallText(app.lastRequestAt, now)}</span>}
      {state === 'waiting' && help ? <WaitingHelp appId={app.id} hint={app.afterAdd} since={addStart(app)} now={now} check={app.check} base={base} refresh={refresh} /> : null}
      <ChangeFailure app={app} change={change} />
      <CallError message={refused} />
    </li>
  )
}

export function usePoll(on: boolean, refresh: () => void): void {
  const latest = useRef(refresh)
  const visible = usePageVisible()
  useEffect(() => { latest.current = refresh })
  useEffect(() => {
    if (!on || !visible) return
    const timer = setInterval(() => { latest.current() }, 1000)
    return () => { clearInterval(timer) }
  }, [on, visible])
}

export function agentRows(rows: readonly ConnectApp[], query: string): ConnectApp[] {
  const needle = query.trim().toLowerCase()
  const shown = needle === '' ? rows : rows.filter((app) => app.name.toLowerCase().includes(needle) || app.id.toLowerCase().includes(needle))
  return [...shown.filter((app) => app.found), ...shown.filter((app) => !app.found)]
}

export function AgentSearch({ query, onQuery }: { query: string, onQuery: (query: string) => void }) {
  return (
    <label className="brnem-filter">
      <Search aria-hidden="true" />
      <Input value={query} onChange={(event) => { onQuery(event.target.value) }} placeholder="Find an agent"
        aria-label="Find an agent" spellCheck={false} autoComplete="off" data-brne="connect-search" />
    </label>
  )
}

export function ConnectAppsView({ apps, custom, refresh }: { apps: unknown, custom?: unknown, refresh: () => void }) {
  const parsed = apps === null || apps === undefined ? undefined : z.array(ConnectAppSchema).safeParse(apps)
  const rows = parsed?.success === true ? parsed.data : []
  const customPart = CustomAgentsPartSchema.safeParse(custom)
  const part = customPart.success ? customPart.data : undefined
  const running = rows.some((app) => app.change?.state === 'running')
  const waiting = rows.some((app) => connectState(app) === 'waiting') || (part?.agents.some((agent) => !customConnected(agent)) ?? false)
  usePoll(running || waiting, refresh)
  const now = useClock(waiting ? 1_000 : 30_000)
  const [query, setQuery] = useState('')
  const shown = agentRows(rows, query)
  const extra = { 'data-busy': running ? 'true' : 'false' }
  if (parsed === undefined) return <Section title="Chat apps" dw="connect-apps" extra={extra}><Loading /></Section>
  if (!parsed.success) return <Section title="Chat apps" dw="connect-apps" extra={extra}><SectionProblem text={`The host gave the chat apps in a shape that the page can not read: ${z.prettifyError(parsed.error)}`} /></Section>
  return (
    <Section title="Chat apps" dw="connect-apps" extra={extra}>
      <p className="brnem-section-note">Connect adds berberine to a chat app. It writes the entry, or runs the command, that its row shows. The row shows Connected after the first call of the chat app.</p>
      <AgentSearch query={query} onQuery={setQuery} />
      {shown.length === 0 && (part === undefined || customRows(part.agents, query).length === 0) ? <p className="brnem-section-note" data-brne="connect-search-empty">No agent matches the search.</p> : null}
      <ul className="brnem-settings-list" tabIndex={0} aria-label="Chat apps">
        {shown.map((app) => <ConnectRow key={app.id} app={app} base={apps} refresh={refresh} now={now} />)}
        {part === undefined ? null : <CustomAgentsView part={part} namedIds={rows.map((app) => app.id)} query={query} refresh={refresh} now={now} base={custom} lastCall={(at) => lastCallText(at, now)} />}
      </ul>
    </Section>
  )
}
