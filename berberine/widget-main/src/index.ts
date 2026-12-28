import type { Context } from '@deepseek-ai/cordis'
import type { ChangeResult } from '@deepseek-ai/dsh-plugin-manager'
import type { KitChange, KitChangeTarget, KitErrorCode, KitState } from '@berberine/kit'
import type { CreationErrorCode, KitMatchingSetting, McpSettingsService, ModeSettings, PortSetting, RefuseBuildsSetting, SetModeRefusal, SetRefuseBuildsRefusal } from '@berberine/mcp'
import type { WidgetActionDescription, WidgetDescription, WidgetLook, WidgetPluginRow, WidgetRowChange, WidgetRowsError, WidgetStanding, WidgetStatus, WidgetTitles, WindowChange, WindowData } from '@berberine/widgets'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { join } from 'node:path'
import { z } from 'zod'
import { activityActions, callInput, callsInput, traceCallsInput, type ActivityRefusal } from './activity.ts'
import { usageActions, usageInput, usageNoticeInput, type UsageRefusal } from './usage.ts'
import { askDockHide, askFront, askMain, askQuit, askSkin } from './ask-main.ts'
import { askShortcuts, shortcutOpInput, type ShortcutRefusal, type ShortcutsAnswer, type ShortcutsOp, type ShortcutsState } from './shortcuts.ts'
import { connectActions } from './connect/actions.ts'
import { adapterPath, CHAT_APP_IDS, connectWriters, hostConnectEnv, migrateConnectEntries, RENAME_AGENTS_RECORD, runningPrograms } from './connect/index.ts'
import { CUSTOM_AGENTS_RECORD, CUSTOM_NAME_MAX, type CustomAgentRefusal } from './connect/custom.ts'
import { FIRST_RUN_RECORD, firstRunActions, firstRunInput, type FirstRunRefusal } from './first-run.ts'
import { addMemoryInput, editMemoryInput, memoryActions, removeMemoryInput, type MainMemories, type MemoryRefusal } from './memories.ts'

export const name = 'berberine-widget-main'
export const inject = ['widgets', 'widgetRecords', 'widgetRows']

export const widgetSlugs = ['main'] as const

export const CATALOG = 'berberine-main@1'

export const PROGRAM = `root = Panel("berberine", [widgetsTab, activityTab, connectTab, settingsTab])
widgetsTab = Tab("Widgets", [WidgetTable(w.widgets, Action([@Run(w)]))])
activityTab = Tab("Activity", [CallActivity()])
settingsTab = Tab("Settings", [Appearance(s.skin, Action([@Run(s)]), s.dock), ModeSwitches(s.modes, Action([@Run(s)])), KitMatching(s.kitMatching, Action([@Run(s)])), LaunchAtLogin(s.loginItem, Action([@Run(s)])), UsageData(), Shortcuts(s.shortcuts, Action([@Run(s)])), McpPort(s.port), Advanced([WidgetKit(s.kit, Action([@Run(s)])), ApprovedAgents()]), QuitApp()])
connectTab = Tab("Connect", [ConnectApps(c.apps, c.custom, Action([@Run(c)]))])
w = Query("widgets", {}, {widgets: null})
s = Query("settings", {}, {modes: null, kitMatching: null, port: null, loginItem: null, kit: null, shortcuts: null, skin: null, dock: null})
c = Query("connectApps", {}, {apps: null, custom: null})
`

type InstalledLines = Awaited<ReturnType<Context['widgetInstaller']['stored']>>

const CHANGE_TIMEOUT_MS = 60_000
const CALLS_TIMEOUT_MS = 20_000

export interface MainWidgetRow {
  id: string
  entryId: string
  name: string
  enabled: boolean
}

export interface MainWidget extends Partial<WidgetTitles> {
  slug: string
  about?: string
  status: WidgetStatus
  agent: boolean
  turnedOff?: true
  windowData?: WindowData
  look: WidgetLook
  chip?: string
  stalePage?: true
}

type JsonData = object | string | number | boolean | null

export interface MainWidgetDetail {
  slug: string
  catalog?: string
  state?: { rev: number, data: JsonData }
  program?: { rev: number }
  actions?: (Omit<WidgetActionDescription, 'args' | 'returns'> & { args: JsonData })[]
  source?: string
  rows: MainWidgetRow[]
  look: WidgetLook
  memories: MainMemories
}

const slugInput = z.object({ slug: z.string() })
const layerInput = z.object({ slug: z.string(), layer: z.enum(['top', 'normal']) })
const lockInput = z.object({ slug: z.string(), locked: z.boolean() })
const lookInput = z.object({ slug: z.string(), icon: z.unknown().optional(), color: z.unknown().optional() })
const nameInput = z.object({ slug: z.string(), name: z.string() })
const modeInput = z.object({ mode: z.string(), on: z.boolean() })
const loginItemInput = z.object({ open: z.boolean() })
const kitAddInput = z.object({ spec: z.string() })
const kitRemoveInput = z.object({ name: z.string() })
const refuseBuildsInput = z.object({ names: z.array(z.string()) })
const kitMatchingInput = z.object({ askFirst: z.boolean().optional(), scanAtInstall: z.boolean().optional() })
  .refine((change) => change.askFirst !== undefined || change.scanAtInstall !== undefined, { message: 'give askFirst, scanAtInstall, or both' })
const skinInput = z.object({ mode: z.string() })
const dockHideInput = z.object({ hide: z.boolean() })
const connectInput = z.object({ app: z.enum(CHAT_APP_IDS) })
const customAddInput = z.object({ name: z.string().max(CUSTOM_NAME_MAX) })

export type { AdapterCheck, ConnectAppRow, ConnectChange, ConnectKind, ConnectResult } from './connect/actions.ts'
export type { CustomAgentRow, CustomAgentsPart } from './connect/custom.ts'
export type { AdapterCheckCode, AdapterCheckResult } from './connect/check.ts'
export type { FirstRunAnswer, FirstRunRecord } from './first-run.ts'
export type { MainMemories } from './memories.ts'

export type LoginItemStatus = 'enabled' | 'requires-approval' | 'not-registered' | 'not-found'

const loginItemSchema = z.object({
  settable: z.boolean(),
  blocked: z.enum(['dev-run', 'platform']).optional(),
  openAtLogin: z.boolean(),
  status: z.enum(['enabled', 'requires-approval', 'not-registered', 'not-found']).optional(),
})
export type LoginItemSetting = z.infer<typeof loginItemSchema>

type LoginItemRefusal = 'dev-run' | 'platform' | 'login-item-failed'

const loginItemAnswerSchema = z.union([
  z.object({ ok: z.literal(true), item: loginItemSchema }),
  z.object({ ok: z.literal(false), code: z.enum(['dev-run', 'platform', 'login-item-failed']), message: z.string() }),
])
type LoginItemAnswer = z.infer<typeof loginItemAnswerSchema> | { ok: false, code: 'unavailable', message: string }

const LOGIN_ITEM_MESSAGE = 'berberine-login-item'
const SETTINGS_TIMEOUT_MS = 5_000
const LOGIN_ITEM_LIMIT_MS = 2_000

function askLoginItem(next: { id: number }, open: boolean | null): Promise<LoginItemAnswer> {
  const failed = (message: string): LoginItemAnswer => ({ ok: false, code: 'login-item-failed', message })
  return askMain(next, { type: LOGIN_ITEM_MESSAGE, open }, LOGIN_ITEM_LIMIT_MS, {
    unavailable: { ok: false, code: 'unavailable', message: 'this host has no Electron main, so it has no login item' },
    failed: message => failed(`${message}; the login item is unknown`),
    read: (reply) => {
      const parsed = loginItemAnswerSchema.safeParse(reply.answer)
      return parsed.success ? parsed.data : failed(`Electron main gave an answer in a shape that the host can not read: ${z.prettifyError(parsed.error)}`)
    },
  })
}

export type MainKit = KitState & { refuseBuilds: MainAnswer<RefuseBuildsSetting> }

export interface MainSettings {
  modes: MainAnswer<ModeSettings>
  kitMatching: MainAnswer<KitMatchingSetting>
  kit: MainAnswer<MainKit>
  port: MainAnswer<PortSetting>
  loginItem: MainAnswer<LoginItemSetting>
  shortcuts: MainAnswer<ShortcutsState>
  skin: MainAnswer<{ mode: string }>
  dock: MainAnswer<{ hide: boolean }>
}

export type MainRefusalCode = 'unknown-widget' | 'built-in' | 'no-row' | 'no-window' | 'unavailable' | 'change-failed' | 'not-held' | 'bad-look' | 'bad-name' | CreationErrorCode
  | SetModeRefusal | 'bad-skin' | LoginItemRefusal | KitErrorCode | 'kit-busy' | SetRefuseBuildsRefusal | 'connect-busy' | ShortcutRefusal | CustomAgentRefusal | FirstRunRefusal | ActivityRefusal | MemoryRefusal | UsageRefusal

export interface MainRefusal {
  ok: false
  code: MainRefusalCode
  message: string
  diagnostics?: string[]
  nextStep?: string
}

export type MainAnswer<T> = ({ ok: true } & T) | MainRefusal

class Refused extends Error {
  constructor(readonly refusal: MainRefusal) {
    super(refusal.message)
    this.name = 'MainRefused'
  }
}

function refuse(code: MainRefusalCode, message: string, extra: { diagnostics?: string[], nextStep?: string } = {}): never {
  throw new Refused({ ok: false, code, message, ...extra })
}

async function answer<T extends object>(body: () => Promise<T> | T): Promise<MainAnswer<T>> {
  try {
    return { ok: true, ...(await body()) }
  } catch (error) {
    if (error instanceof Refused) return error.refusal
    throw error
  }
}

function creationError(error: unknown): { code: CreationErrorCode, message: string, diagnostics: string[], nextStep: string | undefined } | undefined {
  if (!(error instanceof Error) || error.name !== 'CreationError') return undefined
  const { code, diagnostics, nextStep } = error as Error & { code?: unknown, diagnostics?: unknown, nextStep?: unknown }
  if (typeof code !== 'string') return undefined
  return {
    code: code as CreationErrorCode,
    message: error.message,
    diagnostics: Array.isArray(diagnostics) ? diagnostics.filter((line): line is string => typeof line === 'string') : [],
    nextStep: typeof nextStep === 'string' ? nextStep : undefined,
  }
}

const KIT_ERROR_CODES: ReadonlySet<string> = new Set<KitErrorCode>(['in-core', 'not-found', 'install-failed', 'kit-unavailable'])

function kitError(error: unknown): { code: KitErrorCode, message: string } | undefined {
  if (!(error instanceof Error) || error.name !== 'KitError') return undefined
  const { code } = error as Error & { code?: unknown }
  if (typeof code !== 'string' || !KIT_ERROR_CODES.has(code)) return undefined
  return { code: code as KitErrorCode, message: error.message }
}

function windowFields(data: WindowData, windowed: boolean, chip: string | undefined): Pick<MainWidget, 'look' | 'windowData' | 'chip'> {
  if (!windowed) return { look: data.look }
  return { look: data.look, windowData: data, ...(chip === undefined ? {} : { chip }) }
}

function windowErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error) || error.name !== 'WindowError') return undefined
  const { code } = error as Error & { code?: unknown }
  return typeof code === 'string' ? code : undefined
}

async function storeChoice<T>(slug: string, mainText: string, badCode: 'bad-look' | 'bad-name', store: () => Promise<T>): Promise<T> {
  if (slug === widgetSlugs[0]) refuse('unknown-widget', mainText)
  try {
    return await store()
  } catch (error) {
    const code = windowErrorCode(error)
    if (code !== 'bad-request' && code !== 'unknown-widget') throw error
    return refuse(code === 'bad-request' ? badCode : code, (error as Error).message)
  }
}

const changeText = (target: KitChangeTarget): string => target.kind === 'add' ? `add ${target.spec}` : `remove ${target.name}`

function rowOf(info: WidgetPluginRow): MainWidgetRow {
  return { id: info.id, entryId: info.entryId, name: info.moduleName, enabled: info.enabled }
}

const TEST_MAIN_STALL_ENV = 'BERBERINE_TEST_MAIN_STALL_MS'

function loginItemResult(reply: LoginItemAnswer): MainAnswer<LoginItemSetting> {
  return reply.ok ? { ok: true, ...reply.item } : { ok: false, code: reply.code, message: reply.message }
}

function shortcutsResult(reply: ShortcutsAnswer): MainAnswer<ShortcutsState> {
  return reply.ok ? { ok: true, ...reply.state } : { ok: false, code: reply.code, message: reply.message }
}

async function changeShortcut(calls: { id: number }, request: ShortcutsOp): Promise<{ state: ShortcutsState }> {
  const reply = await askShortcuts(calls, request)
  if (!reply.ok) return refuse(reply.code, reply.message)
  return { state: reply.state }
}

export function apply(ctx: Context): void {
  const records = ctx.widgetRecords
  const host = <T>(fn: () => T): T => records.asHost(fn)
  const testStallMs = Math.max(0, Number(process.env[TEST_MAIN_STALL_ENV] ?? 0) || 0)
  function testStall(): void {
    for (const end = Date.now() + testStallMs; Date.now() < end;) {}
  }

  function describeLive(slug: string): WidgetDescription | undefined {
    try {
      return ctx.widgets.describe(slug)
    } catch (error) {
      if ((error as { code?: unknown }).code === 'unknown-widget') return undefined
      throw error
    }
  }

  let installedLines: { key: string, value: Promise<InstalledLines> } | undefined
  const abouts = new Map<string, string | undefined>()
  const forget = (): void => { installedLines = undefined; abouts.clear() }

  function aboutOf(slug: string): string | undefined {
    if (abouts.has(slug)) return abouts.get(slug)
    let about: string | undefined
    try {
      about = ctx.widgets.describe(slug).about ?? undefined
    } catch (error) {
      ctx.logger.warn(`widget-main: the list gives no about for ${slug}, because its description failed`, error)
    }
    abouts.set(slug, about)
    return about
  }

  ctx.on('plugin-manager/changed', forget)
  ctx.on('internal/status', forget)

  function installedOf(slugs: readonly string[]): Promise<InstalledLines> {
    const key = slugs.join('\n')
    if (installedLines?.key === key) return installedLines.value
    const installer = ctx.get('widgetInstaller')
    const entry = { key, value: installer === undefined ? Promise.resolve<InstalledLines>(new Map()) : host(() => installer.stored(slugs)) }
    installedLines = entry
    entry.value.catch(() => { if (installedLines === entry) installedLines = undefined })
    return entry.value
  }

  async function tabWidgets(): Promise<{ standings: WidgetStanding[], installed: InstalledLines }> {
    const standings = await host(() => ctx.widgetRows.standings())
    return { standings, installed: await installedOf(standings.map((standing) => standing.slug)) }
  }

  const installedTitle = ({ slug, status }: WidgetStanding, installed: InstalledLines): string | undefined => status.kind === 'live' ? undefined : installed.get(slug)?.title

  async function describeAll(): Promise<MainWidget[]> {
    const { standings, installed } = await tabWidgets()
    const installer = ctx.get('widgetInstaller')
    const stale = installer === undefined ? new Set<string>() : await host(() => installer.stalePages([...installed.keys()]))
    return standings.map((standing): MainWidget => {
      const { slug, status, summary, agent, turnedOff } = standing
      const codeTitle = installedTitle(standing, installed)
      const names = host(() => records.titles(slug, codeTitle))
      const about = status.kind === 'live' ? aboutOf(slug) : undefined
      return {
        slug,
        ...(summary === undefined && codeTitle === undefined && names.codeTitle === undefined ? {} : names),
        ...(about === undefined ? {} : { about }),
        status,
        agent: agent || installed.has(slug),
        ...(turnedOff ? { turnedOff: true as const } : {}),
        ...windowFields(host(() => records.windowData(slug)), summary !== undefined && summary.off === undefined, host(() => records.windowChip(slug)).value),
        ...(stale.has(slug) ? { stalePage: true as const } : {}),
      }
    })
  }

  async function describeOne(slug: string): Promise<MainWidgetDetail> {
    const { standings, installed } = await tabWidgets()
    const standing = standings.find((item) => item.slug === slug)
    if (standing === undefined) return refuse('unknown-widget', `the Widgets tab lists no widget ${JSON.stringify(slug)}`)
    const live = standing.status.kind === 'live' ? describeLive(slug) : undefined
    const source = installed.get(slug)?.source
    const [state, program, wanted] = await host(() => Promise.all([records.stateRecord(slug), records.programRecord(slug), memories.list(slug)]))
    return {
      slug,
      ...(live?.catalog === undefined ? {} : { catalog: live.catalog }),
      ...(state === undefined ? {} : { state: { rev: state.rev, data: state.data as JsonData } }),
      ...(program === undefined ? {} : { program: { rev: program.rev } }),
      ...(live === undefined ? {} : { actions: live.actions.map(({ returns: _returns, args, ...action }) => ({ ...action, args: args as JsonData })) }),
      ...(source === undefined ? {} : { source }),
      rows: standing.rows.map(rowOf),
      look: host(() => records.windowData(slug)).look,
      memories: wanted,
    }
  }

  async function setEnabled(slug: string, enabled: boolean): Promise<{ slug: string, rows: WidgetRowChange[] }> {
    if (slug === widgetSlugs[0]) refuse('unknown-widget', 'the main widget can not turn itself off or on')
    const change = (): Promise<WidgetRowChange[]> => ctx.widgetRows.setEnabled(slug, enabled)
    return changeRows(slug, () => ctx.get('widgetInstaller')?.turn(slug, !enabled, change) ?? change())
  }

  async function startFresh(slug: string): Promise<{ slug: string, rows: WidgetRowChange[] }> {
    if (slug === widgetSlugs[0]) refuse('unknown-widget', 'the main widget saves no data of its own')
    const change = (): Promise<WidgetRowChange[]> => ctx.widgetRows.restart(slug, async () => {
      if (!await records.releaseHeld(slug)) refuse('not-held', `the saved data of ${slug} can be read, so there is nothing to start fresh`)
    })
    return changeRows(slug, () => ctx.get('widgetInstaller')?.alone(change) ?? change())
  }

  async function changeRows(slug: string, change: () => Promise<WidgetRowChange[]>): Promise<{ slug: string, rows: WidgetRowChange[] }> {
    try {
      return { slug, rows: await host(change) }
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'WidgetRowsError') throw error
      const { code, message, diagnostics } = error as WidgetRowsError
      return refuse(code, message, { diagnostics })
    }
  }

  async function remove(slug: string): Promise<{ slug: string, application: ChangeResult['application'] }> {
    if (slug === widgetSlugs[0] || await host(() => records.builtInSlug(slug))) refuse('built-in', `${slug} is a built-in widget; only an agent widget can be removed`)
    const installer = ctx.get('widgetInstaller')
    if (installer === undefined) refuse('unavailable', 'this host has no widget installer')
    try {
      return await host(() => installer.remove(slug))
    } catch (error) {
      const failed = creationError(error)
      if (failed === undefined) throw error
      return refuse(failed.code, failed.message, { diagnostics: failed.diagnostics, ...(failed.nextStep === undefined ? {} : { nextStep: failed.nextStep }) })
    }
  }

  async function openWindow(slug: string, front: boolean): Promise<{ slug: string, windowData: WindowData, front?: boolean }> {
    const windowData = host(() => records.windowData(slug))
    const onScreen = !windowData.minimised && slug !== widgetSlugs[0] && ctx.widgets.list().some((item) => item.slug === slug && item.off === undefined)
    const opened = front && onScreen ? { slug, windowData } : await changeWindow(slug, { minimised: false })
    return front ? { ...opened, front: await askFront(frontCalls, slug) } : opened
  }

  async function changeLook(slug: string, change: Record<string, unknown>): Promise<{ slug: string, look: WidgetLook }> {
    const look = await storeChoice(slug, 'the main widget has no look of its own; its icon is the menu bar icon', 'bad-look', () => host(() => records.setLook(slug, change)))
    return { slug, look }
  }

  async function changeName(slug: string, name: string | null): Promise<{ slug: string } & WidgetTitles> {
    await storeChoice(slug, 'the main widget keeps its name', 'bad-name', () => host(() => records.setName(slug, name)))
    const { standings, installed } = await tabWidgets()
    const standing = standings.find((item) => item.slug === slug)
    return { slug, ...host(() => records.titles(slug, standing && installedTitle(standing, installed))) }
  }

  async function changeWindow(slug: string, change: WindowChange): Promise<{ slug: string, windowData: WindowData }> {
    if (slug === widgetSlugs[0]) refuse('unknown-widget', 'the main widget has no widget window; the panel is its only window')
    try {
      return { slug, windowData: await host(() => records.setWindow(slug, change)) }
    } catch (error) {
      if (windowErrorCode(error) !== 'no-window') throw error
      return refuse('no-window', `${slug} has no widget window: it is not live, it is turned off, or safe mode keeps it off`)
    }
  }

  const loginCalls = { id: 1 }
  const quitCalls = { id: 1 }
  const shortcutCalls = { id: 1 }
  const skinCalls = { id: 1 }
  const dockCalls = { id: 1 }
  const frontCalls = { id: 1 }

  async function reloadWidget(slug: string): Promise<{ slug: string, application: string, warnings: string[] }> {
    if (slug === widgetSlugs[0]) refuse('unknown-widget', 'the main widget can not be reloaded')
    const installer = ctx.get('widgetInstaller')
    if (installer === undefined) refuse('unavailable', 'this host has no widget installer')
    try {
      const outcome = await host(() => installer.reload(slug))
      return { slug, application: outcome.application, warnings: [...outcome.warnings, ...(outcome.turnedOff === undefined ? [] : [outcome.turnedOff.message])] }
    } catch (error) {
      const failed = creationError(error)
      if (failed === undefined) throw error
      return refuse(failed.code, failed.message, { diagnostics: failed.diagnostics, ...(failed.nextStep === undefined ? {} : { nextStep: failed.nextStep }) })
    }
  }

  async function quitApp(): Promise<{ requested: true }> {
    const reply = await askQuit(quitCalls)
    if (!reply.ok) return refuse(reply.code, reply.message)
    return { requested: true }
  }

  const noMcp = (): MainRefusal => ({ ok: false, code: 'unavailable', message: 'this host has no MCP server, so it has no MCP settings' })

  async function settingsAnswer(): Promise<MainSettings> {
    const mcp = ctx.get('mcpSettings')
    const [modes, kitMatching, kit, port, loginItem, shortcuts, skin, dock] = await Promise.all([
      mcp === undefined ? noMcp() : host(() => mcp.modes()).then((value): MainAnswer<ModeSettings> => ({ ok: true, ...value })),
      mcp === undefined ? noMcp() : host(() => mcp.kitMatching()).then((value): MainAnswer<KitMatchingSetting> => ({ ok: true, ...value })),
      kitAnswer(),
      mcp === undefined ? noMcp() : host(() => mcp.port()).then((value): MainAnswer<PortSetting> => ({ ok: true, ...value })),
      askLoginItem(loginCalls, null).then(loginItemResult),
      askShortcuts(shortcutCalls, { op: 'get' }).then(shortcutsResult),
      mcp === undefined ? noMcp() : host(() => mcp.skin()),
      mcp === undefined ? noMcp() : host(() => mcp.dockHide()),
    ])
    return { modes, kitMatching, kit, port, loginItem, shortcuts, skin, dock }
  }

  const noKit = (): MainRefusal => ({ ok: false, code: 'unavailable', message: 'this host has no widget kit, so it has no kit section' })

  async function kitAnswer(): Promise<MainAnswer<MainKit>> {
    const kit = ctx.get('kit')
    if (kit === undefined) return noKit()
    const mcp = ctx.get('mcpSettings')
    const [state, refuseBuilds] = await Promise.all([
      host(() => kit.snapshot()).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error })),
      mcp === undefined ? noMcp() : host(() => mcp.refuseBuilds()).then((result): MainAnswer<RefuseBuildsSetting> => result.ok ? { ok: true, ...result.setting } : result),
    ])
    if (!state.ok) return { ok: false, code: 'kit-unavailable', message: `the widget kit could not be read: ${state.error instanceof Error ? state.error.message : String(state.error)}` }
    return { ok: true, ...state.value, refuseBuilds }
  }

  async function startKitChange(target: KitChangeTarget): Promise<{ started: KitChange }> {
    const kit = ctx.get('kit')
    if (kit === undefined) return refuse('kit-unavailable', noKit().message)
    const before = await host(() => kit.snapshot())
    if (before.status === 'starting') refuse('kit-unavailable', 'the widget kit starts now; try again when its status is ready')
    if (before.status === 'unavailable') refuse('kit-unavailable', `the widget kit is unavailable: ${before.reason ?? 'the host log names the reason'}`)
    if (before.change !== undefined) refuse('kit-busy', `the widget kit runs the change ${changeText(before.change)} now; try again when it ends`)
    const startedAt = Date.now()
    const outcome = host(() => (target.kind === 'add' ? kit.add(target.spec) : kit.remove(target.name)).then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error }),
    ))
    const after = await host(() => kit.snapshot())
    if (after.change !== undefined) return { started: after.change }
    const ended = await outcome
    if (ended.ok) return { started: { ...target, startedAt } }
    const failed = kitError(ended.error)
    if (failed !== undefined) return refuse(failed.code, failed.message)
    throw ended.error instanceof Error ? ended.error : new Error(String(ended.error))
  }

  async function saveSetting<Result extends { ok: true } | { ok: false, code: MainRefusalCode, message: string }>(
    write: (mcp: McpSettingsService) => Promise<Result>,
  ): Promise<Extract<Result, { ok: true }>> {
    const mcp = ctx.get('mcpSettings')
    if (mcp === undefined) return refuse('unavailable', noMcp().message)
    const result = await host(() => write(mcp))
    if (!result.ok) return refuse(result.code, result.message)
    return result as Extract<Result, { ok: true }>
  }

  async function setSkin(mode: string): Promise<{ mode: string, applied: boolean }> {
    const saved = await saveSetting((mcp) => mcp.setSkin(mode))
    return { mode: saved.mode, applied: await askSkin(skinCalls, saved.mode) }
  }

  async function setDockHide(hide: boolean): Promise<{ hide: boolean, applied: boolean }> {
    const saved = await saveSetting((mcp) => mcp.setDockHide(hide))
    return { hide: saved.hide, applied: await askDockHide(dockCalls, saved.hide) }
  }

  async function setRefuseBuilds(names: string[]): Promise<RefuseBuildsSetting> {
    return (await saveSetting((mcp) => mcp.setRefuseBuilds(names))).setting
  }

  async function setKitMatching({ askFirst, scanAtInstall }: z.infer<typeof kitMatchingInput>): Promise<KitMatchingSetting> {
    const change = { ...(askFirst === undefined ? {} : { askFirst }), ...(scanAtInstall === undefined ? {} : { scanAtInstall }) }
    return (await saveSetting((mcp) => mcp.setKitMatching(change))).setting
  }

  async function setMode(mode: string, on: boolean): Promise<ModeSettings> {
    return (await saveSetting((mcp) => mcp.setMode(mode, on))).settings
  }

  const connectEnv = hostConnectEnv()
  const writers = connectWriters(connectEnv)
  void migrateConnectEntries(hostConnectEnv(), resolveDshHome(), join(resolveDshHome(), 'berberine', RENAME_AGENTS_RECORD))
    .then((lines) => { for (const line of lines) ctx.logger.info(`widget-main: rename: ${line}`) })
    .catch((error: unknown) => { ctx.logger.warn('widget-main: rename: the entries of the chat apps were not moved', error) })
  const connect = connectActions({
    writers, adapterPath: () => adapterPath(resolveDshHome()), logger: ctx.logger, busy: (message) => refuse('connect-busy', message), refuse,
    customFile: () => join(resolveDshHome(), 'berberine', CUSTOM_AGENTS_RECORD),
    running: () => runningPrograms(connectEnv.run),
    lastRequests: () => { const mcp = ctx.get('mcpSettings'); return mcp === undefined ? {} : host(() => mcp.lastRequests()) },
  })
  const memories = memoryActions({ records, rows: ctx.widgetRows, agentNames: connect.agentNames, asHost: host, refuse, warn: (message) => { ctx.logger.warn(message) } })
  const activity = activityActions({ trace: () => ctx.get('callTrace'), settings: () => ctx.get('mcpSettings'), asHost: host, refuse })
  const usage = usageActions({ usage: () => ctx.get('usage'), asHost: host, refuse })
  const firstRun = firstRunActions(() => join(resolveDshHome(), 'berberine', FIRST_RUN_RECORD), refuse)

  async function setLoginItem(open: boolean): Promise<LoginItemSetting> {
    const reply = await askLoginItem(loginCalls, open)
    if (!reply.ok) return refuse(reply.code, reply.message)
    return reply.item
  }

  ctx.widgets.register({
    slug: widgetSlugs[0],
    title: 'berberine',
    about: 'The panel of the app. The user lists, opens, and removes widgets here, connects agents, and changes the settings. Agents do not get this widget.',
    program: PROGRAM,
    catalog: CATALOG,
    initialState: {},
    actions: [
      {
        name: 'widgets',
        kind: 'query',
        description: 'List each widget with the fields of its row in the Widgets tab.',
        handler: async () => {
          testStall()
          return { widgets: await describeAll() }
        },
      },
      { name: 'widget', kind: 'query', description: 'Give the details of one widget: its state, actions, look, and personal memories.', args: slugInput, handler: ({ slug }) => answer(() => describeOne(slug)) },
      { name: 'settings', kind: 'query', description: 'Give what the Settings tab shows: the MCP modes, the port, the skin, the dock, the login item, and the widget kit.', timeoutMs: SETTINGS_TIMEOUT_MS, handler: settingsAnswer },
      { name: 'setMode', kind: 'mutation', description: 'Turn one MCP mode on or off.', args: modeInput, handler: ({ mode, on }) => answer(() => setMode(mode, on)) },
      { name: 'setKitMatching', kind: 'mutation', description: 'Change the settings of the kit matching.', args: kitMatchingInput, handler: (change) => answer(() => setKitMatching(change)) },
      { name: 'setSkin', kind: 'mutation', description: 'Set the skin of the app: system, light, or dark.', args: skinInput, timeoutMs: SETTINGS_TIMEOUT_MS, handler: ({ mode }) => answer(() => setSkin(mode)) },
      { name: 'setDockHide', kind: 'mutation', description: 'Hide the dock until the pointer is at the right edge of the screen, or keep it in view.', args: dockHideInput, timeoutMs: SETTINGS_TIMEOUT_MS, handler: ({ hide }) => answer(() => setDockHide(hide)) },
      { name: 'setLoginItem', kind: 'mutation', description: 'Set if the app opens at login.', args: loginItemInput, timeoutMs: SETTINGS_TIMEOUT_MS, handler: ({ open }) => answer(() => setLoginItem(open)) },
      { name: 'shortcut', kind: 'mutation', description: 'Read or change a keyboard shortcut of the app.', args: shortcutOpInput, timeoutMs: SETTINGS_TIMEOUT_MS, handler: request => answer(() => changeShortcut(shortcutCalls, request)) },
      { name: 'kitAdd', kind: 'mutation', description: 'Start to add an npm package to the widget kit. It answers before the change ends: settings gives the result.', args: kitAddInput, handler: ({ spec }) => answer(() => startKitChange({ kind: 'add', spec })) },
      { name: 'kitRemove', kind: 'mutation', description: 'Start to remove an npm package from the widget kit. It answers before the change ends: settings gives the result.', args: kitRemoveInput, handler: ({ name }) => answer(() => startKitChange({ kind: 'remove', name })) },
      { name: 'setRefuseBuilds', kind: 'mutation', description: 'Set the list of packages that the widget kit refuses.', args: refuseBuildsInput, handler: ({ names }) => answer(() => setRefuseBuilds(names)) },
      { name: 'connectApps', kind: 'query', description: 'List the chat apps with the state of their connection to berberine.', timeoutMs: SETTINGS_TIMEOUT_MS, handler: connect.connectApps },
      { name: 'connectApp', kind: 'mutation', description: 'Start to add berberine to the settings of one chat app. disconnectApp takes it out again.', args: connectInput, handler: ({ app }) => answer(() => connect.startConnectChange(app, 'add')) },
      { name: 'disconnectApp', kind: 'mutation', description: 'Start to take berberine out of the settings of one chat app.', args: connectInput, handler: ({ app }) => answer(() => connect.startConnectChange(app, 'remove')) },
      { name: 'checkAdapter', kind: 'mutation', description: 'Start a check of the adapter that chat apps run. It answers before the check ends: connectApps gives the result.', handler: () => answer(() => connect.startAdapterCheck()) },
      { name: 'addCustomAgent', kind: 'mutation', description: 'Add a row for an agent that is not in the list of chat apps.', args: customAddInput, handler: ({ name }) => answer(() => connect.addCustom(name)) },
      { name: 'forgetCustomAgent', kind: 'mutation', description: 'Remove the row of a custom agent, and its record of calls.', args: z.object({ id: z.string() }), handler: ({ id }) => answer(() => connect.forgetCustom(id)) },
      { name: 'calls', kind: 'query', description: 'List the newest recorded tool calls of the agents, without what they sent. The filters are the agent, the widget, and failed calls only.', args: callsInput, timeoutMs: CALLS_TIMEOUT_MS, handler: (filter) => answer(() => activity.list(filter)) },
      { name: 'call', kind: 'query', description: 'Give what the agent sent in one recorded call, and what berberine sent back.', args: callInput, timeoutMs: CALLS_TIMEOUT_MS, handler: ({ id }) => answer(() => activity.contents(id)) },
      { name: 'setTraceCalls', kind: 'mutation', description: 'Turn the recording of tool calls on or off.', args: traceCallsInput, handler: ({ on }) => answer(() => activity.record(on)) },
      { name: 'clearCalls', kind: 'mutation', description: 'Delete each recorded tool call. This can not be undone.', timeoutMs: CALLS_TIMEOUT_MS, handler: () => answer(() => activity.clear()) },
      { name: 'usage', kind: 'query', description: 'Give if berberine sends usage data, and if the notice about it still waits for the user.', handler: () => usage.view() },
      { name: 'usageSent', kind: 'query', description: 'Give the last batch of usage data, exactly as it left.', handler: () => usage.sent() },
      { name: 'setUsage', kind: 'mutation', description: 'Turn the sending of usage data on or off. Off also deletes the data on the server.', args: usageInput, handler: ({ on }) => answer(() => usage.setOn(on)) },
      { name: 'usageNotice', kind: 'mutation', description: 'Store that the notice about usage data was on the screen, or that the user read it.', args: usageNoticeInput, handler: ({ did }) => answer(() => usage.notice(did)) },
      { name: 'firstRun', kind: 'query', description: 'Give the state of the first setup.', handler: () => firstRun.read() },
      { name: 'finishFirstRun', kind: 'mutation', description: 'Store how the first setup ended, and at which step.', args: firstRunInput, handler: ({ status, step }) => answer(() => firstRun.finish(status, step)) },
      { name: 'addMemory', kind: 'mutation', description: 'Save one more personal memory in a widget: when the user wants agents to use it.', args: addMemoryInput, handler: ({ slug, text }) => answer(() => memories.change(slug, { op: 'add', text })) },
      { name: 'editMemory', kind: 'mutation', description: 'Change the text of a personal memory of a widget.', args: editMemoryInput, handler: ({ slug, id, text }) => answer(() => memories.change(slug, { op: 'edit', id, text })) },
      { name: 'removeMemory', kind: 'mutation', description: 'Delete a personal memory of a widget. This can not be undone.', args: removeMemoryInput, handler: ({ slug, id }) => answer(() => memories.change(slug, { op: 'remove', id })) },
      {
        name: 'program',
        kind: 'query',
        description: 'Give the program text of one widget.',
        args: slugInput,
        handler: ({ slug }) => answer(async () => {
          const program = slug === widgetSlugs[0] ? undefined : await host(() => records.programRecord(slug))
          if (program === undefined) return refuse('unknown-widget', `no stored program for ${JSON.stringify(slug)}`)
          return { slug, rev: program.rev, text: program.text }
        }),
      },
      { name: 'open', kind: 'mutation', description: 'Open the window of a widget. It takes it out of the dock.', args: slugInput.extend({ front: z.boolean().optional() }), handler: ({ slug, front }) => answer(() => openWindow(slug, front === true)) },
      { name: 'minimise', kind: 'mutation', description: 'Put the window of a widget in the dock. The widget keeps running. turnOff stops it.', args: slugInput, handler: ({ slug }) => answer(() => changeWindow(slug, { minimised: true })) },
      { name: 'setLayer', kind: 'mutation', description: 'Keep the window of a widget above the other windows, or let them cover it.', args: layerInput, handler: ({ slug, layer }) => answer(() => changeWindow(slug, { layer })) },
      { name: 'setLock', kind: 'mutation', description: 'Lock or unlock the position of the window of a widget.', args: lockInput, handler: ({ slug, locked }) => answer(() => changeWindow(slug, { locked })) },
      { name: 'resetPosition', kind: 'mutation', description: 'Move the window of a widget back to its default position.', args: slugInput, handler: ({ slug }) => answer(() => changeWindow(slug, { reset: true })) },
      { name: 'setLook', kind: 'mutation', description: 'Set the icon or the colour of a widget. This choice wins over the widget code.', args: lookInput, handler: ({ slug, ...change }) => answer(() => changeLook(slug, change)) },
      { name: 'resetLook', kind: 'mutation', description: 'Set the icon and the colour of a widget back to those of the widget code.', args: slugInput, handler: ({ slug }) => answer(() => changeLook(slug, { reset: true })) },
      { name: 'setName', kind: 'mutation', description: 'Set the name that the user picked for a widget. It wins over the title in the widget code. The slug stays.', args: nameInput, handler: ({ slug, name }) => answer(() => changeName(slug, name)) },
      { name: 'resetName', kind: 'mutation', description: 'Set the name of a widget back to the title in the widget code.', args: slugInput, handler: ({ slug }) => answer(() => changeName(slug, null)) },
      { name: 'turnOff', kind: 'mutation', description: 'Stop a widget and close its window. The widget and its state stay, and turnOn starts it again.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => setEnabled(slug, false)) },
      { name: 'turnOn', kind: 'mutation', description: 'Start a widget that turnOff stopped.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => setEnabled(slug, true)) },
      { name: 'remove', kind: 'mutation', description: 'Remove a widget and its window data. To stop it for a time, use turnOff.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => remove(slug)) },
      { name: 'reload', kind: 'mutation', description: 'Install a widget again from its source folder. Its state stays.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => reloadWidget(slug)) },
      { name: 'startFresh', kind: 'mutation', description: 'Start a widget whose saved data cannot be read with its initial state. The old data stays in the storage of the app.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => startFresh(slug)) },
      { name: 'quit', kind: 'mutation', description: 'Quit the app.', timeoutMs: SETTINGS_TIMEOUT_MS, handler: () => answer(() => quitApp()) },
    ],
  })
}
