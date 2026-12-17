/**
 * The custom agents of the Connect tab (`first_run.agents.custom`): one row for each custom agent, and the row Other MCP
 * agent, which is always last. A custom agent has no writer. The row shows its entry in two forms, the JSON of
 * `mcpServers` and the command line, each with a Copy button. A copy in the row Other MCP agent is the approval of the
 * operator: after the copy, the page calls `addCustomAgent` of main, which keeps the agent in its record. Forget calls
 * `forgetCustomAgent`, which removes the row and the record, and not the config of the agent.
 * @module @berberine/shell/main-widget/custom-agents
 */
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { Input } from '../ui/input.tsx'
import { useCall } from '@berberine/widget-kit'
import type { AdapterCheck, CustomAgent, CustomAgentsPart } from './schema.ts'
import { CallError, CopyButton, SectionProblem } from './settings.tsx'
import { WaitingHelp } from './wait-check.tsx'

/** The most characters of the ID of a custom agent. It is `CUSTOM_ID_MAX` of main. */
export const CUSTOM_ID_MAX = 48

/** The agent name of the check of the adapter (`first_run.connect.check`). A custom agent can not take it. */
const CHECK_AGENT = 'berberine-check'

/**
 * The ID of a custom agent: the name in lower case, with each run of characters other than `a-z` and `0-9` as one `-`.
 * A `-` at the start or at the end goes away. It is `customAgentId` of main, which keeps the record.
 */
export function customAgentId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '')
}

/** Why the ID can not be used, or undefined when it can. `namedIds` are the IDs of the named agents. */
export function customIdProblem(id: string, namedIds: readonly string[]): string | undefined {
  if (id.length === 0) return 'The name needs at least one letter or digit.'
  if (id.length > CUSTOM_ID_MAX) return `The ID has more than ${String(CUSTOM_ID_MAX)} characters. Give a shorter name.`
  if (id === CHECK_AGENT || namedIds.includes(id)) return `The ID ${id} is the ID of an agent of berberine. Give another name.`
  return undefined
}

/** `text` as one word of a shell command line. */
const shellWord = (text: string): string => /^[\w./~+-]+$/u.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`

/** The two forms of the entry of a custom agent (`first_run.agents.custom`): the JSON of `mcpServers`, and the command line. */
export function customForms(adapterPath: string, id: string): { json: string, command: string } {
  const json = JSON.stringify({ mcpServers: { berberine: { command: adapterPath, args: ['--app', id] } } }, null, 2)
  return { json, command: `${shellWord(adapterPath)} --app ${id}` }
}

/** The step that a custom agent needs after the copy of its entry. berberine has no writer for it, so the step is general. */
export const CUSTOM_AFTER_ADD = 'Restart the agent, or reload its MCP servers, so that it reads the new entry.'

/** A custom agent is Connected after a call at or after its add, else it waits for the first call. */
export const customConnected = (agent: CustomAgent): boolean => agent.lastRequestAt !== undefined && agent.lastRequestAt >= agent.addedAt

/** first_run.agents.search: the custom agents whose name or ID has `query`, with case ignored, in the order of the record. */
export function customRows(agents: readonly CustomAgent[], query: string): CustomAgent[] {
  const needle = query.trim().toLowerCase()
  return needle === '' ? [...agents] : agents.filter((agent) => agent.name.toLowerCase().includes(needle) || agent.id.includes(needle))
}

/** The two forms, each with its Copy button. `onCopy` runs after a copy that worked. */
function Forms({ adapterPath, id, onCopy }: { adapterPath: string, id: string, onCopy?: () => void }) {
  const { json, command } = customForms(adapterPath, id)
  const copied = onCopy === undefined ? {} : { onCopy }
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-brne="custom-forms" data-app={id}>
      <span className="flex min-w-0 items-start gap-2">
        <pre className="brnem-preview min-w-0 flex-1 whitespace-pre-wrap" data-brne="custom-json">{json}</pre>
        <CopyButton text={json} label="the JSON entry" dw="copy-custom-json" {...copied} />
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <code className="brnem-preview min-w-0 flex-1" title={command} data-brne="custom-command">{command}</code>
        <CopyButton text={command} label="the command line" dw="copy-custom-command" {...copied} />
      </span>
    </div>
  )
}

/** What a custom row needs to show the help of a wait (`first_run.connect.check`): the clock, the answer of the query, and the last check. */
export interface WaitContext { now: number, base: unknown, check: AdapterCheck | undefined }

/**
 * One custom agent: its state, its two forms, its last call, and Forget. While it waits for the first call, it shows the
 * help of `wait-check.tsx`, with the time of its add as the start of the wait. With no `wait`, the row does not show the
 * help: the step Connect of the wizard shows it under the row.
 */
export function CustomAgentRow({ agent, adapterPath, refresh, lastCall, wait }: {
  agent: CustomAgent, adapterPath: string, refresh: () => void, lastCall: (at: number) => string, wait?: WaitContext
}) {
  const call = useCall()
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string | undefined>(undefined)
  const connected = customConnected(agent)
  async function forget(): Promise<void> {
    setBusy(true)
    setRefused(undefined)
    const answer = await call('forgetCustomAgent', { id: agent.id })
    setBusy(false)
    if (!answer.ok) setRefused(answer.code === undefined ? answer.message : `${answer.code}: ${answer.message}`)
    refresh()
  }
  return (
    <li className="brnem-connect-row" data-brne="custom-agent" data-app={agent.id} data-state={connected ? 'connected' : 'waiting'}>
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate font-medium text-foreground">{agent.name}</span>
        <span className="flex flex-none items-center gap-2">
          <span className="brnem-status" data-kind={connected ? 'live' : 'safe-mode'} data-brne="connect-state">
            <span className="brnem-status-dot" aria-hidden="true" />
            {connected ? 'Connected' : 'Waiting for the first call'}
          </span>
          <Button variant="outline" size="xs" disabled={busy} aria-label={`Forget ${agent.name}`} onClick={() => { void forget() }} data-brne="custom-forget" data-app={agent.id}>
            <Trash2 />{busy ? 'Forgetting…' : 'Forget'}
          </Button>
        </span>
      </div>
      <span className="text-[11px] text-muted-foreground">ID {agent.id}. Add one of these entries to the MCP config of the agent.</span>
      <Forms adapterPath={adapterPath} id={agent.id} />
      {agent.lastRequestAt === undefined ? null : <span className="text-[11px] text-muted-foreground" data-brne="connect-last-call">{lastCall(agent.lastRequestAt)}</span>}
      {connected || wait === undefined ? null : <WaitingHelp appId={agent.id} hint={CUSTOM_AFTER_ADD} since={agent.addedAt} refresh={refresh} {...wait} />}
      <span className="text-[11px] text-muted-foreground" data-brne="custom-forget-note">Forget removes this row only. It does not change the config of the agent.</span>
      <CallError message={refused} />
    </li>
  )
}

/**
 * The row Other MCP agent: a name field, and the two forms of its ID. A copy keeps the agent, and `onKept` gets its ID:
 * the setup wizard then follows the row of that agent.
 */
export function OtherAgentRow({ adapterPath, namedIds, refresh, onKept }: { adapterPath: string, namedIds: readonly string[], refresh: () => void, onKept?: (id: string) => void }) {
  const call = useCall()
  const [name, setName] = useState('')
  const [refused, setRefused] = useState<string | undefined>(undefined)
  const id = customAgentId(name)
  const problem = name.trim() === '' ? undefined : customIdProblem(id, namedIds)
  async function keep(): Promise<void> {
    setRefused(undefined)
    const answer = await call('addCustomAgent', { name })
    if (answer.ok) {
      setName('')
      onKept?.(id)
    } else setRefused(answer.code === undefined ? answer.message : `${answer.code}: ${answer.message}`)
    refresh()
  }
  return (
    <li className="brnem-connect-row" data-brne="custom-new">
      <span className="font-medium text-foreground">Other MCP agent</span>
      <span className="text-[11px] text-muted-foreground">For an agent with no row. Give its name, then copy one entry into its MCP config. berberine writes no file for it.</span>
      <Input value={name} onChange={(event) => { setName(event.target.value) }} placeholder="Name of the agent"
        aria-label="Name of the agent" spellCheck={false} autoComplete="off" data-brne="custom-name" />
      {problem === undefined ? null : <span className="text-[11px] text-destructive-text" role="alert" data-brne="custom-name-problem">{problem}</span>}
      {name.trim() === '' || problem !== undefined ? null : <Forms adapterPath={adapterPath} id={id} onCopy={() => { void keep() }} />}
      <CallError message={refused} />
    </li>
  )
}

/**
 * The rows of the custom agents that match `query`, then the row Other MCP agent, which the search never hides. They go
 * in the list of the named agents.
 */
export function CustomAgentsView({ part, namedIds, query, refresh, now, base, lastCall }: {
  part: CustomAgentsPart, namedIds: readonly string[], query: string, refresh: () => void, now: number, base: unknown, lastCall: (at: number) => string
}) {
  const wait: WaitContext = { now, base, check: part.check }
  return (
    <>
      {part.problem === undefined ? null : <li><SectionProblem text={part.problem} /></li>}
      {customRows(part.agents, query).map((agent) => <CustomAgentRow key={agent.id} agent={agent} adapterPath={part.adapterPath} refresh={refresh} lastCall={lastCall} wait={wait} />)}
      <OtherAgentRow adapterPath={part.adapterPath} namedIds={namedIds} refresh={refresh} />
    </>
  )
}
