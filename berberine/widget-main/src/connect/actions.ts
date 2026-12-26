import type { Context } from '@deepseek-ai/cordis'
import { checkAdapter, type AdapterCheckResult } from './check.ts'
import { customActions, readCustomAgents, type CustomActionsDeps, type CustomAgentsPart } from './custom.ts'
import { afterAddOf } from './common.ts'
import { isOpen } from './programs.ts'
import { CHAT_APP_IDS, type AfterAdd, type ChatAppId, type ChatAppWriter, type ConnectOutcome } from './model.ts'

export type ConnectKind = 'add' | 'remove'

export type ConnectResult = ConnectOutcome | { ok: false, code: 'handler-error', message: string }

export type ConnectChange =
  | { state: 'running', kind: ConnectKind, startedAt: number }
  | { state: 'done', kind: ConnectKind, startedAt: number, endedAt: number, outcome: ConnectResult }

export type AdapterCheck =
  | { state: 'running', startedAt: number }
  | { state: 'done', startedAt: number, endedAt: number, result: AdapterCheckResult }

export interface ConnectAppRow extends AfterAdd {
  id: ChatAppId
  name: string
  found: boolean
  open?: boolean
  entry: boolean
  command?: string
  adapterPath: string
  configFile: string
  preview: string
  savePlace: string
  missing?: string
  lastRequestAt?: number
  change?: ConnectChange
  check?: AdapterCheck
}

export interface ConnectActionsDeps extends CustomActionsDeps {
  writers: Record<ChatAppId, ChatAppWriter>
  adapterPath: () => string
  lastRequests: () => Record<string, number>
  running: () => Promise<readonly string[] | undefined>
  logger: Context['logger']
  busy: (message: string) => never
}

export function connectActions(deps: ConnectActionsDeps) {
  const changes = new Map<ChatAppId, ConnectChange>()
  let check: AdapterCheck | undefined
  const custom = customActions(deps)

  async function connectApps(): Promise<{ apps: ConnectAppRow[], custom: CustomAgentsPart }> {
    const last = deps.lastRequests()
    const path = deps.adapterPath()
    const shared = check
    const running = await deps.running()
    const apps = await Promise.all(CHAT_APP_IDS.map(async (id): Promise<ConnectAppRow> => {
      const writer = deps.writers[id]
      const [isFound, entry, command] = await Promise.all([writer.detect(), writer.state(), writer.command()])
      const at = last[id]
      const change = changes.get(id)
      const missing = writer.missing?.()
      const open = running === undefined ? undefined : isOpen(running, writer.programs)
      return {
        id, name: writer.name, found: isFound, ...(open === undefined ? {} : { open }), entry, ...(command === undefined ? {} : { command }), adapterPath: path,
        configFile: writer.configFile, preview: writer.preview(path), savePlace: writer.savePlace(), ...afterAddOf(writer), ...(missing === undefined ? {} : { missing }),
        ...(at === undefined ? {} : { lastRequestAt: at }), ...(change === undefined ? {} : { change }), ...(shared === undefined ? {} : { check: shared }),
      }
    }))
    return { apps, custom: { ...await custom.part(path, last), ...(shared === undefined ? {} : { check: shared }) } }
  }

  async function agentNames(): Promise<ReadonlyMap<string, string>> {
    const own = await readCustomAgents(deps.customFile())
    return new Map([...Object.values(deps.writers), ...(own.ok ? own.agents : [])].map(({ id, name }) => [id, name]))
  }

  function startConnectChange(id: ChatAppId, kind: ConnectKind): { app: ChatAppId, change: ConnectChange } {
    const writer = deps.writers[id]
    if (changes.get(id)?.state === 'running') deps.busy(`${writer.name} has a change that runs now; try again when it ends`)
    const change: ConnectChange = { state: 'running', kind, startedAt: Date.now() }
    changes.set(id, change)
    void Promise.resolve()
      .then(() => kind === 'add' ? writer.add(deps.adapterPath()) : writer.remove())
      .catch((error: unknown): ConnectResult => {
        deps.logger.error(`widget-main: the ${kind} of the entry of ${id} failed with a defect`, error)
        return { ok: false, code: 'handler-error', message: error instanceof Error ? error.message : String(error) }
      })
      .then((outcome) => { changes.set(id, { state: 'done', kind, startedAt: change.startedAt, endedAt: Date.now(), outcome }) })
    return { app: id, change }
  }

  function startAdapterCheck(): { check: AdapterCheck } {
    if (check?.state === 'running') return { check }
    const started: AdapterCheck = { state: 'running', startedAt: Date.now() }
    check = started
    void checkAdapter(deps.adapterPath())
      .catch((error: unknown): AdapterCheckResult => {
        deps.logger.error('widget-main: the check of the adapter failed with a defect', error)
        return { ok: false, code: 'adapter-failed', message: error instanceof Error ? error.message : String(error) }
      })
      .then((result) => { check = { state: 'done', startedAt: started.startedAt, endedAt: Date.now(), result } })
    return { check: started }
  }

  return { connectApps, agentNames, startConnectChange, startAdapterCheck, addCustom: custom.add, forgetCustom: custom.forget }
}
