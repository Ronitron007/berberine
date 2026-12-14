/**
 * The Connect tab of the main widget (`connect.wizard`): one row for each named agent, with its name, its
 * state, the exact entry or command that Connect writes, and one button. The data comes from the query `connectApps` of
 * main. A click on Connect is the approval of the operator for the exact entry or command that its row shows. Connect
 * and Disconnect call `connectApp` and `disconnectApp`, which start the change and answer at once
 * (`connect.wizard.async`). The row reads the end of the change in the next answer of the query. A search field above
 * the rows filters them, and the agents that this computer has come first (`first_run.agents.search`). The custom
 * agents and the row Other MCP agent come last (`first_run.agents.custom`, `custom-agents.tsx`).
 * @module @berberine/shell/main-widget/connect
 */
import { useEffect, useRef, useState } from 'react'
import { Activity, Plug, Search, Unplug, Wrench } from 'lucide-react'
import { usePageVisible } from '@berberine/widget-kit'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { Input } from '../ui/input.tsx'
import { useCall } from './call.tsx'
import { CustomAgentsView, customConnected, customRows } from './custom-agents.tsx'
import { AdapterCheckSchema, ConnectAppSchema, ConnectChangeSchema, CustomAgentsPartSchema, type AdapterCheck, type ConnectApp, type ConnectChange } from './schema.ts'
import { CallError, CopyButton, Loading, Section, SectionProblem, useAnswerUntilRefresh } from './settings.tsx'

/** The state of a row (`connect.wizard.states`, `first_run.connect.drift`). */
export type ConnectState = 'needs-repair' | 'connected' | 'waiting' | 'not-found' | 'not-connected'

/**
 * True when the chat app called after the start of its last add. After an add, a request from before it is old: the
 * operator can Connect, Disconnect, and Connect again in one host run (stale_request_shows_connected).
 */
function calledSinceAdd(app: ConnectApp): boolean {
  if (app.lastRequestAt === undefined) return false
  return app.change?.kind !== 'add' || app.lastRequestAt >= app.change.startedAt
}

/**
 * connect.wizard.states and first_run.connect.drift: the rules in the order of the spec. The first rule that holds gives
 * the state, and a row that no rule takes is Not connected. A row with an entry and no app bundle thus shows its entry,
 * so that the operator can remove it. An entry whose command is not the fixed path needs repair, also after a call:
 * an entry of another home or an old path can start an adapter that still answers.
 */
const STATE_RULES: readonly (readonly [ConnectState, (app: ConnectApp) => boolean])[] = [
  ['needs-repair', (app) => app.entry && app.command !== app.adapterPath],
  ['connected', (app) => app.entry && calledSinceAdd(app)],
  ['waiting', (app) => app.entry],
  ['not-found', (app) => !app.found],
]

export function connectState(app: ConnectApp): ConnectState {
  return STATE_RULES.find(([, holds]) => holds(app))?.[0] ?? 'not-connected'
}

/**
 * first_run.connect.seen: the text of the last call of a chat app at `at`, as seen at `now`, such as "Last call 2 h ago".
 * A time after `now` counts as now, because the clock of the page and the clock of the host can differ a little.
 */
export function lastCallText(at: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000)
  if (minutes < 1) return 'Last call just now'
  if (minutes < 60) return `Last call ${String(minutes)} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Last call ${String(hours)} h ago`
  return `Last call ${String(Math.floor(hours / 24))} d ago`
}

/**
 * The time for the texts of the last calls and for the wait of a row. It moves each `everyMs`, and only while the panel
 * shows (`main_widget.refresh.open`).
 */
function useClock(everyMs: number): number {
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

/** first_run.connect.check: a row that waits this long shows the hint, the button Check the connection, and the last check. */
export const CHECK_HINT_MS = 60_000

/**
 * True when the row waited for the first call for {@link CHECK_HINT_MS} or more. A row with no add in this host run has
 * waited since before the host started, so it counts as a long wait.
 */
export function waitedLong(app: ConnectApp, now: number): boolean {
  return app.change?.kind !== 'add' || now - app.change.startedAt >= CHECK_HINT_MS
}

type ConnectAction = 'connectApp' | 'disconnectApp'
type ConnectButton = 'connect' | 'disconnect' | 'repair'

/** What each state shows: its text, the tone of its badge (the tones of main.css), and its button. */
const STATE_VIEW: Record<ConnectState, { text: string, tone: string, button: ConnectButton | undefined }> = {
  'needs-repair': { text: 'Needs repair', tone: 'failed', button: 'repair' },
  'connected': { text: 'Connected', tone: 'live', button: 'disconnect' },
  'waiting': { text: 'Waiting for the first call', tone: 'safe-mode', button: 'disconnect' },
  'not-connected': { text: 'Not connected', tone: 'turned-off', button: 'connect' },
  'not-found': { text: 'Not found', tone: 'turned-off', button: undefined },
}

/** Repair is the add of `connect.writers`: it writes the entry that the row shows (`first_run.connect.drift`). */
const BUTTON: Record<ConnectButton, { action: ConnectAction, text: string, dw: string, Icon: typeof Plug }> = {
  connect: { action: 'connectApp', text: 'Connect', dw: 'connect', Icon: Plug },
  disconnect: { action: 'disconnectApp', text: 'Disconnect', dw: 'disconnect', Icon: Unplug },
  repair: { action: 'connectApp', text: 'Repair', dw: 'repair', Icon: Wrench },
}

const ANSWER_SCHEMA = z.object({ change: ConnectChangeSchema })
const CHECK_ANSWER_SCHEMA = z.object({ check: AdapterCheckSchema })

/**
 * The failed end of the last change: the error code, its text, and for `cli-not-found` the command to copy. A failure
 * that the config does not show any more is old, for example after the operator ran the command, so it does not show.
 */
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

/**
 * first_run.connect.check: the hint of a row that waits for 60 s or more, the button Check the connection, and the
 * result of the last check. The check answers at once, and the row reads its end in the next answer of the query.
 */
function AdapterCheckView({ app, base, refresh }: { app: ConnectApp, base: unknown, refresh: () => void }) {
  const call = useCall()
  const [started, keep] = useAnswerUntilRefresh<AdapterCheck>(base)
  const [calling, setCalling] = useState(false)
  const [refused, setRefused] = useState<string | undefined>(undefined)
  const check = started ?? app.check
  const running = calling || check?.state === 'running'
  async function press(): Promise<void> {
    setCalling(true)
    setRefused(undefined)
    const answer = await call('checkAdapter', {})
    setCalling(false)
    if (answer.ok) {
      const parsed = CHECK_ANSWER_SCHEMA.safeParse(answer.result)
      if (parsed.success) keep(parsed.data.check)
    } else {
      setRefused(answer.message)
    }
    refresh()
  }
  const result = check?.state === 'done' ? check.result : undefined
  return (
    <div className="flex flex-col gap-1.5" data-brne="connect-check" data-check={running ? 'running' : result === undefined ? 'none' : result.ok ? 'ok' : result.code}>
      <span className="text-[11px] text-muted-foreground">No call yet. Do the step above. If the agent still does not call, check the connection.</span>
      <span className="flex items-center gap-2">
        <Button variant="outline" size="xs" disabled={running} onClick={() => { void press() }} data-brne="check-adapter" data-app={app.id}>
          <Activity />{running ? 'Checking…' : 'Check the connection'}
        </Button>
        {result?.ok === true ? <span className="text-[11px] text-muted-foreground" data-brne="check-ok">The adapter answered. The agent has not called yet.</span> : null}
      </span>
      {result === undefined || result.ok ? null : (
        <div className="brnem-callout" data-tone="error" role="alert" data-brne="check-error" data-code={result.code}>
          <strong>The check failed</strong> with <code className="font-mono">{result.code}</code>. {result.message}
        </div>
      )}
      <CallError message={refused} />
    </div>
  )
}

/** One chat app. `base` is the answer of the query that the row comes from: the started change shows until the next answer. */
function ConnectRow({ app, base, refresh, now }: { app: ConnectApp, base: unknown, refresh: () => void, now: number }) {
  const call = useCall()
  const [started, keep] = useAnswerUntilRefresh<ConnectChange>(base)
  const [calling, setCalling] = useState(false)
  const [refused, setRefused] = useState<string | undefined>(undefined)
  const state = connectState(app)
  const view = STATE_VIEW[state]
  const change = started ?? app.change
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
            <Button variant="outline" size="xs" disabled={busy} aria-label={`${button.text} ${app.name}`}
              onClick={() => { void press(button.action) }} data-brne={button.dw} data-app={app.id}>
              <button.Icon />{busy ? busyText : button.text}
            </Button>
          )}
        </span>
      </div>
      {state === 'needs-repair' ? (
        <span className="flex min-w-0 flex-col gap-0.5 text-[11px] text-muted-foreground">
          The entry starts another program. Repair writes the entry below.
          <code className="brnem-preview" title={app.command} data-brne="connect-current-command">{app.command ?? 'The entry has no command.'}</code>
        </span>
      ) : null}
      <code className="brnem-preview" title={app.preview} data-brne="connect-preview">{app.preview}</code>
      {app.lastRequestAt === undefined ? null : <span className="text-[11px] text-muted-foreground" data-brne="connect-last-call">{lastCallText(app.lastRequestAt, now)}</span>}
      {state === 'waiting' ? <span className="text-[11px] text-muted-foreground" data-brne="connect-after-add">{app.afterAdd}</span> : null}
      {state === 'waiting' && waitedLong(app, now) ? <AdapterCheckView app={app} base={base} refresh={refresh} /> : null}
      <ChangeFailure app={app} change={change} />
      <CallError message={refused} />
    </li>
  )
}

/**
 * connect.wizard.async: read the query again each second while a change runs, or while a row waits for the first call,
 * so that the row shows Connected soon after the first call of its chat app. The timer runs only while the panel shows
 * (`main_widget.refresh.open`). The core reads the query one time when the panel shows again.
 */
function usePoll(on: boolean, refresh: () => void): void {
  const latest = useRef(refresh)
  const visible = usePageVisible()
  useEffect(() => { latest.current = refresh })
  useEffect(() => {
    if (!on || !visible) return
    const timer = setInterval(() => { latest.current() }, 1000)
    return () => { clearInterval(timer) }
  }, [on, visible])
}

/**
 * first_run.agents.search: the rows whose name or ID has `query`, with case ignored. The agents that this computer has
 * come first, then the others, each part in the order of the host, which is the order of the spec tables.
 */
export function agentRows(rows: readonly ConnectApp[], query: string): ConnectApp[] {
  const needle = query.trim().toLowerCase()
  const shown = needle === '' ? rows : rows.filter((app) => app.name.toLowerCase().includes(needle) || app.id.toLowerCase().includes(needle))
  return [...shown.filter((app) => app.found), ...shown.filter((app) => !app.found)]
}

/**
 * The Connect tab: one row for each named agent, then the custom agents. `apps` and `custom` are null while the query
 * loads. The rows of the custom agents show when `custom` parses.
 */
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
      <label className="brnem-filter">
        <Search aria-hidden="true" />
        <Input value={query} onChange={(event) => { setQuery(event.target.value) }} placeholder="Find an agent"
          aria-label="Find an agent" spellCheck={false} autoComplete="off" data-brne="connect-search" />
      </label>
      {shown.length === 0 && (part === undefined || customRows(part.agents, query).length === 0) ? <p className="brnem-section-note" data-brne="connect-search-empty">No agent matches the search.</p> : null}
      <ul className="brnem-settings-list">
        {shown.map((app) => <ConnectRow key={app.id} app={app} base={apps} refresh={refresh} now={now} />)}
        {part === undefined ? null : <CustomAgentsView part={part} namedIds={rows.map((app) => app.id)} query={query} refresh={refresh} lastCall={(at) => lastCallText(at, now)} />}
      </ul>
    </Section>
  )
}
