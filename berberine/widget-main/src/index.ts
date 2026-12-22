/**
 * The main widget (`main_widget.widget`): the built-in widget with the slug `main`. The panel under the menu bar icon is
 * its only window, so Electron main opens no widget window for it, and the MCP server does not show it to agents.
 *
 * Its actions are the host half of the Widgets tab (`main_widget.widgets`): the query `widgets` lists each other widget,
 * also a widget that is turned off or that safe mode keeps off, with only the fields of the list. The query `widget` gives
 * the fields of the detail view of one widget (`main_widget.refresh.tiles`). Both queries read only the Loader entries of
 * widget rows, with no package metadata, and the source folders of the listed slugs from the profile manifest, with no
 * bundle list (`main_widget.refresh.rows`). The mutations `turnOff` and `turnOn` change the plugin
 * rows of a widget through the DSH plugin manager, in the queue of the installer (the service `widgetInstaller` of
 * `@berberine/mcp`). The installer keeps a Turn off, so a later `widget_install` or `widget_reload` of the slug installs
 * the new row off. The mutation `remove` removes an agent widget through the remove path of `widget_remove`. The state of
 * a widget stays in each case. The mutations `open` and `minimise` put the widget window of a slug on screen or in the
 * dock (`window_manager.one_state`). The runtime keeps it across Host starts, and Electron main obeys it. The mutations
 * `setLayer`, `setLock`, and `resetPosition` store an operator choice of the layer, the lock, or the position of that
 * window (`window_manager.panel`), with the write of the window route of the bar. The mutations `setLook` and `resetLook`
 * store or delete an operator choice of the icon and the colour of a widget (`dock.look.panel`) through `setLook` of the
 * install records. Both queries give the look of each widget (`dock.look.record`).
 *
 * The plugin manager, the installer, the install records, and the MCP settings are host code. The actions call them
 * through `widgetRecords.asHost`, so those calls run outside the store and the watchdog slot of this row: a crash or a
 * stall in them is not blamed on this widget. The other code of each action runs in its call, so a loop there is blamed
 * on this widget within 2 s (as_host_covers_main_handlers, decision `widget.watchdog_rule`).
 *
 * The query `settings` and the mutations `setMode`, `setKitMatching`, and `setLoginItem` are the host half of the Settings tab
 * (`main_widget.settings`). The modes and the port come from the service `mcpSettings` of `@berberine/mcp`, which
 * reads the files that the MCP tools read. The launch-at-login switch goes to Electron main over the IPC channel of the
 * host (the message `berberine-login-item`), because the page talks only to the host. Electron main sets the login
 * item and reads its status back; a dev run sets nothing. The mutation `quit` asks Electron main to quit with the
 * message `berberine-quit` (`main_widget.panel`). Electron main calls the same function as the menu item Quit of the
 * menu bar icon. A host with no Electron main refuses it.
 *
 * The mutation `reload` runs `reload(slug)` of the widget installer, the reload path of the MCP tool `widget_reload`: the
 * gates run again on the source folder of an agent widget, and the new bundle replaces the old one
 * (`main_widget.widgets`). A built-in widget refuses with the code of the installer. It runs as the app (`skins.old_pages`). The query `widgets` marks a widget whose page comes from an older shell
 * of the app with `stalePage`, and the row shows Reload.
 *
 * The kit section of the Settings tab (`kit.pane`) reads `snapshot()` of the service `kit` of `@berberine/kit`, which
 * never waits for the kit start, and the refuse list of `mcpSettings`. The mutations `kitAdd` and `kitRemove` start one
 * change of the kit and answer at once, because pnpm can run longer than the limit of an action: the kit keeps the result
 * in `last`, and the page reads it there. The mutation `setRefuseBuilds` writes `kit.refuseBuilds` through `mcpSettings`,
 * the only writer of the settings file.
 *
 * An action that refuses gives a {@link MainRefusal} as its result, with a code, so the page routes by the code. Only a
 * defect throws: the call then gives `handler-error`.
 * @module @berberine/widget-main
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ChangeResult, PluginEntryId } from '@deepseek-ai/dsh-plugin-manager'
import type { KitChange, KitChangeTarget, KitErrorCode, KitState } from '@berberine/kit'
import type { CreationErrorCode, KitMatchingSetting, ModeSettings, PortSetting, RefuseBuildsSetting, SetModeRefusal, SetRefuseBuildsRefusal } from '@berberine/mcp'
import type { WidgetActionDescription, WidgetDescription, WidgetLook, WidgetSummary, WindowChange, WindowData } from '@berberine/widgets'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { join } from 'node:path'
import { z } from 'zod'
import { askFront, askMain, askQuit, askSkin } from './ask-main.ts'
import { askShortcuts, shortcutOpInput, type ShortcutRefusal, type ShortcutsAnswer, type ShortcutsOp, type ShortcutsState } from './shortcuts.ts'
import { connectActions } from './connect/actions.ts'
import { adapterPath, CHAT_APP_IDS, connectWriters, hostConnectEnv, migrateConnectEntries, RENAME_AGENTS_RECORD } from './connect/index.ts'
import { CUSTOM_AGENTS_RECORD, CUSTOM_NAME_MAX, type CustomAgentRefusal } from './connect/custom.ts'
import { FIRST_RUN_RECORD, firstRunActions, firstRunInput, type FirstRunRefusal } from './first-run.ts'

export const name = 'berberine-widget-main'
export const inject = ['widgets', 'widgetRecords']

/**
 * The slugs that this built-in bundle registers. The widget runtime reads them to reserve them, also while the row
 * is off (`widget.builtin_slugs`). It is `MAIN_SLUG` of `@berberine/widgets`.
 */
export const widgetSlugs = ['main'] as const

/** The component set of the page of the main widget (`main_widget.catalog`). The default shell page refuses it. */
export const CATALOG = 'berberine-main@1'

/**
 * The program of the panel page (`main_widget.widgets`, `main_widget.settings`), in the component set {@link CATALOG}
 * of the shell entry `main.html`. The query `widgets` feeds the Widgets tab, and the query `settings` feeds the
 * Settings tab. A row of `WidgetTable` reads the query `widget` of its slug itself, when the pointer enters the row or
 * the row gets focus, and again on a change frame while its detail view is open (`main_widget.refresh.prefetch`). Their
 * defaults are null, so the page shows a loading state, not an empty list. The controls of `WidgetTable` call `open`,
 * `minimise`, `setLayer`, `setLock`, `resetPosition`, `turnOff`, `turnOn`, `remove`, `reload`, `program`, `setLook`, and
 * `resetLook` with the slug of the widget, then run `refresh` (`dock.look.panel`). Open all and Minimise all of a group call
 * `open` or `minimise` one time for each window of the group (`main_widget.widgets.list`). Quit in the
 * tab bar and `QuitApp`, the last row of the Settings tab, call `quit`. The switches of `ModeSwitches`, `KitMatching`, and `LaunchAtLogin` call `setMode`, `setKitMatching`, and `setLoginItem`, then run `refresh`.
 * The rows of `Shortcuts` call `shortcut` with each change, then run `refresh` (`window_manager.shortcuts.change`). The controls of
 * `WidgetKit` call `kitAdd`, `kitRemove`, and `setRefuseBuilds`, then run `refresh`, and `WidgetKit` runs `refresh` each
 * second while a change of the kit runs (`kit.pane.actions`). `Advanced` holds `WidgetKit` and `ApprovedAgents` under
 * one closed line (`main_widget.settings`). The query `connectApps` feeds the Connect tab (`connect.wizard`). The buttons of `ConnectApps` call
 * `connectApp` and `disconnectApp` (also Repair, `first_run.connect.drift`), `checkAdapter` (`first_run.connect.check`), and `addCustomAgent` and
 * `forgetCustomAgent` for the custom agents of `c.custom` (`first_run.agents.custom`), then run `refresh`. `ConnectApps` runs `refresh` each second while a change runs
 * (`connect.wizard.async`), and while the panel shows a row that waits for the first call. The runtime also sends a
 * `data` frame to the page of main on each change of another widget. The page runs each query on a frame only while the
 * panel is open, and one time when the panel opens (`main_widget.refresh.open`). The setup page `setup.html` calls
 * `connectApps`, `widgets`, and the record actions `firstRun` and `finishFirstRun` (`first_run.wizard`, `first-run.ts`).
 */
export const PROGRAM = `root = Panel("berberine", [widgetsTab, connectTab, settingsTab])
widgetsTab = Tab("Widgets", [WidgetTable(w.widgets, Action([@Run(w)]))])
settingsTab = Tab("Settings", [Appearance(s.skin, Action([@Run(s)])), ModeSwitches(s.modes, Action([@Run(s)])), KitMatching(s.kitMatching, Action([@Run(s)])), LaunchAtLogin(s.loginItem, Action([@Run(s)])), Shortcuts(s.shortcuts, Action([@Run(s)])), McpPort(s.port), Advanced([WidgetKit(s.kit, Action([@Run(s)])), ApprovedAgents()]), QuitApp()])
connectTab = Tab("Connect", [ConnectApps(c.apps, c.custom, Action([@Run(c)]))])
w = Query("widgets", {}, {widgets: null})
s = Query("settings", {}, {modes: null, kitMatching: null, port: null, loginItem: null, kit: null, shortcuts: null, skin: null})
c = Query("connectApps", {}, {apps: null, custom: null})
`

/** The time limit of an action that changes a plugin row. A remove runs pnpm in the profile. */
const CHANGE_TIMEOUT_MS = 60_000

/** The Loader row ids of widget code, with the slug (`widget_phase2.creation.rows`): agent rows and built-in rows. */
const WIDGET_ROW = /^berberine-(?:agent|widget)-([a-z0-9][a-z0-9-]*?)(?:\.b)?$/
const AGENT_ROW = /^berberine-agent-/

/** The status of one widget in the Widgets tab. */
export type MainWidgetStatus =
  | { kind: 'live' }
  /** Quarantined after a crash (`widget_phase2.isolation.blame`), or its row did not register the widget. */
  | { kind: 'failed', reason: string }
  | { kind: 'safe-mode', message: string }
  /** The operator turned each plugin row of the widget off. */
  | { kind: 'turned-off' }

/** One plugin row of a widget. */
export interface MainWidgetRow {
  /** The row id, without the ids of its groups. */
  id: string
  /** The Loader entry id, as the plugin manager names the row. */
  entryId: string
  /** The package name. */
  name: string
  enabled: boolean
}

/**
 * One row of the Widgets tab (`main_widget.widgets`), with only the fields of the list (`main_widget.refresh.tiles`). The
 * query `widget` gives the fields of the detail view, as {@link MainWidgetDetail}.
 */
export interface MainWidget {
  slug: string
  /** Absent for a widget that is turned off: only the live definition has the title. */
  title?: string
  status: MainWidgetStatus
  /** True for a widget that `widget_install` installed. Only an agent widget can be removed. */
  agent: boolean
  /**
   * True when each plugin row of the widget is off. With the status `turned-off` it is always true. In safe mode, the
   * status of an agent widget stays `safe-mode`, and this field shows the Turn off.
   */
  turnedOff?: true
  /**
   * window_manager.panel: the whole window data of the widget window, with `chosen`. The row shows its state, its layer,
   * its lock, and its position. `x` and `y` are absent when no position is stored: the window is at the default position.
   * Absent for a widget with no window: it is turned off, or safe mode keeps it off. The runtime keeps it in memory, so
   * the list reads no storage for it.
   */
  windowData?: WindowData
  /** dock.look.record: the icon and the colour, also for a widget with no window. A slug that is not live has no definition look. */
  look: WidgetLook
  /** main_widget.widgets.list: the live chip value (`window_manager.pill`) of a widget with a window, as text. The runtime reads it from memory. */
  chip?: string
  /**
   * skins.old_pages: true when the live page of an agent widget comes from an older shell of the app, a stale page. The
   * row shows Reload, which builds the page again.
   */
  stalePage?: true
}

/** JSON data of another widget. Its type is not known here, and the result check of `main` does not look into it (`contract.returns`). */
type JsonData = object | string | number | boolean | null

/**
 * The detail view of one widget (`main_widget.refresh.tiles`): the answer of the query `widget`. A field that needs a
 * live widget is absent when it is not live.
 */
export interface MainWidgetDetail {
  slug: string
  /** The component set of the program. Live widgets only. */
  catalog?: string
  /** The stored state and its rev. Absent when storage has no state for the slug. */
  state?: { rev: number, data: JsonData }
  /** The stored program rev. The query `program` gives the text. Absent when storage has no program. */
  program?: { rev: number }
  /** The actions with their kind, args JSON Schema, and timeout. Live widgets only. The tab does not show `returns`. */
  actions?: (Omit<WidgetActionDescription, 'args' | 'returns'> & { args: JsonData })[]
  /** The folder that an agent widget was installed from (`modes.source`). */
  source?: string
  /** The plugin rows of the widget. An agent widget can have two during a replace (`widget_fv.replace`). */
  rows: MainWidgetRow[]
  /** dock.look.record: the icon and the colour, as in the query `widgets`. */
  look: WidgetLook
}

/**
 * One Loader entry of widget code, read from the Loader with no package metadata (`main_widget.refresh.rows`). It has
 * the fields of `PluginInfo` of the plugin manager that the Widgets tab uses.
 */
interface WidgetPluginRow {
  entryId: PluginEntryId
  moduleName: string
  enabled: boolean
  /** The phase of the fiber, or null when the entry has no fiber: it is off, or it waits for a service. */
  fiberPhase: 'pending' | 'loading' | 'active' | 'failed' | 'unloading' | null
  /** The error of a failed fiber. */
  diagnostic?: string
}

/** The phase of each Cordis fiber state, as `readPluginInventory` of DSH names it. A disposed fiber has none. */
const FIBER_PHASES: readonly WidgetPluginRow['fiberPhase'][] = ['pending', 'loading', 'active', 'failed', null, 'unloading']

const slugInput = z.object({ slug: z.string() })
const layerInput = z.object({ slug: z.string(), layer: z.enum(['top', 'normal']) })
const lockInput = z.object({ slug: z.string(), locked: z.boolean() })
/** The args of `setLook`: the runtime checks `icon` and `color` and refuses a bad value with `bad-look` (`dock.errors`). */
const lookInput = z.object({ slug: z.string(), icon: z.unknown().optional(), color: z.unknown().optional() })
const modeInput = z.object({ mode: z.string(), on: z.boolean() })
const loginItemInput = z.object({ open: z.boolean() })
const kitAddInput = z.object({ spec: z.string() })
const kitRemoveInput = z.object({ name: z.string() })
const refuseBuildsInput = z.object({ names: z.array(z.string()) })
/** kit_matching S10: the input of `setKitMatching`. A call gives at least one switch; the first change writes both keys. */
const kitMatchingInput = z.object({ askFirst: z.boolean().optional(), scanAtInstall: z.boolean().optional() })
  .refine((change) => change.askFirst !== undefined || change.scanAtInstall !== undefined, { message: 'give askFirst, scanAtInstall, or both' })
/** skins.switch: the input of `setSkin`. `mcpSettings` refuses a value that is not a skin mode. */
const skinInput = z.object({ mode: z.string() })
const connectInput = z.object({ app: z.enum(CHAT_APP_IDS) })
const customAddInput = z.object({ name: z.string().max(CUSTOM_NAME_MAX) })

export type { AdapterCheck, ConnectAppRow, ConnectChange, ConnectKind, ConnectResult } from './connect/actions.ts'
export type { CustomAgentRow, CustomAgentsPart } from './connect/custom.ts'
export type { AdapterCheckCode, AdapterCheckResult } from './connect/check.ts'
export type { FirstRunAnswer, FirstRunRecord } from './first-run.ts'

/** The status of the login item that macOS gives (`main_widget.settings`). Same values as `apps/desktop/src/berberine-login-item.ts`. */
export type LoginItemStatus = 'enabled' | 'requires-approval' | 'not-registered' | 'not-found'

/**
 * The launch-at-login switch as Electron main reads it back. Same shape as `apps/desktop/src/berberine-login-item.ts`.
 * `settable` is false in a dev run and on a platform with no login item: the switch is then off and disabled, and
 * `blocked` tells why. `status` is absent when macOS gives none.
 */
const loginItemSchema = z.object({
  settable: z.boolean(),
  blocked: z.enum(['dev-run', 'platform']).optional(),
  openAtLogin: z.boolean(),
  status: z.enum(['enabled', 'requires-approval', 'not-registered', 'not-found']).optional(),
})
export type LoginItemSetting = z.infer<typeof loginItemSchema>

/** The code of a refusal of Electron main for the login item. */
type LoginItemRefusal = 'dev-run' | 'platform' | 'login-item-failed'

/** The answer of Electron main, parsed at this boundary. */
const loginItemAnswerSchema = z.union([
  z.object({ ok: z.literal(true), item: loginItemSchema }),
  z.object({ ok: z.literal(false), code: z.enum(['dev-run', 'platform', 'login-item-failed']), message: z.string() }),
])
type LoginItemAnswer = z.infer<typeof loginItemAnswerSchema> | { ok: false, code: 'unavailable', message: string }

/** The IPC message of the login item between the host and Electron main, with the same `callId` in the answer. */
const LOGIN_ITEM_MESSAGE = 'berberine-login-item'
/**
 * The time limit of the actions `settings` and `setLoginItem`. It is the default action limit of the runtime, written
 * here so that {@link LOGIN_ITEM_LIMIT_MS} stays below it.
 */
const SETTINGS_TIMEOUT_MS = 5_000
/**
 * Electron main answers at once; it reads the status with one synchronous call. The wait ends well before
 * {@link SETTINGS_TIMEOUT_MS} (login_limit_equals_action_limit): when Electron main does not answer, the query
 * `settings` still gives the modes and the port with the login item as unknown, and `setLoginItem` gives
 * `login-item-failed`, not a `timeout` of the whole action.
 */
const LOGIN_ITEM_LIMIT_MS = 2_000

/**
 * Ask Electron main for the login item: read it (`open` null), or set it and read it back. A host with no IPC channel,
 * such as a CLI host, has no Electron main and no login item.
 */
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

/**
 * The part `kit` of the query `settings` (`kit.pane.actions`): the snapshot of the kit, and the refuse list as an answer
 * of its own. The refuse list refuses with no `mcpSettings` or with a settings file that does not parse, and the rest
 * of the part still shows.
 */
export type MainKit = KitState & { refuseBuilds: MainAnswer<RefuseBuildsSetting> }

/** The answer of the query `settings`: one part for each section of the Settings tab that the host fills. */
export interface MainSettings {
  modes: MainAnswer<ModeSettings>
  /** kit_matching S10: the switches `askFirst` and `scanAtInstall`. `set` is false while the settings file has neither key. */
  kitMatching: MainAnswer<KitMatchingSetting>
  /** A refusal with the code `unavailable` when the host has no service `kit`: the section shows only its message. */
  kit: MainAnswer<MainKit>
  port: MainAnswer<PortSetting>
  loginItem: MainAnswer<LoginItemSetting>
  shortcuts: MainAnswer<ShortcutsState>
  /** skins.switch: the skin setting of the section Appearance. */
  skin: MainAnswer<{ mode: string }>
}

/**
 * The code of a refusal of an action of `main`. The codes of the installer come from the remove path of `widget_remove`.
 * `kit-busy` and the codes of the kit come from `kitAdd` and `kitRemove`. `connect-busy` comes from `connectApp` and
 * `disconnectApp`; the error of a change that started goes to the field `change` of `connectApps`.
 */
export type MainRefusalCode = 'unknown-widget' | 'built-in' | 'no-row' | 'no-window' | 'unavailable' | 'change-failed' | 'bad-look' | CreationErrorCode
  | SetModeRefusal | 'bad-skin' | LoginItemRefusal | KitErrorCode | 'kit-busy' | SetRefuseBuildsRefusal | 'connect-busy' | ShortcutRefusal | CustomAgentRefusal | FirstRunRefusal

/** A refusal of an action of `main`: the result of the action, so that the page routes by `code`, not by the message. */
export interface MainRefusal {
  ok: false
  code: MainRefusalCode
  message: string
  /** The diagnostics of the plugin manager or of the installer, for example the output of pnpm. */
  diagnostics?: string[]
  /** What the operator can do next, from the installer. */
  nextStep?: string
}

/** The answer of an action that can refuse. */
export type MainAnswer<T> = ({ ok: true } & T) | MainRefusal

/** Carries a refusal from the body of an action to {@link answer}. */
class Refused extends Error {
  constructor(readonly refusal: MainRefusal) {
    super(refusal.message)
    this.name = 'MainRefused'
  }
}

function refuse(code: MainRefusalCode, message: string, extra: { diagnostics?: string[], nextStep?: string } = {}): never {
  throw new Refused({ ok: false, code, message, ...extra })
}

/** Run the body of an action. A refusal becomes the result. Any other error is a defect and stays an error. */
async function answer<T extends object>(body: () => Promise<T> | T): Promise<MainAnswer<T>> {
  try {
    return { ok: true, ...(await body()) }
  } catch (error) {
    if (error instanceof Refused) return error.refusal
    throw error
  }
}

/** The fields of a `CreationError` of `@berberine/mcp`, read by shape: this package imports only its types. */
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

/** The code and the message of a `KitError` of `@berberine/kit`, read by shape: this package imports only its types. */
function kitError(error: unknown): { code: KitErrorCode, message: string } | undefined {
  if (!(error instanceof Error) || error.name !== 'KitError') return undefined
  const { code } = error as Error & { code?: unknown }
  if (typeof code !== 'string' || !KIT_ERROR_CODES.has(code)) return undefined
  return { code: code as KitErrorCode, message: error.message }
}

/** The fields `look`, `windowData`, and `chip` of a row, from the window data of its slug. Only a live or failed widget has a window. */
function windowFields(data: WindowData, windowed: boolean, chip: string | undefined): Pick<MainWidget, 'look' | 'windowData' | 'chip'> {
  if (!windowed) return { look: data.look }
  return { look: data.look, windowData: data, ...(chip === undefined ? {} : { chip }) }
}

/** The code of a `WindowError` of `@berberine/widgets`, read by shape: this package imports only its types. */
function windowErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error) || error.name !== 'WindowError') return undefined
  const { code } = error as Error & { code?: unknown }
  return typeof code === 'string' ? code : undefined
}

/** dock.look.panel: one change of the look of `slug` by the operator, or `{ reset: true }` for Reset, through `store`: `setLook` of the install records as host code. */
async function changeLook(slug: string, change: Record<string, unknown>, store: (slug: string, change: Record<string, unknown>) => Promise<WidgetLook>): Promise<{ slug: string, look: WidgetLook }> {
  if (slug === widgetSlugs[0]) refuse('unknown-widget', 'the main widget has no look of its own; its icon is the menu bar icon')
  try {
    return { slug, look: await store(slug, change) }
  } catch (error) {
    const code = windowErrorCode(error)
    if (code !== 'bad-request' && code !== 'unknown-widget') throw error
    return refuse(code === 'bad-request' ? 'bad-look' : code, (error as Error).message)
  }
}

/** A change of the kit for people: `add date-fns@^4` or `remove date-fns`. */
const changeText = (target: KitChangeTarget): string => target.kind === 'add' ? `add ${target.spec}` : `remove ${target.name}`

/** The slug that the row id of the entry `entryId` names, or undefined for a row that is not widget code. */
function slugOfEntry(entryId: string): string | undefined {
  return WIDGET_ROW.exec(entryId.slice(entryId.lastIndexOf(':') + 1))?.[1]
}

function rowOf(info: WidgetPluginRow): MainWidgetRow {
  return { id: info.entryId.slice(info.entryId.lastIndexOf(':') + 1), entryId: info.entryId, name: info.moduleName, enabled: info.enabled }
}

/** A test hook of `tools/widgets-watchdog.mjs` (the case `main-loop`): the query `widgets` holds the event loop this long in its own code. */
const TEST_MAIN_STALL_ENV = 'BERBERINE_TEST_MAIN_STALL_MS'

/** The answer of Electron main for the login item as a result: a refusal keeps its code. */
function loginItemResult(reply: LoginItemAnswer): MainAnswer<LoginItemSetting> {
  return reply.ok ? { ok: true, ...reply.item } : { ok: false, code: reply.code, message: reply.message }
}

/** The shortcuts that Electron main gives as a result: a refusal keeps its code. */
function shortcutsResult(reply: ShortcutsAnswer): MainAnswer<ShortcutsState> {
  return reply.ok ? { ok: true, ...reply.state } : { ok: false, code: reply.code, message: reply.message }
}

/**
 * One change of the section Shortcuts through Electron main (`window_manager.shortcuts.change`). Electron main checks
 * each key, so a refusal keeps its code.
 * @param calls - the id counter of the shortcut requests of this `apply`.
 */
async function changeShortcut(calls: { id: number }, request: ShortcutsOp): Promise<{ state: ShortcutsState }> {
  const reply = await askShortcuts(calls, request)
  if (!reply.ok) return refuse(reply.code, reply.message)
  return { state: reply.state }
}

export function apply(ctx: Context): void {
  const records = ctx.widgetRecords
  /**
   * as_host_covers_main_handlers: a call to a service of the host (the plugin manager, the installer, the install
   * records, the MCP settings) runs as host code, outside the watchdog slot of this widget. Each other line of an action
   * runs in its call, so a loop there is blamed on `main` within 2 s (decision `widget.watchdog_rule`).
   */
  const host = <T>(fn: () => T): T => records.asHost(fn)
  const testStallMs = Math.max(0, Number(process.env[TEST_MAIN_STALL_ENV] ?? 0) || 0)
  function testStall(): void {
    for (const end = Date.now() + testStallMs; Date.now() < end;) {
      // A busy loop in the code of main: the watchdog sees no heartbeat for this time.
    }
  }

  /**
   * main_widget.refresh.rows: the plugin rows of widget code, or none when the host has no plugin manager. It reads the
   * Loader entries as `readPluginInventory` of DSH does, but only the entries of widget rows, and no package metadata:
   * `listPlugins()` reads the metadata of each of about 230 rows, and the tab shows none of it.
   */
  async function widgetRows(): Promise<WidgetPluginRow[]> {
    const loader = ctx.get('loader')
    if (ctx.get('pluginManager') === undefined || loader === undefined) return []
    const out: WidgetPluginRow[] = []
    for (const entry of host(() => [...loader.entries()])) {
      if (entry.options.group || slugOfEntry(entry.id) === undefined) continue
      const fiber = entry.fiber
      const fiberPhase = fiber === undefined ? null : FIBER_PHASES[fiber.state] ?? null
      let diagnostic: string | undefined
      if (fiber !== undefined && fiberPhase === 'failed') {
        try {
          await host(() => fiber.await())
        } catch (error) {
          diagnostic = error instanceof Error ? error.message : String(error)
        }
      }
      out.push({ entryId: entry.id as PluginEntryId, moduleName: entry.options.name, enabled: !entry.disabled, fiberPhase, ...(diagnostic === undefined ? {} : { diagnostic }) })
    }
    return out
  }

  /** The rows of `slug`: the rows that registered it, and the rows whose row id names it. */
  function rowsOfSlug(slug: string, rows: WidgetPluginRow[]): WidgetPluginRow[] {
    const registered = new Set(Object.values(host(() => records.rowsOf(slug))))
    return rows.filter((info) => registered.has(info.entryId) || slugOfEntry(info.entryId) === slug)
  }

  /** The description of the live widget `slug`, or undefined when it ended after `list()`. */
  function describeLive(slug: string): WidgetDescription | undefined {
    try {
      return ctx.widgets.describe(slug)
    } catch (error) {
      if ((error as { code?: unknown }).code === 'unknown-widget') return undefined
      throw error
    }
  }

  /**
   * fanout_query_blocks_writes: the plugin rows and the source folders of the widgets, cached, so the queries `widgets`
   * and `widget`, which run after each change of a widget, do not read the Loader and the profile each time. A change of the plugin manager or of a fiber state drops the cache, and so does a new set of
   * listed slugs. A state write changes none of these.
   */
  let plugins: { key: string, value: Promise<{ rows: WidgetPluginRow[], sources: Map<string, string> }> } | undefined
  const forget = (): void => { plugins = undefined }
  ctx.on('plugin-manager/changed', forget)
  ctx.on('internal/status', forget)

  function pluginSnapshot(listed: readonly string[]): Promise<{ rows: WidgetPluginRow[], sources: Map<string, string> }> {
    const key = [...listed].sort().join('\n')
    if (plugins?.key === key) return plugins.value
    const value = (async () => {
      const rows = await widgetRows()
      const slugs = new Set([...listed, ...rows.flatMap((info) => slugOfEntry(info.entryId) ?? [])])
      const installer = ctx.get('widgetInstaller')
      // widgets_query_cost: one read of the profile manifest for each snapshot, not one for each slug.
      const sources = installer === undefined ? new Map<string, string>() : await host(() => installer.sources([...slugs]))
      return { rows, sources }
    })()
    const entry = { key, value }
    plugins = entry
    // A failed read is not kept: the next query reads again.
    value.catch(() => { if (plugins === entry) plugins = undefined })
    return value
  }

  /** The widgets of the tab: the listed slugs and the slugs of the widget rows, with no `main`. */
  async function tabWidgets(): Promise<{ listed: Map<string, WidgetSummary>, rows: WidgetPluginRow[], sources: Map<string, string>, slugs: string[] }> {
    const listed = new Map(ctx.widgets.list().map((summary) => [summary.slug, summary]))
    const { rows, sources } = await pluginSnapshot([...listed.keys()])
    const slugs = new Set([...listed.keys(), ...rows.flatMap((info) => slugOfEntry(info.entryId) ?? [])])
    slugs.delete(widgetSlugs[0])
    return { listed, rows, sources, slugs: [...slugs].sort() }
  }

  /** main_widget.refresh.tiles: the fields of the list. They need no storage read and no description of the widget. */
  async function describeAll(): Promise<MainWidget[]> {
    const { listed, rows, sources, slugs } = await tabWidgets()
    // skins.old_pages: the page link and the record of each agent widget, read at each query, so a reload shows at once.
    // They are two small files of the slug folder: no package metadata, no plugin list, and no bundle list.
    const installer = ctx.get('widgetInstaller')
    const stale = installer === undefined ? new Set<string>() : await host(() => installer.stalePages([...sources.keys()]))
    return slugs.map((slug): MainWidget => {
      const summary = listed.get(slug)
      const own = rowsOfSlug(slug, rows)
      const turnedOff = own.length > 0 && own.every((info) => !info.enabled)
      let status: MainWidgetStatus
      if (summary?.off !== undefined) status = { kind: 'safe-mode', message: summary.off.message }
      else if (summary?.failed !== undefined) status = { kind: 'failed', reason: summary.failed }
      else if (summary !== undefined) status = { kind: 'live' }
      else if (turnedOff) status = { kind: 'turned-off' }
      else {
        // A row that is on and has no entry: its plugin body failed, or it waits for a service.
        const on = own.filter((info) => info.enabled)
        status = { kind: 'failed', reason: on.map((info) => info.diagnostic ?? `the row ${rowOf(info).id} is ${info.fiberPhase ?? 'not running'} and did not register ${slug}`).join('; ') }
      }
      return {
        slug,
        ...(summary === undefined ? {} : { title: summary.title }),
        status,
        agent: sources.has(slug) || own.some((info) => AGENT_ROW.test(rowOf(info).id)),
        ...(turnedOff ? { turnedOff: true as const } : {}),
        // The events route lists each entry of the runtime, also a failed one, so Electron main has its window. The runtime
        // reads the window data from memory at each query, so no cache can keep an old value.
        ...windowFields(host(() => records.windowData(slug)), summary !== undefined && summary.off === undefined, host(() => records.windowChip(slug)).value),
        ...(stale.has(slug) ? { stalePage: true as const } : {}),
      }
    })
  }

  /**
   * main_widget.refresh.tiles: the fields of the detail view of `slug`. It refuses `main` and a slug that the tab does not
   * list with `unknown-widget`.
   */
  async function describeOne(slug: string): Promise<MainWidgetDetail> {
    const { listed, rows, sources, slugs } = await tabWidgets()
    if (!slugs.includes(slug)) return refuse('unknown-widget', `the Widgets tab lists no widget ${JSON.stringify(slug)}`)
    const summary = listed.get(slug)
    const live = summary !== undefined && summary.off === undefined && summary.failed === undefined ? describeLive(slug) : undefined
    const source = sources.get(slug)
    const [state, program] = await host(() => Promise.all([records.stateRecord(slug), records.programRecord(slug)]))
    return {
      slug,
      ...(live?.catalog === undefined ? {} : { catalog: live.catalog }),
      ...(state === undefined ? {} : { state: { rev: state.rev, data: state.data as JsonData } }),
      ...(program === undefined ? {} : { program: { rev: program.rev } }),
      ...(live === undefined ? {} : { actions: live.actions.map(({ returns: _returns, args, ...action }) => ({ ...action, args: args as JsonData })) }),
      ...(source === undefined ? {} : { source }),
      rows: rowsOfSlug(slug, rows).map(rowOf),
      look: host(() => records.windowData(slug)).look,
    }
  }

  /**
   * Set each row of `slug` that is not `enabled` to `enabled` with the plugin manager. With the installer, the change runs
   * in its queue, and the installer keeps the choice: a later install or reload of the slug keeps a Turn off.
   */
  async function setEnabled(slug: string, enabled: boolean): Promise<{ slug: string, rows: { id: string, application: ChangeResult['application'] }[] }> {
    if (slug === widgetSlugs[0]) refuse('unknown-widget', 'the main widget can not turn itself off or on')
    const manager = ctx.get('pluginManager')
    if (manager === undefined) return refuse('unavailable', 'this host has no plugin manager')
    // The rows are read in the queue, after each install or replace before this change.
    const change = async (): Promise<{ id: string, application: ChangeResult['application'] }[]> => {
      const targets = rowsOfSlug(slug, await widgetRows()).filter((info) => info.enabled !== enabled)
      // A refusal inside the change: the installer stores nothing for it.
      if (targets.length === 0) refuse('no-row', `no plugin row of ${slug} is ${enabled ? 'off' : 'on'}`)
      const changed: { id: string, application: ChangeResult['application'] }[] = []
      for (const info of targets) {
        const result = await host(() => manager.setPluginEnabled(info.entryId, enabled))
        if (result.application !== 'applied') {
          const done = changed.length === 0 ? '' : `; ${changed.map((item) => item.id).join(', ')} changed`
          refuse('change-failed', `the plugin manager did not turn ${rowOf(info).id} ${enabled ? 'on' : 'off'}: ${result.application}${done}`, {
            diagnostics: result.error === undefined ? [] : [JSON.stringify(result.error)],
          })
        }
        changed.push({ id: rowOf(info).id, application: result.application })
      }
      return changed
    }
    const installer = ctx.get('widgetInstaller')
    const changed = installer === undefined ? await change() : await host(() => installer.turn(slug, !enabled, change))
    return { slug, rows: changed }
  }

  async function remove(slug: string): Promise<{ slug: string, application: ChangeResult['application'] }> {
    if (slug === widgetSlugs[0] || await host(() => records.builtInSlug(slug))) refuse('built-in', `${slug} is a built-in widget; only an agent widget can be removed`)
    const installer = ctx.get('widgetInstaller')
    if (installer === undefined) refuse('unavailable', 'this host has no widget installer')
    try {
      return await host(() => installer.remove(slug))
    } catch (error) {
      // An expected failure of the installer keeps its code, diagnostics, and next step (`widget_remove` gives the same).
      const failed = creationError(error)
      if (failed === undefined) throw error
      return refuse(failed.code, failed.message, { diagnostics: failed.diagnostics, ...(failed.nextStep === undefined ? {} : { nextStep: failed.nextStep }) })
    }
  }

  /**
   * window_manager.one_state: put the widget window of `slug` on screen. With `front` (main_widget.widgets.list), it then
   * asks Electron main to bring the window to the front with focus. A `front` of a window that is on screen changes no
   * window data, so it stores no choice.
   */
  async function openWindow(slug: string, front: boolean): Promise<{ slug: string, windowData: WindowData, front?: boolean }> {
    const windowData = host(() => records.windowData(slug))
    const onScreen = !windowData.minimised && slug !== widgetSlugs[0] && ctx.widgets.list().some((item) => item.slug === slug && item.off === undefined)
    const opened = front && onScreen ? { slug, windowData } : await changeWindow(slug, { minimised: false })
    return front ? { ...opened, front: await askFront(frontCalls, slug) } : opened
  }

  /**
   * window_manager.panel: one operator choice of the state, the layer, the lock, or the position of the window of `slug`.
   * The runtime stores it through the write of the route `POST /api/widget-windows/<slug>`, so the choice goes into
   * `chosen`, as a choice on the bar does. Electron main obeys the `window` frame, and the page of main gets a `data`
   * frame, so the row and the window change at once.
   */
  async function changeWindow(slug: string, change: WindowChange): Promise<{ slug: string, windowData: WindowData }> {
    if (slug === widgetSlugs[0]) refuse('unknown-widget', 'the main widget has no widget window; the panel is its only window')
    try {
      return { slug, windowData: await host(() => records.setWindow(slug, change)) }
    } catch (error) {
      if (windowErrorCode(error) !== 'no-window') throw error
      return refuse('no-window', `${slug} has no widget window: it is not live, it is turned off, or safe mode keeps it off`)
    }
  }

  /** The ids of the login-item calls to Electron main. */
  const loginCalls = { id: 1 }
  /** The ids of the quit calls to Electron main. */
  const quitCalls = { id: 1 }
  const shortcutCalls = { id: 1 }
  const skinCalls = { id: 1 }
  /** The ids of the front calls to Electron main (`main_widget.widgets.list`). */
  const frontCalls = { id: 1 }

  /**
   * main_widget.widgets: reload the agent widget `slug` through the installer, the same call as `widget_reload`. A
   * built-in widget and a slug with no agent bundle refuse with the code of the installer.
   */
  async function reloadWidget(slug: string): Promise<{ slug: string, application: string, warnings: string[] }> {
    if (slug === widgetSlugs[0]) refuse('unknown-widget', 'the main widget can not be reloaded')
    const installer = ctx.get('widgetInstaller')
    if (installer === undefined) refuse('unavailable', 'this host has no widget installer')
    try {
      const outcome = await host(() => installer.reload(slug))
      return { slug, application: outcome.application, warnings: [...outcome.warnings, ...(outcome.turnedOff === undefined ? [] : [outcome.turnedOff.message])] }
    } catch (error) {
      // An expected failure of the installer keeps its code, diagnostics, and next step (`widget_reload` gives the same).
      const failed = creationError(error)
      if (failed === undefined) throw error
      return refuse(failed.code, failed.message, { diagnostics: failed.diagnostics, ...(failed.nextStep === undefined ? {} : { nextStep: failed.nextStep }) })
    }
  }

  /** main_widget.panel: ask Electron main to quit, with the confirmation of the menu item Quit of the menu bar icon. */
  async function quitApp(): Promise<{ requested: true }> {
    const reply = await askQuit(quitCalls)
    if (!reply.ok) return refuse(reply.code, reply.message)
    return { requested: true }
  }

  /** A refusal for a section of the Settings tab, for a host with no MCP row. */
  const noMcp = (): MainRefusal => ({ ok: false, code: 'unavailable', message: 'this host has no MCP server, so it has no MCP settings' })

  /** Each section of the Settings tab that the host fills. A section that fails gives its refusal; the others still show. */
  async function settingsAnswer(): Promise<MainSettings> {
    const mcp = ctx.get('mcpSettings')
    const [modes, kitMatching, kit, port, loginItem, shortcuts, skin] = await Promise.all([
      mcp === undefined ? noMcp() : host(() => mcp.modes()).then((value): MainAnswer<ModeSettings> => ({ ok: true, ...value })),
      mcp === undefined ? noMcp() : host(() => mcp.kitMatching()).then((value): MainAnswer<KitMatchingSetting> => ({ ok: true, ...value })),
      kitAnswer(),
      mcp === undefined ? noMcp() : host(() => mcp.port()).then((value): MainAnswer<PortSetting> => ({ ok: true, ...value })),
      askLoginItem(loginCalls, null).then(loginItemResult),
      askShortcuts(shortcutCalls, { op: 'get' }).then(shortcutsResult),
      mcp === undefined ? noMcp() : host(() => mcp.skin()),
    ])
    return { modes, kitMatching, kit, port, loginItem, shortcuts, skin }
  }

  /** The kit section for a host with no service `kit` (`kit.pane.actions`), as {@link noMcp} for the MCP sections. */
  const noKit = (): MainRefusal => ({ ok: false, code: 'unavailable', message: 'this host has no widget kit, so it has no kit section' })

  /**
   * kit.pane.actions: the part `kit`. It reads `snapshot()`, never `read()`: the kit start can wait up to 21 minutes for
   * the lock of another process, and a wait here would time out the whole query, with each other section.
   */
  async function kitAnswer(): Promise<MainAnswer<MainKit>> {
    const kit = ctx.get('kit')
    if (kit === undefined) return noKit()
    const mcp = ctx.get('mcpSettings')
    const [state, refuseBuilds] = await Promise.all([
      host(() => kit.snapshot()).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error })),
      mcp === undefined ? noMcp() : host(() => mcp.refuseBuilds()).then((result): MainAnswer<RefuseBuildsSetting> => result.ok ? { ok: true, ...result.setting } : result),
    ])
    // A kit folder that can not be read refuses this section only.
    if (!state.ok) return { ok: false, code: 'kit-unavailable', message: `the widget kit could not be read: ${state.error instanceof Error ? state.error.message : String(state.error)}` }
    return { ok: true, ...state.value, refuseBuilds }
  }

  /**
   * kit.pane.actions: start one change of the kit, and answer at once with the change. The action does not wait for
   * pnpm: the kit keeps the result in `last`, and the page reads it with the query `settings`. While the kit starts or
   * is unavailable, it refuses with `kit-unavailable`, and while a change runs, with `kit-busy`. A change that the kit
   * refuses before it starts, such as a core package, refuses with the code of the kit.
   */
  async function startKitChange(target: KitChangeTarget): Promise<{ started: KitChange }> {
    const kit = ctx.get('kit')
    if (kit === undefined) return refuse('kit-unavailable', noKit().message)
    const before = await host(() => kit.snapshot())
    if (before.status === 'starting') refuse('kit-unavailable', 'the widget kit starts now; try again when its status is ready')
    if (before.status === 'unavailable') refuse('kit-unavailable', `the widget kit is unavailable: ${before.reason ?? 'the host log names the reason'}`)
    if (before.change !== undefined) refuse('kit-busy', `the widget kit runs the change ${changeText(before.change)} now; try again when it ends`)
    const startedAt = Date.now()
    // The handlers go on the promise in the same turn: a refusal of the kit has already rejected it, and a rejection
    // with no handler ends the host. The end of a change that started goes to `last`, where the page reads it.
    const outcome = host(() => (target.kind === 'add' ? kit.add(target.spec) : kit.remove(target.name)).then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error }),
    ))
    // The kit takes a change before add or remove returns, and keeps it in `change` until it ends.
    const after = await host(() => kit.snapshot())
    if (after.change !== undefined) return { started: after.change }
    // The kit took no change, so it refused at once, or the change already ended: the promise has settled.
    const ended = await outcome
    if (ended.ok) return { started: { ...target, startedAt } }
    const failed = kitError(ended.error)
    if (failed !== undefined) return refuse(failed.code, failed.message)
    // A failure that is not a KitError is a defect: the call gives handler-error.
    throw ended.error instanceof Error ? ended.error : new Error(String(ended.error))
  }

  /** kit.pane.actions: write `kit.refuseBuilds` through `mcpSettings`, which keeps each other key of the settings file. */
  async function setRefuseBuilds(names: string[]): Promise<RefuseBuildsSetting> {
    const mcp = ctx.get('mcpSettings')
    if (mcp === undefined) return refuse('unavailable', noMcp().message)
    const result = await host(() => mcp.setRefuseBuilds(names))
    if (!result.ok) return refuse(result.code, result.message)
    return result.setting
  }

  /**
   * skins.switch: write `skin.mode` through `mcpSettings`, then tell Electron main, which sets the theme source. Each
   * open window follows with no reload. `applied` is false in a host with no Electron main, such as a CLI host.
   */
  async function setSkin(mode: string): Promise<{ mode: string, applied: boolean }> {
    const mcp = ctx.get('mcpSettings')
    if (mcp === undefined) return refuse('unavailable', noMcp().message)
    const result = await host(() => mcp.setSkin(mode))
    if (!result.ok) return refuse(result.code, result.message)
    return { mode: result.mode, applied: await askSkin(skinCalls, result.mode) }
  }

  /**
   * kit_matching S10: write the switches `kitMatching.askFirst` and `kitMatching.scanAtInstall` through `mcpSettings`,
   * the only writer. The first change writes both keys. A settings file that does not parse refuses with `settings-unreadable`
   * and stays as it was; the other controls of the tab still work. The next MCP tool call reads the change.
   */
  async function setKitMatching({ askFirst, scanAtInstall }: z.infer<typeof kitMatchingInput>): Promise<KitMatchingSetting> {
    const mcp = ctx.get('mcpSettings')
    if (mcp === undefined) return refuse('unavailable', noMcp().message)
    const result = await host(() => mcp.setKitMatching({ ...(askFirst === undefined ? {} : { askFirst }), ...(scanAtInstall === undefined ? {} : { scanAtInstall }) }))
    if (!result.ok) return refuse(result.code, result.message)
    return result.setting
  }

  /** Turn a gated mode on or off in the settings file. The next MCP tool call reads it. */
  async function setMode(mode: string, on: boolean): Promise<ModeSettings> {
    const mcp = ctx.get('mcpSettings')
    if (mcp === undefined) return refuse('unavailable', noMcp().message)
    const result = await host(() => mcp.setMode(mode, on))
    if (!result.ok) return refuse(result.code, result.message)
    return result.settings
  }

  /** connect.writers: one writer for each chat app, with the home folder, the app roots, and the `PATH` of the host. */
  const writers = connectWriters(hostConnectEnv())
  // rename.migration: once after a move of the default home, the entry of each chat app takes the new name.
  void migrateConnectEntries(hostConnectEnv(), resolveDshHome(), join(resolveDshHome(), 'berberine', RENAME_AGENTS_RECORD))
    .then((lines) => { for (const line of lines) ctx.logger.info(`widget-main: rename: ${line}`) })
    .catch((error: unknown) => { ctx.logger.warn('widget-main: rename: the entries of the chat apps were not moved', error) })
  /** The actions of the Connect tab (`connect.writers.actions`, `first_run.connect.check`). */
  const connect = connectActions({
    writers, adapterPath: () => adapterPath(resolveDshHome()), logger: ctx.logger, busy: (message) => refuse('connect-busy', message), refuse,
    customFile: () => join(resolveDshHome(), 'berberine', CUSTOM_AGENTS_RECORD),
    lastRequests: () => { const mcp = ctx.get('mcpSettings'); return mcp === undefined ? {} : host(() => mcp.lastRequests()) },
  })
  /** first_run.wizard.first_start: the record of the wizard, which only main writes. */
  const firstRun = firstRunActions(() => join(resolveDshHome(), 'berberine', FIRST_RUN_RECORD), refuse)

  /** Set the login item through Electron main, which reads its status back. A dev run refuses with `dev-run`. */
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
      { name: 'widget', kind: 'query', description: 'Give the details of one widget: its state, actions, window, and look.', args: slugInput, handler: ({ slug }) => answer(() => describeOne(slug)) },
      { name: 'settings', kind: 'query', description: 'Give what the Settings tab shows: the MCP modes, the port, the skin, the login item, and the widget kit.', timeoutMs: SETTINGS_TIMEOUT_MS, handler: settingsAnswer },
      { name: 'setMode', kind: 'mutation', description: 'Turn one MCP mode on or off.', args: modeInput, handler: ({ mode, on }) => answer(() => setMode(mode, on)) },
      { name: 'setKitMatching', kind: 'mutation', description: 'Change the settings of the kit matching.', args: kitMatchingInput, handler: (change) => answer(() => setKitMatching(change)) },
      { name: 'setSkin', kind: 'mutation', description: 'Set the skin of the app: system, light, or dark.', args: skinInput, timeoutMs: SETTINGS_TIMEOUT_MS, handler: ({ mode }) => answer(() => setSkin(mode)) },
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
      { name: 'firstRun', kind: 'query', description: 'Give the state of the first setup.', handler: () => firstRun.read() },
      { name: 'finishFirstRun', kind: 'mutation', description: 'Store how the first setup ended, and at which step.', args: firstRunInput, handler: ({ status, step }) => answer(() => firstRun.finish(status, step)) },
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
      { name: 'setLook', kind: 'mutation', description: 'Set the icon or the colour of a widget. This choice wins over the widget code.', args: lookInput, handler: ({ slug, ...change }) => answer(() => changeLook(slug, change, (s, c) => host(() => records.setLook(s, c)))) },
      { name: 'resetLook', kind: 'mutation', description: 'Set the icon and the colour of a widget back to those of the widget code.', args: slugInput, handler: ({ slug }) => answer(() => changeLook(slug, { reset: true }, (s, c) => host(() => records.setLook(s, c)))) },
      { name: 'turnOff', kind: 'mutation', description: 'Stop a widget and close its window. The widget and its state stay, and turnOn starts it again.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => setEnabled(slug, false)) },
      { name: 'turnOn', kind: 'mutation', description: 'Start a widget that turnOff stopped.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => setEnabled(slug, true)) },
      { name: 'remove', kind: 'mutation', description: 'Remove a widget and its window data. To stop it for a time, use turnOff.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => remove(slug)) },
      { name: 'reload', kind: 'mutation', description: 'Install a widget again from its source folder. Its state stays.', args: slugInput, timeoutMs: CHANGE_TIMEOUT_MS, handler: ({ slug }) => answer(() => reloadWidget(slug)) },
      { name: 'quit', kind: 'mutation', description: 'Quit the app.', timeoutMs: SETTINGS_TIMEOUT_MS, handler: () => answer(() => quitApp()) },
    ],
  })
}
