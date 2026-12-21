/**
 * The actions of the Connect tab of main (`connect.writers.actions`, `connect.wizard.async`, `first_run.connect.drift`,
 * and `first_run.connect.check`): the query `connectApps`, the start of a change of one chat app, and the start of the
 * check of the adapter. A change and a check answer at once, and the page reads their end in `connectApps`. The
 * actions of the custom agents come from `custom.ts` (`first_run.agents.custom`).
 * @module
 */
import type { Context } from '@deepseek-ai/cordis'
import { checkAdapter, type AdapterCheckResult } from './check.ts'
import { customActions, type CustomActionsDeps, type CustomAgentsPart } from './custom.ts'
import { CHAT_APP_IDS, type ChatAppId, type ChatAppWriter, type ConnectOutcome } from './model.ts'

/** An add or a removal of the entry `berberine` of one chat app. */
export type ConnectKind = 'add' | 'remove'

/** The end of a change: the outcome of the writer, or `handler-error` for a defect of the writer. */
export type ConnectResult = ConnectOutcome | { ok: false, code: 'handler-error', message: string }

/**
 * connect.wizard.async: the change of one chat app that runs now, or the end of its last change. The times are in ms
 * since the epoch. A done change keeps `startedAt`: the page shows Connected after an add only for a request at or
 * after that time, because the chat app can call between the write of its config and the end of the change.
 */
export type ConnectChange =
  | { state: 'running', kind: ConnectKind, startedAt: number }
  | { state: 'done', kind: ConnectKind, startedAt: number, endedAt: number, outcome: ConnectResult }

/** first_run.connect.check: the check of the adapter that runs now, or the end of the last check. Times as in {@link ConnectChange}. */
export type AdapterCheck =
  | { state: 'running', startedAt: number }
  | { state: 'done', startedAt: number, endedAt: number, result: AdapterCheckResult }

/** One chat app in the answer of `connectApps` (`connect.writers.actions`). The page derives the state of the row. */
export interface ConnectAppRow {
  id: ChatAppId
  name: string
  /** The app bundle or the CLI of the chat app is on this computer. */
  found: boolean
  /** The config of the chat app has the entry `berberine`, and the entry is not off (Codex `enabled = false`). */
  entry: boolean
  /** The command of the entry `berberine` now, when it has one (`first_run.connect.drift`). */
  command?: string
  /** The fixed path of the adapter. An entry with another command needs repair (`first_run.connect.drift`). */
  adapterPath: string
  /** The exact entry that Connect writes, or the exact command that it runs. */
  preview: string
  /** What the chat app needs after the add, such as a restart. */
  afterAdd: string
  /** The program that Connect needs and that this computer does not have, such as `codex` (first_run.connect.prereq). */
  missing?: string
  /** The time of the last request of this chat app at the MCP server. It stays after a host restart (`first_run.connect.seen`). */
  lastRequestAt?: number
  /** The change that runs now, or the end of the last change since the host started. */
  change?: ConnectChange
  /** The last check of the adapter since the host started. Each row gives the same check, because all rows share the fixed path. */
  check?: AdapterCheck
}

/** What the actions need from main, also for the custom agents (`first_run.agents.custom`). */
export interface ConnectActionsDeps extends CustomActionsDeps {
  writers: Record<ChatAppId, ChatAppWriter>
  /** The fixed path of the adapter now (`connect.path`). */
  adapterPath: () => string
  /** The time of the last request of each agent name. Empty with no MCP server. */
  lastRequests: () => Record<string, number>
  logger: Context['logger']
  /** Refuse the action with `connect-busy`. */
  busy: (message: string) => never
}

export function connectActions(deps: ConnectActionsDeps) {
  /**
   * connect.wizard.async: the change of each chat app. One change at a time for each chat app, so two clicks never race
   * on one config file. Each chat app has its own config, so the changes of two chat apps can run together.
   */
  const changes = new Map<ChatAppId, ConnectChange>()
  let check: AdapterCheck | undefined
  const custom = customActions(deps)

  /** connect.writers.actions: each chat app of the first set, with its entry, its command, its last request, and its change. */
  async function connectApps(): Promise<{ apps: ConnectAppRow[], custom: CustomAgentsPart }> {
    const last = deps.lastRequests()
    const path = deps.adapterPath()
    const shared = check
    const apps = await Promise.all(CHAT_APP_IDS.map(async (id): Promise<ConnectAppRow> => {
      const writer = deps.writers[id]
      const [isFound, entry, command] = await Promise.all([writer.detect(), writer.state(), writer.command()])
      const at = last[id]
      const change = changes.get(id)
      const missing = writer.missing?.()
      return {
        id, name: writer.name, found: isFound, entry, ...(command === undefined ? {} : { command }), adapterPath: path,
        preview: writer.preview(path), afterAdd: writer.afterAdd, ...(missing === undefined ? {} : { missing }),
        ...(at === undefined ? {} : { lastRequestAt: at }), ...(change === undefined ? {} : { change }), ...(shared === undefined ? {} : { check: shared }),
      }
    }))
    // first_run.wizard.steps: a custom agent that waits shows the same check as a named row.
    return { apps, custom: { ...await custom.part(path, last), ...(shared === undefined ? {} : { check: shared }) } }
  }

  /**
   * connect.wizard.async: start an add or a removal of the entry of one chat app, and answer at once with the change.
   * The action does not wait for the writer: a CLI writer can run for 60 s, and the mutation queue of main would hold
   * each other action of main that long (connect_blocks_main_queue). The page reads the end in `connectApps`. An add
   * is also the Repair of an entry with another command (`first_run.connect.drift`).
   */
  function startConnectChange(id: ChatAppId, kind: ConnectKind): { app: ChatAppId, change: ConnectChange } {
    const writer = deps.writers[id]
    if (changes.get(id)?.state === 'running') deps.busy(`${writer.name} has a change that runs now; try again when it ends`)
    const change: ConnectChange = { state: 'running', kind, startedAt: Date.now() }
    changes.set(id, change)
    // A writer gives each expected failure as its outcome, so a throw is a defect. It must still end the change, or the
    // row stays busy, and a rejection with no handler ends the host.
    void Promise.resolve()
      .then(() => kind === 'add' ? writer.add(deps.adapterPath()) : writer.remove())
      .catch((error: unknown): ConnectResult => {
        deps.logger.error(`widget-main: the ${kind} of the entry of ${id} failed with a defect`, error)
        return { ok: false, code: 'handler-error', message: error instanceof Error ? error.message : String(error) }
      })
      .then((outcome) => { changes.set(id, { state: 'done', kind, startedAt: change.startedAt, endedAt: Date.now(), outcome }) })
    return { app: id, change }
  }

  /**
   * first_run.connect.check: start the check of the adapter, and answer at once with it. The check can take 15 s, and
   * the mutation queue of main would hold each other action that long. While a check runs, the answer is that check.
   */
  function startAdapterCheck(): { check: AdapterCheck } {
    if (check?.state === 'running') return { check }
    const started: AdapterCheck = { state: 'running', startedAt: Date.now() }
    check = started
    // checkAdapter gives each failure as its result, so a throw is a defect. It must still end the check.
    void checkAdapter(deps.adapterPath())
      .catch((error: unknown): AdapterCheckResult => {
        deps.logger.error('widget-main: the check of the adapter failed with a defect', error)
        return { ok: false, code: 'adapter-failed', message: error instanceof Error ? error.message : String(error) }
      })
      .then((result) => { check = { state: 'done', startedAt: started.startedAt, endedAt: Date.now(), result } })
    return { check: started }
  }

  return { connectApps, startConnectChange, startAdapterCheck, addCustom: custom.add, forgetCustom: custom.forget }
}
