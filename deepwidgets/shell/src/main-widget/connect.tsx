/**
 * The Connect tab of the main widget (`connect.wizard`): one row for each chat app of the first set, with its name, its
 * state, the exact entry or command that Connect writes, and one button. The data comes from the query `connectApps` of
 * main. A click on Connect is the approval of the operator for the exact entry or command that its row shows. Connect
 * and Disconnect call `connectApp` and `disconnectApp`, which start the change and answer at once
 * (`connect.wizard.async`). The row reads the end of the change in the next answer of the query.
 * @module @deepwidgets/shell/main-widget/connect
 */
import { useEffect, useRef, useState } from 'react'
import { Plug, Unplug } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { useCall } from './call.tsx'
import { ConnectAppSchema, ConnectChangeSchema, type ConnectApp, type ConnectChange } from './schema.ts'
import { CallError, CopyButton, Loading, Section, SectionProblem, useAnswerUntilRefresh } from './settings.tsx'

/** The state of a row (`connect.wizard.states`). */
export type ConnectState = 'connected' | 'waiting' | 'not-found' | 'not-connected'

/**
 * True when the chat app called after the start of its last add. After an add, a request from before it is old: the
 * operator can Connect, Disconnect, and Connect again in one host run (stale_request_shows_connected).
 */
function calledSinceAdd(app: ConnectApp): boolean {
  if (app.lastRequestAt === undefined) return false
  return app.change?.kind !== 'add' || app.lastRequestAt >= app.change.startedAt
}

/**
 * connect.wizard.states: the rules in the order of the spec. The first rule that holds gives the state, and a row that no
 * rule takes is Not connected. A row with an entry and no app bundle thus shows its entry, so that the operator can
 * remove it.
 */
const STATE_RULES: readonly (readonly [ConnectState, (app: ConnectApp) => boolean])[] = [
  ['connected', (app) => app.entry && calledSinceAdd(app)],
  ['waiting', (app) => app.entry],
  ['not-found', (app) => !app.found],
]

export function connectState(app: ConnectApp): ConnectState {
  return STATE_RULES.find(([, holds]) => holds(app))?.[0] ?? 'not-connected'
}

type ConnectAction = 'connectApp' | 'disconnectApp'

/** What each state shows: its text, the tone of its badge (the tones of main.css), and the action of its button. */
const STATE_VIEW: Record<ConnectState, { text: string, tone: string, action: ConnectAction | undefined }> = {
  'connected': { text: 'Connected', tone: 'live', action: 'disconnectApp' },
  'waiting': { text: 'Waiting for the first call', tone: 'safe-mode', action: 'disconnectApp' },
  'not-connected': { text: 'Not connected', tone: 'turned-off', action: 'connectApp' },
  'not-found': { text: 'Not found', tone: 'turned-off', action: undefined },
}

const BUTTON: Record<ConnectAction, { text: string, dw: string, Icon: typeof Plug }> = {
  connectApp: { text: 'Connect', dw: 'connect', Icon: Plug },
  disconnectApp: { text: 'Disconnect', dw: 'disconnect', Icon: Unplug },
}

const ANSWER_SCHEMA = z.object({ change: ConnectChangeSchema })

/**
 * The failed end of the last change: the error code, its text, and for `cli-not-found` the command to copy. A failure
 * that the config does not show any more is old, for example after the operator ran the command, so it does not show.
 */
function ChangeFailure({ app, change }: { app: ConnectApp, change: ConnectChange | undefined }) {
  if (change?.state !== 'done' || change.outcome.ok) return null
  if (change.kind === 'add' ? app.entry : !app.entry) return null
  const { code, message, command } = change.outcome
  return (
    <div className="dwm-callout flex flex-col gap-1.5" data-tone="error" role="alert" data-dw="connect-error" data-code={code}>
      <span><strong>{change.kind === 'add' ? 'Connect' : 'Disconnect'} failed</strong> with <code className="font-mono">{code}</code>. {message}</span>
      {code === 'cli-not-found' && command !== undefined ? (
        <span className="flex min-w-0 items-center gap-2">
          <code className="dwm-preview min-w-0 flex-1" data-dw="connect-command">{command}</code>
          <CopyButton text={command} label="the command" dw="copy-connect-command" />
        </span>
      ) : null}
    </div>
  )
}

/** One chat app. `base` is the answer of the query that the row comes from: the started change shows until the next answer. */
function ConnectRow({ app, base, refresh }: { app: ConnectApp, base: unknown, refresh: () => void }) {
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

  const action = view.action
  const button = action === undefined ? undefined : BUTTON[action]
  const busyText = change?.state === 'running' && change.kind === 'remove' ? 'Disconnecting…' : 'Connecting…'
  return (
    <li className="dwm-connect-row" data-dw="connect-app" data-app={app.id} data-state={state} data-busy={busy ? 'true' : 'false'}>
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate font-medium text-foreground">{app.name}</span>
        <span className="flex flex-none items-center gap-2">
          <span className="dwm-status" data-kind={view.tone} data-dw="connect-state">
            <span className="dwm-status-dot" aria-hidden="true" />
            {view.text}
          </span>
          {action === undefined || button === undefined ? null : (
            <Button variant="outline" size="xs" disabled={busy} aria-label={`${button.text} ${app.name}`}
              onClick={() => { void press(action) }} data-dw={button.dw} data-app={app.id}>
              <button.Icon />{busy ? busyText : button.text}
            </Button>
          )}
        </span>
      </div>
      <code className="dwm-preview" title={app.preview} data-dw="connect-preview">{app.preview}</code>
      {state === 'waiting' ? <span className="text-[11px] text-muted-foreground" data-dw="connect-after-add">{app.afterAdd}</span> : null}
      <ChangeFailure app={app} change={change} />
      <CallError message={refused} />
    </li>
  )
}

/**
 * connect.wizard.async: read the query again each second while a change runs. While a row waits for the first call, read
 * it each second only while the panel shows, and once when the panel shows again, so that the row shows Connected soon
 * after the first call of its chat app.
 */
function usePoll(mode: 'always' | 'visible' | 'off', refresh: () => void): void {
  const latest = useRef(refresh)
  useEffect(() => { latest.current = refresh })
  useEffect(() => {
    if (mode === 'off') return
    const tick = (): void => { if (mode === 'always' || document.visibilityState === 'visible') latest.current() }
    const timer = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [mode])
}

/** The Connect tab: one row for each chat app. `apps` is null while the query loads. */
export function ConnectAppsView({ apps, refresh }: { apps: unknown, refresh: () => void }) {
  const parsed = apps === null || apps === undefined ? undefined : z.array(ConnectAppSchema).safeParse(apps)
  const rows = parsed?.success === true ? parsed.data : []
  const running = rows.some((app) => app.change?.state === 'running')
  const waiting = rows.some((app) => connectState(app) === 'waiting')
  usePoll(running ? 'always' : waiting ? 'visible' : 'off', refresh)
  const extra = { 'data-busy': running ? 'true' : 'false' }
  if (parsed === undefined) return <Section title="Chat apps" dw="connect-apps" extra={extra}><Loading /></Section>
  if (!parsed.success) return <Section title="Chat apps" dw="connect-apps" extra={extra}><SectionProblem text={`The host gave the chat apps in a shape that the page can not read: ${z.prettifyError(parsed.error)}`} /></Section>
  return (
    <Section title="Chat apps" dw="connect-apps" extra={extra}>
      <p className="dwm-section-note">Connect adds deepWidgets to a chat app. It writes the entry, or runs the command, that its row shows. The row shows Connected after the first call of the chat app.</p>
      <ul className="dwm-settings-list">
        {rows.map((app) => <ConnectRow key={app.id} app={app} base={apps} refresh={refresh} />)}
      </ul>
    </Section>
  )
}
