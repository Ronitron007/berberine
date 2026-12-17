/**
 * The MCP server for widgets (`widget_mvp.mcp`). One `webServer` prefix route owns `/mcp` and
 * `/mcp/token`. Each tool calls `ctx.widgets` in this process, so the action contract (queue,
 * timeout, `requestId`, change feed) stays in the runtime.
 *
 * The port file (`widget_phase2.mcp_port`) tells agents the listening port and a random server
 * nonce. The nonce never leaves the file: `POST /mcp/token { agent, challenge }` answers
 * `proof = HMAC-SHA256(nonce, challenge)`, so an agent that checks the proof refuses a server on
 * the port that is not this host (`standing.hard.port_squat`). See README.md.
 *
 * In the desktop app, Electron main owns the port and the port file (`safe_host.port`). Electron
 * main sets `BERBERINE_MCP_FORWARDED=1` for the host. The row then writes no port file. It sends
 * `{ port, nonce, secret }` to Electron main over IPC, and it refuses each request without the
 * secret in `x-berberine-forward`. A CLI host binds its port and writes the file itself.
 *
 * The tools are grouped in modes (spec `modes`). `berberine_modes` lists them, and the settings
 * file `$DSH_HOME/berberine/settings.json` can turn a gated mode off. The server reads that file
 * at each call of a tool that needs it, so an edit takes effect with no restart.
 *
 * The main widget is for the operator only (`main_widget.widget`): the tools treat the slug `main` as a slug that
 * does not exist. The row also provides the service `widgetInstaller`, the remove path of `widget_remove` for the main
 * widget, and the service `mcpSettings`, the modes, the port, and the refuse list of the kit for its Settings tab
 * (`main_widget.settings`, `kit.pane`).
 * @module @berberine/mcp
 */
import { execFile } from 'node:child_process'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname } from 'node:path'
import { promisify } from 'node:util'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import type {} from '@deepseek-ai/dsh-app-boot'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-plugin-manager'
import type {} from '@berberine/kit'
import type { WidgetErrorCode, WindowErrorCode } from '@berberine/widgets'
import { localhostHostValidation, toNodeHandler } from '@modelcontextprotocol/node'
import type { NodeIncomingMessageLike } from '@modelcontextprotocol/node'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import type { CallToolResult, ServerContext, StandardSchemaWithJSON } from '@modelcontextprotocol/server'
import validatePackageName from 'validate-npm-package-name'
import { z } from 'zod'
import { CreationError, pageTemplateFiles, seedRoot, templateFiles, widgetTypesText, WidgetInstaller } from './creation.ts'
import { hold, ServerStoppedError } from './hold.ts'
import { awaitMatcher, firstDeadSlug } from './await-filter.ts'
import { AgentsSeen } from './agents-seen.ts'
import { seedWidgets, type SeedOutcome } from './seed.ts'
import { appShellHash, stalePages } from './shell-hash.ts'
import type { CreationErrorCode, GateName, InstallOutcome, PageState } from './creation.ts'

export type { CreationErrorCode } from './creation.ts'
export { CHECK_AGENT } from './agents-seen.ts'
// The check tools/page-rebuild.mjs runs the page gates with no host (`kit.gates`).
export { runPageGates } from './page-gate.ts'
export { shellHash } from './shell-hash.ts'
export type { PageInput, PageKit, PageOutcome, RenderCheckRequest, RenderCheckResult } from './page-gate.ts'
// The check tools/mcp-hold.mjs runs the held-call helper with no host (`turn_delivery.hold`).
export { hold, ServerStoppedError } from './hold.ts'
export type { HoldEvent, HoldInput } from './hold.ts'
import { AWAIT_DEFAULT_MS, AWAIT_DESCRIPTION, AWAIT_MAX_MS, AWAIT_RESET_NEXT_STEP, AWAIT_TIMEOUT_NEXT_STEP, INTERACT_GUIDE, SERVER_INSTRUCTIONS } from './interact-guide.ts'
import { libraryGuide, PARTS_INPUT, shellFile } from './library-guide.ts'
import { readSkin, writeSkin, type SetSkinResult, type SkinResult } from './skin-setting.ts'
import { fenceCount, fenceFindings } from './page-gate.ts'
import type { RenderCheck, RenderCheckRequest, RenderCheckResult } from './page-gate.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** The remove path and the source lookup of the widget installer, for the main widget. It is there while the installer is. */
    widgetInstaller: WidgetInstallerService
    /** The settings of the MCP server for the Settings tab of the main widget. It is there while the MCP row is. */
    mcpSettings: McpSettingsService
  }
}

export const name = 'berberine-mcp'
export const inject = ['webServer', 'widgets', 'widgetRecords']

const TOKEN_BODY_LIMIT = 4_096
/** Electron main sets this in the host environment (`safe_host.port`). Same name as `apps/desktop/src/berberine-mcp-port.ts`. */
const FORWARDED_ENV = 'BERBERINE_MCP_FORWARDED'
/** The request header that carries the forward secret. Same name as `apps/desktop/src/berberine-mcp-port.ts`. */
const FORWARD_HEADER = 'x-berberine-forward'
const execFileAsync = promisify(execFile)
/** The token file keeps the newest agents up to this count; a new token drops the oldest (decision `widget.agent_identity`: tokens only name the caller). */
const MAX_AGENTS = 64
const LOOPBACK_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i
const LOOPBACK_V4 = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/
const AGENT_NAME = /^[\x20-\x7e]{1,64}$/
/** At least 16 random bytes as base64url (22 characters) or hex (32 characters). */
const CHALLENGE = /^[A-Za-z0-9_-]{22,256}$/
/** The slug pattern of the runtime (`berberine/widgets/src/index.ts`). */
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/
/**
 * The slug of the main widget, `MAIN_SLUG` of `@berberine/widgets`. Its actions change the settings and the other
 * widgets, so an agent never sees it (`main_widget.widget`).
 */
const MAIN_SLUG = 'main'

/** The error of the runtime for a slug that does not exist, with the same code and text. The tools give it for `main`. */
function unknownWidget(slug: string): Error & { code: 'unknown-widget' } {
  const error = Object.assign(new Error(`no widget ${JSON.stringify(slug)}`), { code: 'unknown-widget' as const })
  error.name = 'WidgetError'
  return error
}

/** The `no-window` error of the window data in the runtime (`window_manager.errors`), with the same code and text. */
function noWindow(slug: string): Error & { code: 'no-window' } {
  const error = Object.assign(new Error(`${JSON.stringify(slug)} has no widget window: it is not live, it is turned off, or safe mode keeps it off`), { code: 'no-window' as const })
  error.name = 'WindowError'
  return error
}

/** The error codes of `widget_screenshot` (`window_manager.errors`) that the runtime does not have, with the code of a host with no Electron main. */
type ScreenshotErrorCode = 'window-hidden' | 'window-loading' | 'capture-failed' | 'screenshot-unavailable'

/** An error code of a tool answer: a runtime code, or a code of this package. */
type ToolErrorCode = WidgetErrorCode | WindowErrorCode | CreationErrorCode | ScreenshotErrorCode | 'stale-cursor' | 'internal-error' | 'mode-off' | 'server-stopped'

/** What the agent does next, for each error code. */
const NEXT_STEP: Record<ToolErrorCode, string> = {
  'unknown-widget': 'Call widget_list and retry with an exact slug.',
  'unknown-action': 'Call widget_describe with this slug and retry with an exact action name.',
  'invalid-args': 'Fix args to match the action args schema from widget_describe, then retry.',
  'handler-error': 'The action threw and stored nothing. Do not retry unchanged. Tell the user the message.',
  'timeout': 'The action ran past its limit and stored nothing. A retry with the same requestId runs the action again. Read the state with widget_describe before you retry.',
  'timeout-after-write': 'The action ended, and its write was on the disk at its limit. The write landed at the rev in the error. A retry with the same requestId gives this answer again. Read the state with widget_describe before you start a new operation.',
  'busy': 'Other writes on this widget held the queue. This call did not run. Retry shortly.',
  'idempotency-conflict': 'This requestId was used for a different call. Use a new requestId for a new operation.',
  'conflict': 'The slug already has a live registration. Pick another slug.',
  'bad-request': 'Fix the request as the message says, then retry.',
  'safe-mode': 'The host runs in safe mode after repeated crashes, so this widget is off. Tell the user. Do not retry until the host restarts normally.',
  'widget-failed': 'The widget crashed the host and is quarantined. Do not retry. Change its files to bring it back, or tell the user the message.',
  'stale-cursor': 'The change feed was reset (a host restart or a gap). Call widget_list for the current state and use its cursor.',
  'internal-error': 'The host failed. Tell the user the message. Do not retry in a loop.',
  'server-stopped': 'The MCP server stopped or reloaded while it held this call. Call the same tool again with the same input.',
  'bad-source': 'Pass the absolute path of a folder that holds src/index.ts. widget_template gives the files.',
  'gate-failed': 'Fix the code at each diagnostic, then call widget_install again with the same folder. Nothing was installed.',
  'slug-taken': 'A built-in widget has this slug. Change the slug in ctx.widgets.register, then call widget_install again.',
  'slug-changed': 'widget_reload keeps the slug. Use widget_install to install a widget with a new slug.',
  'install-failed': 'Read the diagnostics. Fix the code and call widget_install again. If the diagnostics name the plugin manager or pnpm, tell the user.',
  'not-installed': 'Call widget_list. Only a widget that widget_install installed can be reloaded or removed.',
  'creation-unavailable': 'This host has no plugin manager, so it cannot install widgets. Tell the user.',
  'kit-unavailable': 'The widget kit is not ready, so a widget with page/ does not install now. Nothing was installed. Call widget_install again in a minute: another process can be changing the kit. If the answer stays kit-unavailable, tell the user the message: the host log names the reason. A widget folder with no page/ still installs.',
  'mode-off': 'This mode is off, and the call did nothing. Ask the user to turn the mode on: set the setting to true in the settings file. Do not change the file yourself. The next call reads the file again, with no restart.',
  'window-hidden': 'The window of this widget is hidden, so it has no image. When the user wants to see the widget, call window_set with shown true. Then call widget_screenshot again. Do not show a widget that the user hid only to take an image.',
  'screenshot-unavailable': 'This host has no desktop app (it is a CLI host), so it has no widget windows to capture. Tell the user. Do not retry.',
  'window-loading': 'The window of this widget is loading its page, or its page starts again after its renderer ended. Call widget_screenshot again in a few seconds. If the answer stays window-loading, tell the user.',
  'capture-failed': 'Electron main could not capture the page of this widget. The host did not fail. Call widget_screenshot again in a few seconds. If it fails again, tell the user the message.',
  'no-window': 'The widget has no window now: it is turned off, it was removed, or safe mode keeps it off. Tell the user: the berberine panel can turn it on. Do not retry in a loop.',
  'not-resizable': 'The window of this widget does not resize: window_get gives resizable false. The call changed no field. To change the other fields, call window_set again without width and height.',
  'window-locked': 'The window is locked, so it does not move. The call changed no field. To move it, call window_set with locked false first, then send x and y in a second call. The user set the lock when chosen of window_get names locked: unlock it only when the user wants the move. To change only the other fields, call window_set again without x and y.',
}

interface ToolError {
  code: ToolErrorCode
  message: string
  nextStep: string
  /** The state revision after the call, for `timeout-after-write`. */
  rev?: number
  /** The creation gate that refused the code. */
  gate?: GateName
  diagnostics?: string[]
  /** For `mode-off`: the mode that is off, its setting, and the settings file. */
  mode?: GatedMode
  setting?: string
  settingsFile?: string
}

interface ModeSpec {
  readonly name: string
  readonly goal: string
  /** The dotted key in the settings file that turns the mode off, or null when the mode is always on. */
  readonly setting: string | null
  readonly tools: readonly string[]
}

/**
 * The modes, in the order of `modes.list`. `kit` and `plugin` join this list when their stage ships.
 * `widget_list` and `widget_guide` are shared and belong to no mode. The mode `library` also gates `widget_install`
 * and `widget_reload` of a bundle with `page/` (`agent_library.guide.mode`). The mode `window` holds the tools of the
 * window data (`window_manager.tools`).
 */
const MODES = [
  { name: 'interact', goal: 'Use widgets that exist', setting: null, tools: ['widget_describe', 'widget_call', 'widget_changes', 'widget_await', 'widget_screenshot'] },
  { name: 'create', goal: 'Write, change, or remove a widget', setting: 'modes.create', tools: ['widget_template', 'widget_install', 'widget_reload', 'widget_remove'] },
  { name: 'library', goal: 'Write the page of a widget with components of the agent', setting: 'modes.library', tools: ['library_template'] },
  { name: 'window', goal: 'Read and change the window of a widget: its layer, lock, position, size, shown state, and minimised state', setting: 'modes.window', tools: ['window_get', 'window_set'] },
] as const satisfies readonly ModeSpec[]
type Mode = (typeof MODES)[number]
type ModeName = Mode['name']
/** A mode that a setting can turn off (`modes.terms`). */
type GatedSpec = Extract<Mode, { setting: string }>
type GatedMode = GatedSpec['name']
const MODE_NAMES = MODES.map((mode) => mode.name) as [ModeName, ...ModeName[]]
/** The setting of each gated mode, from {@link MODES}. */
const SETTING_OF = Object.fromEntries(MODES.filter((mode): mode is GatedSpec => mode.setting !== null).map((mode) => [mode.name, mode.setting])) as Record<GatedMode, string>

/** The settings file (`modes.settings`). Other keys are for later stages; this stage ignores them. */
const settingsSchema = z.object({ modes: z.object({ create: z.boolean().optional(), library: z.boolean().optional(), window: z.boolean().optional() }).optional() })

/** The settings at one tool call. `error` is set when the file exists and does not parse; then each mode is on. */
interface Settings {
  on: Record<GatedMode, boolean>
  error?: string
}

/**
 * The settings file as it is now: the parsed JSON with each key that it has, or the reason that it can not be used.
 * A missing file is an empty object.
 */
type SettingsFile = { raw: Record<string, unknown>, settings: z.infer<typeof settingsSchema> } | { error: string }

/**
 * Read and check the settings file. The MCP tools and the Settings tab of the main widget read it here, so they can
 * not disagree about a file.
 */
async function loadSettingsFile(file: string): Promise<SettingsFile> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { raw: {}, settings: {} }
    return { error: `the settings file could not be read: ${error instanceof Error ? error.message : String(error)}` }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { error: `the settings file is not JSON: ${error instanceof Error ? error.message : String(error)}` }
  }
  const checked = settingsSchema.safeParse(parsed)
  if (!checked.success) return { error: `the settings file does not match { "modes": { "create": true, "library": true, "window": true } }: ${z.prettifyError(checked.error)}` }
  return { raw: parsed as Record<string, unknown>, settings: checked.data }
}

/**
 * The key `kit` of the settings file (`kit.settings`), with the parse of `settingsSchema` in `@berberine/kit`, which
 * reads `kit.refuseBuilds` at each change of the kit. Other keys belong to other readers, so the schema is not strict.
 */
const kitSettingsSchema = z.object({ kit: z.object({ refuseBuilds: z.array(z.string()).optional() }).optional() })

/**
 * kit.pane.actions: the reason that npm does not accept `name`, or undefined for a name that npm accepts. The refuse
 * list takes the names of old packages too, such as `JSONStream`: such a package can reach the kit as a dependency of
 * an extra, and the hook of the kit compares exact names (`kit.settings`).
 */
function badPackageName(name: string): string | undefined {
  const checked = validatePackageName(name)
  if (checked.validForNewPackages || checked.validForOldPackages) return undefined
  return checked.errors.join(', ')
}

/**
 * The settings file with its refuse list: the parsed JSON with each key that it has, and the names of
 * `kit.refuseBuilds`. The reason when the file does not parse, also when only its key `kit` does not match.
 */
async function loadRefuseBuilds(file: string): Promise<{ raw: Record<string, unknown>, names: string[] } | { error: string }> {
  const loaded = await loadSettingsFile(file)
  if ('error' in loaded) return loaded
  const checked = kitSettingsSchema.safeParse(loaded.raw)
  if (!checked.success) return { error: `the settings file does not match { "kit": { "refuseBuilds": ["<package name>"] } }: ${z.prettifyError(checked.error)}` }
  return { raw: loaded.raw, names: checked.data.kit?.refuseBuilds ?? [] }
}

/**
 * Read the settings file. A missing file or key means that each mode is on. A file that can not be read or parsed
 * also turns no mode off, so a broken file never locks the agent out; `berberine_modes` reports its error.
 */
async function readSettings(file: string): Promise<Settings> {
  const allOn: Settings['on'] = { create: true, library: true, window: true }
  const loaded = await loadSettingsFile(file)
  if ('error' in loaded) return { on: allOn, error: loaded.error }
  const modes = loaded.settings.modes
  return { on: { create: modes?.create ?? true, library: modes?.library ?? true, window: modes?.window ?? true } }
}

/** A call that a mode that is off refuses after it started, such as an install that found `page/` (`agent_library.guide.mode`). */
class ModeOffError extends Error {
  constructor(readonly mode: GatedMode) {
    super(`the mode ${mode} is off`)
    this.name = 'ModeOffError'
  }
}

/** The guide of the mode `window` (`window_manager.tools`): the window data, and the rule of the operator choices. */
const WINDOW_GUIDE = `# Changing widget windows

Each widget has one floating window. The user controls it on the window and in the berberine panel.

1. Call widget_list for the slugs. Call window_get with a slug. It gives the window data: shown, layer, locked, x and y, width and height, resizable, minimised, chosen, and look.
2. Call window_set with the slug and only the fields to change: layer, locked, x and y together, width and height together, shown, or minimised.
3. chosen names each field that the user set. You can change such a field too.
4. A value that you set is not a choice of the user, so its field leaves chosen. The user can change it later.
5. The layer "top" shows the window above each app window, on each desktop. The layer "normal" keeps the window on one desktop, and app windows can cover it.
6. A locked window does not move when the user drags it, and window_set of x and y gives window-locked. To move it, call window_set with locked false first, then send x and y in a second call. A lock does not stop a change of the size, of shown, or of minimised. A locked window still takes clicks.
7. x and y are the screen points of the top-left corner. A window with no x and y is at the default position.
8. width and height change only when resizable is true. Each one is a whole number of points from 80 to 4096. resizable comes from the field window of the widget definition, and it does not change after the first install.
9. minimised true puts the window in the dock. minimised false opens it at its last size and place, and it does not take the focus. A hidden window stays hidden when you change only minimised.
10. shown false hides the window, as Close does, and the widget still runs. shown true brings it back on screen with no focus, also out of the dock. With shown true and minimised true in one call, the widget shows only as its item in the dock. When the user asks to see or open a hidden widget, set shown true. The user hid it on purpose, so do not show it when nothing asks for it. shown is never in chosen. A widget that is turned off gives no-window: only the user can turn it on.
11. look is the icon and the colour of the widget: icon ({ lucide: "<name>" } or { glyph: "<text>" }), color ("#rrggbb"), and foreground, the colour of the icon. window_set does not change it. Set window.icon and window.color in the widget definition and install it again. When chosen has icon or color, the user chose them in the panel, and the definition does not change them.
12. attention true and attentionAt show that the widget asked for the eye of the user (w.attention()) while its window was minimised: its item in the dock has a dot. Only the widget code sets them. They go when the window opens or hides, also when you set minimised false.
`

/** The text of `widget_guide` before the OpenUI guide: the widget API (`widget_phase2.creation.tools`). */
const WIDGET_API_GUIDE = `# Writing a widget

A widget is one TypeScript bundle: src/index.ts. It exports name, inject = ['widgets', 'timer'], and apply(ctx).
apply calls ctx.widgets.register once. The definition has a slug, a title, a program, an initial state, and actions.
An action is a query (reads the state) or a mutation (writes with w.update). The window and the agent run the same actions.
A mutation stores its state one time, when its handler ends. In a mutation, w.update changes the state of the call, and w.state reads it. If the handler throws or runs past its limit, the call stores nothing. For slow work, commit a status in the action. Then do the work in ctx.timeout, and write the result with ctx.widgets.update.
To ask for the eye of the user, call w.attention() in a mutation, or ctx.widgets.attention(slug) in a timer. It acts only while the window is minimised: its item in the dock jiggles one time and keeps a dot until the window opens or hides. While the dot shows, a request within 10 s of the last one does nothing. A query can not ask. A state write never jiggles the item.

A widget can also have a page of its own, built from ready parts such as a list, a chat box, a code editor, and tabs. Call widget_guide with mode "library" for it.

Steps:
1. Call widget_template. Write its files into an empty folder. Change the slug, title, state, actions, and program.
2. Call widget_install with the absolute folder path. The gates compile, lint, type-check, and test-run the code.
3. Check the widget: widget_describe, then widget_call each action.
4. To change the code, edit the files and call widget_reload with the slug. widget_install of the same slug replaces it too.
5. widget_remove removes the bundle. The state stays.

Rules that the gates check:
- No raw setTimeout, setInterval, setImmediate, or queueMicrotask, also not as globalThis.setTimeout, window.setTimeout, or self.setTimeout. Use ctx.timeout and ctx.interval: they stop with the widget.
- Await each promise, or end it with .catch(). An unhandled rejection ends the host.
- No loop without an exit, such as while (true) with no break. A loop that blocks stops every widget.
- apply must not throw. Each action is called once with {} (an action whose args schema refuses {} is not called), then timers run for 1.5 s. The heap limit is 256 MB.
- Only zod and the types of berberine:widget can be imported. Node built-in modules are not in the types.
- The web globals are typed and work: fetch, Request, Response, Headers, URL, AbortController, TextEncoder, TextDecoder, and console. The code runs in the Node host, so window, document, and self do not exist at run time.

The types of the widget API (import type { WidgetContext } from 'berberine:widget'):

\`\`\`ts
TYPES
\`\`\`

# The program: OpenUI Lang

The program is the UI text of the widget. Query("<action>", args, default) runs a query action. Mutation("<action>", args) runs a mutation action.
`

/** The text of `widget_guide`: the widget API, then the OpenUI guide of the component set that the shell generated. */
async function guideText(): Promise<string> {
  const openui = await shellFile('guide.md')
  return WIDGET_API_GUIDE.replace('TYPES', (await widgetTypesText()).trim()) + openui
}

/** `epoch` names the host start that issued the token; rows of an earlier start (or with no epoch) are void. */
const tokenRowSchema = z.object({ agentId: z.string(), agent: z.string(), issuedAt: z.string(), epoch: z.string().optional() }).strict()
/** The token file: the SHA-256 hash of each bearer token to its row. The file never holds a token. */
const tokenFileSchema = z.record(z.string(), tokenRowSchema)
type TokenRow = z.infer<typeof tokenRowSchema>

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

/** True for an error of the widget runtime. The check is structural: the runtime class is not imported as a value. */
function isWidgetError(error: unknown): error is Error & { code: WidgetErrorCode, rev?: number | undefined } {
  if (!(error instanceof Error) || error.name !== 'WidgetError') return false
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' && Object.hasOwn(NEXT_STEP, code)
}

/** True for an error of a change of the window data in the runtime (`window_manager.errors`), with the check of {@link isWidgetError}. */
function isWindowError(error: unknown): error is Error & { code: WindowErrorCode } {
  if (!(error instanceof Error) || error.name !== 'WindowError') return false
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' && Object.hasOwn(NEXT_STEP, code)
}

/**
 * True for a `Host` header of `127.0.0.1`, `localhost`, or `[::1]`, each with an optional port.
 * It refuses any other text, such as userinfo (`evil.com@127.0.0.1`), which the SDK guard accepts.
 */
export function isLoopbackHost(host: string | undefined): boolean {
  return host !== undefined && LOOPBACK_HOST.test(host)
}

/** True for a loopback socket address: 127.0.0.0/8, `::1`, or 127.0.0.0/8 mapped into IPv6. */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (address === undefined) return false
  if (address === '::1') return true
  const v4 = address.toLowerCase().startsWith('::ffff:') ? address.slice(7) : address
  return LOOPBACK_V4.test(v4) && v4.split('.').every((part) => Number(part) <= 255)
}

/**
 * Wrap a zod schema so that the SDK advertises its JSON Schema but passes each input through.
 * The tool parses the input itself, so a bad input gets `invalid-args` with a `nextStep`, not
 * the SDK text error.
 */
function lenient(schema: z.ZodType): StandardSchemaWithJSON {
  const standard = schema['~standard'] as StandardSchemaWithJSON['~standard']
  return { '~standard': { ...standard, validate: (value: unknown) => ({ value }) } }
}

function toolOk(body: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(body) }], structuredContent: body }
}

function toolError(code: ToolErrorCode, message: string, extra: { rev?: number | undefined, gate?: GateName | undefined, diagnostics?: string[], nextStep?: string | undefined, mode?: GatedMode, setting?: string, settingsFile?: string } = {}): CallToolResult {
  const error: ToolError = { code, message, nextStep: extra.nextStep ?? NEXT_STEP[code] }
  if (extra.rev !== undefined) error.rev = extra.rev
  if (extra.gate !== undefined) error.gate = extra.gate
  if (extra.diagnostics !== undefined) error.diagnostics = extra.diagnostics
  if (extra.mode !== undefined) error.mode = extra.mode
  if (extra.setting !== undefined) error.setting = extra.setting
  if (extra.settingsFile !== undefined) error.settingsFile = extra.settingsFile
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error }) }], structuredContent: { error } }
}

/**
 * The answer of a held call that the stop of the MCP plugin ended (`turn_delivery.ends`): the tool error
 * `server-stopped` with the next step of the tool, else the entry of `NEXT_STEP`.
 */
export function serverStopped(error: ServerStoppedError): CallToolResult {
  return toolError('server-stopped', error.message, { nextStep: error.nextStep })
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

/** Read a small request body. Gives `undefined` when the body is larger than the limit. */
async function readSmallBody(req: IncomingMessage): Promise<string | undefined> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > TOKEN_BODY_LIMIT) return undefined
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export interface Config {
  /** The token file. Defaults to `$DSH_HOME/berberine/mcp-tokens.json`. */
  tokenFile?: string
  /** The port file `{ port, nonce, pid }` for agents. Defaults to `$DSH_HOME/berberine/mcp.json`. */
  portFile?: string
  /** The settings file of the modes (`modes.settings`). Defaults to `$DSH_HOME/berberine/settings.json`. */
  settingsFile?: string
  /** The last request time of each agent name (`first_run.connect.seen`). Defaults to `$DSH_HOME/berberine/agents-seen.json`. */
  seenFile?: string
  /**
   * Electron main forwards each request (`safe_host.port`). Defaults to `BERBERINE_MCP_FORWARDED=1`
   * with an IPC channel to the parent process.
   */
  forwarded?: boolean
}

/** The IPC message to Electron main: the route of this host start, or null when the row disposes. */
interface ForwardMessage {
  type: 'berberine-mcp'
  mcp: { port: number; nonce: string; secret: string } | null
}

/** The render check of a page asks Electron main and waits this long for the answer (`agent_library.build_gate.render`). */
const RENDER_CHECK_LIMIT_MS = 45_000

/** The IPC message to Electron main that asks for a render check, and the answer, with the same `checkId`. */
interface RenderCheckMessage {
  type: 'berberine-render-check'
  checkId: number
  check: RenderCheckRequest
}

/** Parse the answer of Electron main at the boundary. */
function renderAnswer(message: unknown, checkId: number): RenderCheckResult | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const value = message as { type?: unknown, checkId?: unknown, result?: unknown }
  if (value.type !== 'berberine-render-check' || value.checkId !== checkId || typeof value.result !== 'object' || value.result === null) return undefined
  const result = value.result as { ok?: unknown, diagnostics?: unknown, warnings?: unknown }
  const lines = (list: unknown): string[] | undefined => Array.isArray(list) && list.every((line) => typeof line === 'string') ? list : undefined
  const diagnostics = lines(result.diagnostics)
  const warnings = lines(result.warnings)
  if (typeof result.ok !== 'boolean' || diagnostics === undefined || warnings === undefined) return undefined
  return { ok: result.ok, diagnostics, warnings }
}

/**
 * The render check through Electron main over the IPC channel of the host (`agent_library.build_gate.render`).
 * Electron main loads the built page in a hidden window and answers with the result.
 */
function mainRenderCheck(): RenderCheck {
  let next = 1
  return (check) => new Promise<RenderCheckResult>((resolve, reject) => {
    if (!process.connected || process.send === undefined) {
      reject(new Error('the IPC channel to Electron main is closed'))
      return
    }
    const checkId = next++
    const listen = (message: unknown): void => {
      const result = renderAnswer(message, checkId)
      if (result === undefined) return
      done()
      resolve(result)
    }
    const timer = setTimeout(() => {
      done()
      reject(new Error(`Electron main did not answer in ${String(RENDER_CHECK_LIMIT_MS)} ms`))
    }, RENDER_CHECK_LIMIT_MS)
    function done(): void {
      clearTimeout(timer)
      process.off('message', listen)
    }
    process.on('message', listen)
    const message: RenderCheckMessage = { type: 'berberine-render-check', checkId, check }
    process.send(message, (error: Error | null) => {
      if (error === null) return
      done()
      reject(error)
    })
  })
}

/** The IPC message of `widget_screenshot` between the host and Electron main. Same name as `apps/desktop/src/berberine-screenshot.ts`. */
const SCREENSHOT_MESSAGE = 'berberine-screenshot'
/** Electron main ends its capture in 5 s. The wait here is longer, so the answer of Electron main comes first. */
const SCREENSHOT_LIMIT_MS = 10_000

/** The answer of Electron main: the PNG in base64 with its size in pixels, or a refusal. Same shape as `ScreenshotAnswer` of Electron main. */
const screenshotAnswerSchema = z.union([
  z.object({
    ok: z.literal(true), png: z.string().min(1), width: z.number().int().positive(), height: z.number().int().positive(),
    scaledFrom: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }).optional(),
  }),
  z.object({ ok: z.literal(false), code: z.enum(['no-window', 'window-hidden', 'window-loading', 'capture-failed']), message: z.string() }),
])
type ScreenshotAnswer = z.infer<typeof screenshotAnswerSchema>

/**
 * window_manager.tools: ask Electron main over the IPC channel of the host for the PNG of the page of the widget window
 * of a slug, as the render check asks. Electron main captures the page webContents only.
 * @returns the ask. It rejects when the IPC channel is closed, when Electron main does not answer in time, or when the
 *   answer has a shape that the host can not read.
 */
function mainScreenshot(): (slug: string) => Promise<ScreenshotAnswer> {
  let next = 1
  return (slug) => new Promise<ScreenshotAnswer>((resolve, reject) => {
    if (!process.connected || process.send === undefined) {
      reject(new Error('the IPC channel to Electron main is closed'))
      return
    }
    const callId = next++
    const listen = (message: unknown): void => {
      const value = message as { type?: unknown, callId?: unknown, answer?: unknown } | null
      if (typeof value !== 'object' || value === null || value.type !== SCREENSHOT_MESSAGE || value.callId !== callId) return
      done()
      const parsed = screenshotAnswerSchema.safeParse(value.answer)
      if (parsed.success) resolve(parsed.data)
      else reject(new Error(`Electron main gave a screenshot answer in a shape that the host can not read: ${z.prettifyError(parsed.error)}`))
    }
    const timer = setTimeout(() => {
      done()
      reject(new Error(`Electron main did not answer the screenshot of ${slug} in ${String(SCREENSHOT_LIMIT_MS)} ms`))
    }, SCREENSHOT_LIMIT_MS)
    function done(): void {
      clearTimeout(timer)
      process.off('message', listen)
    }
    process.on('message', listen)
    process.send({ type: SCREENSHOT_MESSAGE, callId, slug }, (error: Error | null) => {
      if (error === null) return
      done()
      reject(error)
    })
  })
}

/** The IPC message to Electron main with the page state of the widgets (`agent_library.serving.changes`). */
interface PagesMessage extends PageState {
  type: 'berberine-pages'
}

function sendToMain(message: ForwardMessage | PagesMessage): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!process.connected || process.send === undefined) { resolve(); return }
    process.send(message, (error: Error | null) => { if (error === null) resolve(); else reject(error) })
  })
}

/** True when `value` is the forward secret, in constant time. */
function sameSecret(value: string | string[] | undefined, secret: string): boolean {
  if (typeof value !== 'string') return false
  const got = Buffer.from(value)
  const want = Buffer.from(secret)
  return got.length === want.length && timingSafeEqual(got, want)
}

/** The port file: the port of the host web server, the nonce of this host start, the host process id, and its start time. */
export interface PortFile {
  port: number
  nonce: string
  pid: number
  /** The start of the host process in ms since the epoch, so a reused pid does not count as the owner. */
  started: number
}

/** How far the start time from `ps` may differ from the recorded one; `ps` gives whole seconds. */
const START_TOLERANCE_MS = 3_000

/** The proof of one token answer: HMAC-SHA256 with the nonce as key over the challenge, in hex. */
export function mcpProof(nonce: string, challenge: string): string {
  return createHmac('sha256', nonce).update(challenge).digest('hex')
}

/** True when process `pid` exists. EPERM means it exists under another user. */
function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** The start of process `pid` in ms since the epoch, from `ps -o etime=`; undefined when `ps` cannot tell. */
async function processStartMs(pid: number): Promise<number | undefined> {
  try {
    const { stdout } = await execFileAsync('ps', ['-o', 'etime=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' } })
    const match = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/.exec(stdout)
    if (match === null) return undefined
    const [, days = '0', hours = '0', minutes = '0', seconds = '0'] = match
    return Date.now() - (((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000
  } catch {
    // ps is missing or the process ended; the caller falls back to the pid check.
    return undefined
  }
}

/** True when the process of a port file is alive and is the same process: its start time matches. */
async function ownerAlive(pid: number, started: unknown): Promise<boolean> {
  if (!processAlive(pid)) return false
  if (typeof started !== 'number') return true
  const actual = await processStartMs(pid)
  // ps rounds the elapsed time down, so the actual start may look up to a second later.
  return actual === undefined || Math.abs(actual - started) <= START_TOLERANCE_MS
}

/** The live process that owns the port file, or `undefined` when no other live host owns it. */
async function otherOwner(portFile: string): Promise<number | undefined> {
  let current: Partial<PortFile> | null
  try {
    current = JSON.parse(await readFile(portFile, 'utf8')) as Partial<PortFile> | null
  } catch {
    // A missing or unreadable file has no owner; this host replaces it.
    return undefined
  }
  const pid = current?.pid
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid) return undefined
  return await ownerAlive(pid, current?.started) ? pid : undefined
}

/** Replace `path` in one rename with `text`, with mode 0600 in a folder of mode 0700. */
async function writeFileAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(temp, text, { mode: 0o600 })
  await chmod(temp, 0o600)
  await rename(temp, path)
}

/** Remove the port file when it still names `nonce`; a later host start may have replaced it. */
async function removePortFile(portFile: string, nonce: string): Promise<void> {
  let current: unknown
  try {
    current = JSON.parse(await readFile(portFile, 'utf8'))
  } catch {
    // A missing or unreadable file names no host; there is nothing of this host to remove.
    return
  }
  if ((current as Partial<PortFile> | null)?.nonce === nonce) await unlink(portFile)
}

/**
 * Load the token file.
 * @throws {Error} when the file exists but is not a valid token file. The plugin then does not
 * load, so no request runs against a token table that lost rows.
 */
async function loadTokens(tokenFile: string): Promise<Map<string, TokenRow>> {
  let text: string
  try {
    text = await readFile(tokenFile, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map()
    throw error
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (cause) {
    throw new Error(`mcp: the token file ${tokenFile} is not JSON. Move it away to issue new tokens.`, { cause })
  }
  const checked = tokenFileSchema.safeParse(parsed)
  if (!checked.success) throw new Error(`mcp: the token file ${tokenFile} is not valid (${z.prettifyError(checked.error)}). Move it away to issue new tokens.`)
  return new Map(Object.entries(checked.data))
}

/**
 * The service `widgetInstaller` (`main_widget.widgets`): the remove path, the reload path, and the source lookup of the
 * installer of `widget_remove` and `widget_reload`, for the main widget. The mode `create` does not gate it: the operator calls it, not an agent.
 * Each method uses the install records, so a widget calls it only as host code (`widgetRecords.asHost`).
 */
export class WidgetInstallerService extends Service {
  // A private field (#) does not work: the caller context reads the service through a proxy.
  private readonly installer: WidgetInstaller

  constructor(ctx: Context, installer: WidgetInstaller) {
    super(ctx, 'widgetInstaller')
    this.installer = installer
  }

  /** The folder that the agent widget `slug` was installed from (`modes.source`), or undefined for a widget that is not an agent widget. */
  source(slug: string): Promise<string | undefined> {
    return this.installer.source(slug)
  }

  /** The source folder of each agent widget of `slugs`, with one read of the profile manifest. A slug that is not an agent widget has no item. */
  sources(slugs: readonly string[]): Promise<Map<string, string>> {
    return this.installer.sources(slugs)
  }

  /**
   * Remove the agent bundle of `slug` for the operator, with the remove path of `widget_remove`. Its window closes, and
   * its state stays. Unlike `widget_remove` of an agent, it also ends a Turn off of the slug.
   * @throws {CreationError} `not-installed` when no agent bundle has the slug, or `install-failed`.
   */
  remove(slug: string): ReturnType<WidgetInstaller['remove']> {
    return this.installer.remove(slug, { operator: true })
  }

  /**
   * main_widget.widgets: reload the agent bundle of `slug` for the operator, the reload path of `widget_reload`. The gates
   * run again on its source folder, and the new bundle replaces the old one. A Turn off of the slug stays.
   * skins.old_pages: it runs as the app, as a seed install does, so it works when the mode `library` is off.
   * @throws {CreationError} `not-installed` when no agent bundle has the slug, or the failure of a gate.
   */
  reload(slug: string): Promise<InstallOutcome> {
    return this.installer.reload(slug, { byApp: true })
  }

  /** skins.old_pages: the slugs of `slugs` whose live page comes from an older shell of the app, a stale page. */
  stalePages(slugs: readonly string[]): Promise<Set<string>> {
    return stalePages(this.installer.root, slugs)
  }

  /**
   * Turn off (`off`) or Turn on `slug` for the operator: `change` sets the plugin rows of the slug. It runs in the queue of
   * the installer, so never during an install, a replace, or a remove. The choice lasts across host starts: while it is
   * off, `widget_install` and `widget_reload` of the slug install the new row off.
   */
  turn<T>(slug: string, off: boolean, change: () => Promise<T>): Promise<T> {
    return this.installer.turn(slug, off, change)
  }
}

/** One mode in the Settings tab of the main widget (`main_widget.settings`), as the MCP tools read it now. */
export interface ModeSetting {
  name: string
  goal: string
  /** The dotted key that turns the mode off, or null for `interact`, which is always on. */
  setting: string | null
  on: boolean
}

/** The MCP modes of the Settings tab: each mode, and the settings file (`modes.settings`). */
export interface ModeSettings {
  file: string
  modes: ModeSetting[]
  /** The file exists and can not be read, is not JSON, or does not match. Each mode is then on, and no switch writes the file. */
  error?: string
}

/** The MCP port of the Settings tab: the port in `mcp.json` and the path of the file. The nonce never leaves the host. */
export interface PortSetting {
  file: string
  /** Absent when the file is missing or does not hold a port; `error` then tells why. */
  port?: number
  error?: string
}

/** The code of a switch of a mode that did not write the settings file. */
export type SetModeRefusal = 'unknown-mode' | 'settings-unreadable' | 'write-failed'

/** The answer of {@link McpSettingsService.setMode}. A refusal leaves the settings file as it was. */
export type SetModeResult = { ok: true, settings: ModeSettings } | { ok: false, code: SetModeRefusal, message: string }

/** The refused install scripts of the kit section (`kit.settings`): the names of `kit.refuseBuilds`, and the settings file. */
export interface RefuseBuildsSetting {
  file: string
  names: string[]
}

/** The answer of {@link McpSettingsService.refuseBuilds}: the list, or `settings-unreadable` for a file that does not parse. */
export type RefuseBuildsResult = { ok: true, setting: RefuseBuildsSetting } | { ok: false, code: 'settings-unreadable', message: string }

/** The code of a change of the refuse list that did not write the settings file. */
export type SetRefuseBuildsRefusal = 'bad-name' | 'settings-unreadable' | 'write-failed'

/** The answer of {@link McpSettingsService.setRefuseBuilds}. A refusal leaves the settings file as it was. */
export type SetRefuseBuildsResult = { ok: true, setting: RefuseBuildsSetting } | { ok: false, code: SetRefuseBuildsRefusal, message: string }

/**
 * The service `mcpSettings` (`main_widget.settings`): the settings of the MCP server for the Settings tab of the main
 * widget. It reads the settings file with the parse of the tools, so the tab shows what the next tool call uses. A switch
 * writes the file in one rename and keeps each other key. It never writes a file that does not parse: the operator fixes
 * that file by hand. Only the operator calls it, through the main widget, which the MCP tools do not show.
 *
 * It is the only writer of the settings file (`kit.pane.service`): it also writes `kit.refuseBuilds` for the kit
 * section. Each write waits for the one before it, so a mode switch and a change of the refuse list keep each other.
 */
export class McpSettingsService extends Service {
  // A private field (#) does not work: the caller context reads the service through a proxy.
  private readonly settingsFile: string
  private readonly portFile: string
  /** One write at a time, so two switches do not lose a key: each write reads the file that the last one wrote. */
  private writes: Promise<unknown> = Promise.resolve()

  /** The last request time of each agent name (`connect.host`, `first_run.connect.seen`), owned by `apply`; read only. */
  private readonly lastRequestAt: ReadonlyMap<string, number>

  constructor(ctx: Context, settingsFile: string, portFile: string, lastRequestAt: ReadonlyMap<string, number> = new Map()) {
    super(ctx, 'mcpSettings')
    this.settingsFile = settingsFile
    this.portFile = portFile
    this.lastRequestAt = lastRequestAt
  }

  /**
   * The time (`Date.now()`) of the last authenticated POST on `/mcp` for each agent name, the `agent` of the token
   * handshake (`connect.host`). The times stay after a host restart (`first_run.connect.seen`). The name is the label the
   * caller sent. The adapter check `berberine-check` has no time.
   * @returns a copy, so the caller can not change the map of the server.
   */
  lastRequests(): Record<string, number> {
    return Object.fromEntries(this.lastRequestAt)
  }

  /** Each mode with its state at this moment, as `berberine_modes` gives it. */
  async modes(): Promise<ModeSettings> {
    const settings = await readSettings(this.settingsFile)
    const modes = MODES.map((mode) => ({ name: mode.name, goal: mode.goal, setting: mode.setting, on: mode.setting === null ? true : settings.on[mode.name] }))
    return settings.error === undefined ? { file: this.settingsFile, modes } : { file: this.settingsFile, modes, error: settings.error }
  }

  /**
   * Turn the gated mode `mode` on or off. The next tool call reads the new value, with no restart.
   * @returns the modes after the write, or a refusal: `unknown-mode` for a mode that no setting gates,
   *   `settings-unreadable` for a file that does not parse, or `write-failed`. A refusal writes nothing.
   */
  setMode(mode: string, on: boolean): Promise<SetModeResult> {
    const run = async (): Promise<SetModeResult> => {
      if (!Object.hasOwn(SETTING_OF, mode)) return { ok: false, code: 'unknown-mode', message: `no setting turns the mode ${JSON.stringify(mode)} off; the gated modes are ${Object.keys(SETTING_OF).join(', ')}` }
      const loaded = await loadSettingsFile(this.settingsFile)
      if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The switch did not change the file. Fix or remove ${this.settingsFile}.` }
      const modes = (loaded.raw.modes ?? {}) as Record<string, unknown>
      const next = { ...loaded.raw, modes: { ...modes, [mode]: on } }
      const failed = await this.write(next)
      if (failed !== undefined) return failed
      return { ok: true, settings: await this.modes() }
    }
    return this.queued(run)
  }

  /**
   * kit.settings: the names of `kit.refuseBuilds`, as the next change of the kit reads them. A missing file or key is an
   * empty list.
   * @returns the list, or `settings-unreadable` when the file exists and does not parse, also when only its key `kit`
   *   does not match. The list then can not change until the operator fixes or removes the file.
   */
  async refuseBuilds(): Promise<RefuseBuildsResult> {
    const loaded = await loadRefuseBuilds(this.settingsFile)
    if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The refuse list can not change until you fix or remove ${this.settingsFile}.` }
    return { ok: true, setting: { file: this.settingsFile, names: loaded.names } }
  }

  /**
   * kit.pane.actions: set `kit.refuseBuilds` to `names`, in the order given, with each name once. The next change of the
   * kit reads the list; a change that runs now keeps the list that it read.
   * @returns the list after the write, or a refusal: `bad-name` for a name that npm does not accept, also not for an
   *   old package (`validate-npm-package-name`), `settings-unreadable` for a file that does not parse, or
   *   `write-failed`. A refusal writes nothing.
   */
  setRefuseBuilds(names: readonly string[]): Promise<SetRefuseBuildsResult> {
    const run = async (): Promise<SetRefuseBuildsResult> => {
      const bad = names.flatMap((name) => {
        const reason = badPackageName(name)
        return reason === undefined ? [] : [`${JSON.stringify(name)} (${reason})`]
      })
      if (bad.length > 0) {
        return { ok: false, code: 'bad-name', message: `the refuse list takes only names that npm accepts, and npm does not accept ${bad.join(', ')}. The list did not change.` }
      }
      const loaded = await loadRefuseBuilds(this.settingsFile)
      if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The refuse list did not change. Fix or remove ${this.settingsFile}.` }
      const unique = [...new Set(names)]
      const kit = (loaded.raw.kit ?? {}) as Record<string, unknown>
      const next = { ...loaded.raw, kit: { ...kit, refuseBuilds: unique } }
      const failed = await this.write(next)
      if (failed !== undefined) return failed
      return { ok: true, setting: { file: this.settingsFile, names: unique } }
    }
    return this.queued(run)
  }

  /** skins.switch: the skin setting `skin.mode`. A missing file or key, and a value that is not a skin mode, give `system`. */
  skin(): Promise<SkinResult> { return readSkin(() => loadSettingsFile(this.settingsFile), this.settingsFile) }

  /** skins.switch: write `skin.mode` and keep each other key. A refusal (`bad-skin`, `settings-unreadable`, `write-failed`) writes nothing. */
  setSkin(mode: string): Promise<SetSkinResult> {
    return this.queued(() => writeSkin(() => loadSettingsFile(this.settingsFile), this.settingsFile, mode, (next) => this.write(next)))
  }

  /** Write `next` as the settings file in one rename. A failure leaves the file as it was. */
  private async write(next: Record<string, unknown>): Promise<{ ok: false, code: 'write-failed', message: string } | undefined> {
    try {
      await writeFileAtomic(this.settingsFile, `${JSON.stringify(next, null, 2)}\n`)
      return undefined
    } catch (error) {
      return { ok: false, code: 'write-failed', message: `the settings file ${this.settingsFile} was not written, so it is as it was: ${error instanceof Error ? error.message : String(error)}` }
    }
  }

  /** Run one write of the settings file after the write before it, so that each write reads the file that the last one wrote. */
  private queued<T>(run: () => Promise<T>): Promise<T> {
    const result = this.writes.then(run)
    this.writes = result.catch(() => undefined)
    return result
  }

  /** The port in `mcp.json`, which Electron main writes in the desktop app (`safe_host.port`) and a CLI host writes itself. */
  async port(): Promise<PortSetting> {
    let text: string
    try {
      text = await readFile(this.portFile, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { file: this.portFile, error: 'the port file does not exist yet: the MCP port is not open' }
      return { file: this.portFile, error: `the port file could not be read: ${error instanceof Error ? error.message : String(error)}` }
    }
    let port: unknown
    try {
      port = (JSON.parse(text) as Partial<PortFile> | null)?.port
    } catch (error) {
      return { file: this.portFile, error: `the port file is not JSON: ${error instanceof Error ? error.message : String(error)}` }
    }
    if (typeof port !== 'number' || !Number.isSafeInteger(port) || port <= 0 || port > 65535) return { file: this.portFile, error: 'the port file holds no port' }
    return { file: this.portFile, port }
  }
}

/** startup_telemetry.timeline.host: send one mark to Electron main. A host with no IPC parent sends nothing, and a failed send is dropped. */
const startupMark = (name: string, fields: Readonly<Record<string, string | number | boolean>> = {}): void => { if (process.connected) process.send?.({ type: 'berberine-startup', mark: { ...fields, name, at: Date.now() } }, () => {}) }

/**
 * canvas.ship: run the seed install after the kit start. startup_telemetry.timeline.host: `seed-start` and `seed-end`
 * frame it, and `seed-end` also comes when it does not run.
 * @param kitRead - `read()` of the kit, which waits for the kit start.
 * @param seed - the seed install.
 * @param logger - the logger of the row.
 */
async function runSeed(kitRead: Promise<unknown>, seed: () => Promise<SeedOutcome>, logger: Context['logger']): Promise<void> {
  try {
    await kitRead
    startupMark('seed-start')
    const outcome = await seed()
    startupMark('seed-end', { installed: outcome.installed.length, rebuilt: outcome.rebuilt.length, failed: outcome.failed.length })
  } catch (error) {
    logger.warn('mcp: seed: the seed install did not run', error)
    startupMark('seed-end', { skipped: 'failed' })
  }
}

export async function apply(ctx: Context, config: Config = {}): Promise<void> {
  const tokenFile = config.tokenFile ?? dshHomePath('berberine', 'mcp-tokens.json')
  const portFile = config.portFile ?? dshHomePath('berberine', 'mcp.json')
  const settingsFile = config.settingsFile ?? dshHomePath('berberine', 'settings.json')
  const seenFile = config.seenFile ?? dshHomePath('berberine', 'agents-seen.json')
  /** New for each host start (each plugin start), so a stale port file or another server does not match. */
  const nonce = randomBytes(16).toString('base64url')
  const forwarded = config.forwarded ?? (process.env[FORWARDED_ENV] === '1' && process.connected)
  /** Electron main adds this to each request it forwards; it is new for each host start and never leaves the IPC channel. */
  const secret = randomBytes(32).toString('base64url')
  /** Names this host start in the token rows. It is not secret; the nonce stays only in the port file. */
  const epoch = randomBytes(16).toString('hex')
  const tokens = await loadTokens(tokenFile)
  // A token of an earlier start is void: after a restart an agent does a new handshake with a proof.
  for (const [key, row] of tokens) if (row.epoch !== epoch) tokens.delete(key)

  // One write at a time; each write replaces the file in one rename, with mode 0600.
  let writes: Promise<void> = Promise.resolve()
  function persist(): Promise<void> {
    const text = JSON.stringify(Object.fromEntries(tokens))
    const next = writes.then(() => writeFileAtomic(tokenFile, text))
    writes = next.catch(() => undefined)
    return next
  }

  const agentOf = (authorization: string | undefined): (TokenRow & { token: string }) | undefined => {
    const token = /^Bearer (\S+)$/.exec(authorization ?? '')?.[1]
    if (token === undefined) return undefined
    const row = tokens.get(hashToken(token))
    return row === undefined || row.epoch !== epoch ? undefined : { ...row, token }
  }

  /**
   * The stop signal of the plugin scope (`turn_delivery.hold`). A stop and a reload of the plugin abort it, so each held
   * call ends with `server-stopped`.
   */
  const stopping = new AbortController()
  ctx.effect(() => () => {
    stopping.abort()
  }, 'mcp: end the held calls')

  /** The answer of a failed tool call. A runtime error keeps its code; any other error is `internal-error`. */
  function failure(error: unknown): CallToolResult {
    if (error instanceof ModeOffError) return modeOff(error.mode)
    if (error instanceof ServerStoppedError) return serverStopped(error)
    if (isWidgetError(error)) return toolError(error.code, error.message, { rev: error.rev })
    if (isWindowError(error)) return toolError(error.code, error.message)
    if (error instanceof CreationError) return toolError(error.code, error.message, { gate: error.gate, diagnostics: error.diagnostics, nextStep: error.nextStep })
    ctx.logger.warn('mcp: a tool failed', error)
    return toolError('internal-error', error instanceof Error ? error.message : String(error))
  }

  /** Run one tool body. */
  async function guarded(run: () => Record<string, unknown> | Promise<Record<string, unknown>>): Promise<CallToolResult> {
    try {
      return toolOk(await run())
    } catch (error) {
      return failure(error)
    }
  }

  /** The answer of a call that a mode that is off refuses (`modes.refusal`). */
  function modeOff(mode: GatedMode): CallToolResult {
    const setting = SETTING_OF[mode]
    return toolError('mode-off', `the mode ${mode} is off: the setting ${setting} is false in ${settingsFile}`, { mode, setting, settingsFile })
  }

  /**
   * Parse the tool input with `schema`, then run the tool body through {@link guarded}. With `mode`, the call first
   * reads the settings file and does nothing when that mode is off (`modes.refusal`). The body gets the abort signal of
   * the request as its second input (`turn_delivery.hold`).
   */
  function tool<S extends z.ZodType>(schema: S, run: (input: z.infer<S>, signal: AbortSignal) => Record<string, unknown> | Promise<Record<string, unknown>>, options: { mode?: GatedMode, invalidNextStep?: string } = {}): (input: unknown, context: ServerContext) => Promise<CallToolResult> {
    return async (input, context) => {
      const { mode } = options
      if (mode !== undefined && !(await readSettings(settingsFile)).on[mode]) return modeOff(mode)
      const parsed = schema.safeParse(input ?? {})
      if (!parsed.success) return toolError('invalid-args', z.prettifyError(parsed.error), { nextStep: options.invalidNextStep })
      return guarded(() => run(parsed.data, context.mcpReq.signal))
    }
  }

  /** The answer of `berberine_modes`, made from the settings file as it is at this call (`modes.tool`). */
  async function modesAnswer(): Promise<Record<string, unknown>> {
    const settings = await readSettings(settingsFile)
    const modes = MODES.map((mode) => ({
      name: mode.name,
      goal: mode.goal,
      on: mode.setting === null ? true : settings.on[mode.name],
      setting: mode.setting,
      tools: mode.tools,
      guide: { tool: 'widget_guide', args: { mode: mode.name } },
    }))
    return settings.error === undefined ? { modes, settingsFile } : { modes, settingsFile, settingsError: settings.error }
  }

  function buildServer(agentId: string): McpServer {
    const widgets = ctx.widgets
    const records = ctx.widgetRecords
    const listInput = z.object({})
    const guideInput = z.object({ mode: z.enum(MODE_NAMES), parts: PARTS_INPUT })
    const describeInput = z.object({ slug: z.string() })
    const callInput = z.object({
      slug: z.string(),
      action: z.string(),
      args: z.record(z.string(), z.unknown()).optional(),
      requestId: z.string().min(1).max(100).optional(),
    })
    const changesInput = z.object({ since: z.string().optional() })
    const awaitInput = z.object({
      since: z.string().min(1),
      slugs: z.array(z.string()).optional(),
      kinds: z.array(z.enum(['added', 'removed', 'state', 'program', 'call'])).optional(),
      actions: z.array(z.string()).optional(),
      excludeSelf: z.boolean().optional(),
      // turn_delivery.tool: the helper needs a bounded time limit; 2^31, Infinity, and NaN give an instant timeout.
      timeoutMs: z.number().int().min(1).max(AWAIT_MAX_MS).optional(),
    })
    const templateInput = z.object({ slug: z.string().regex(SLUG).optional(), title: z.string().min(1).max(80).optional() })
    const libraryTemplateInput = z.object({ slug: z.string().regex(SLUG).optional() })
    const installInput = z.object({ dir: z.string().min(1) })
    const slugInput = z.object({ slug: z.string().regex(SLUG) })
    const windowGetInput = z.object({ slug: z.string() })
    // window_manager.tools: the runtime parses the change again (pairs and size limits), on the path of the route. A
    // field that the agent does not send has no key, as the runtime takes it.
    const windowSetInput = z.object({
      slug: z.string(),
      layer: z.enum(['top', 'normal']).exactOptional(),
      locked: z.boolean().exactOptional(),
      x: z.number().int().exactOptional(),
      y: z.number().int().exactOptional(),
      width: z.number().int().exactOptional(),
      height: z.number().int().exactOptional(),
      shown: z.boolean().exactOptional(),
      minimised: z.boolean().exactOptional(),
    }).strict()
    const mcp = new McpServer(
      { name: 'berberine', version: '0.0.0' },
      // modes.instructions: clients read this text once, at connect, so it holds no mutable mode or settings state.
      { instructions: SERVER_INSTRUCTIONS },
    )
    mcp.registerTool('berberine_modes', {
      description: 'List the modes of this server: for each mode its goal, whether it is on, the setting that turns it off, its tools, and its guide. Also gives the path of the settings file. Call it first.',
      inputSchema: lenient(listInput),
      annotations: { readOnlyHint: true },
    }, tool(listInput, modesAnswer))

    mcp.registerTool('widget_list', {
      description: 'List the live widgets: slug, title, state revision, program revision. Also gives a cursor for widget_changes.',
      inputSchema: lenient(listInput),
      annotations: { readOnlyHint: true },
    }, tool(listInput, () => ({ cursor: widgets.cursor(), widgets: widgets.list().filter((widget) => widget.slug !== MAIN_SLUG) })))

    mcp.registerTool('widget_describe', {
      description: 'Describe one widget: its actions (name, kind, args JSON Schema, timeoutMs) and its current state. For a widget that widget_install installed, `source` is the absolute folder of its files. Call it before widget_call on a widget you have not described.',
      inputSchema: lenient(describeInput),
      annotations: { readOnlyHint: true },
    }, tool(describeInput, async ({ slug }) => {
      if (slug === MAIN_SLUG) throw unknownWidget(slug)
      const description = widgets.describe(slug)
      // modes.source: only an agent bundle has a source folder; a built-in widget such as sample has none.
      const source = await installer?.source(slug)
      const located = source === undefined ? { ...description } : { ...description, source }
      // A widget that is off has no state to read; `off` gives the reason.
      if (description.off !== undefined) return located
      const state = widgets.get(slug)
      return { ...located, rev: state.rev, state: state.data }
    }))

    mcp.registerTool('widget_call', {
      description: 'Run one widget action. For a mutation, pass a new requestId. After a timeout, retry with the same requestId.',
      inputSchema: lenient(callInput),
    }, tool(callInput, async ({ slug, action, args, requestId }) => {
      if (slug === MAIN_SLUG) throw unknownWidget(slug)
      const outcome = await widgets.call(slug, action, args ?? {}, { caller: agentId, ...(requestId === undefined ? {} : { requestId }) })
      // widget_fv.action: a replay whose answer was lost says so, with the rev of its write.
      if (outcome.resultLost === true) return { ...outcome, nextStep: 'The call wrote before a host restart, and its answer was lost. Read the state with widget_describe. Do not send this requestId again for a new operation.' }
      return { ...outcome }
    }))

    mcp.registerTool('widget_changes', {
      description: 'The changes after a cursor from widget_list or an earlier widget_changes. Each change names who made it in `by`. With no cursor, it gives a cursor for now.',
      inputSchema: lenient(changesInput),
      annotations: { readOnlyHint: true },
    }, tool(changesInput, ({ since }) => {
      const all = widgets.changes(since)
      const out = { ...all, changes: all.changes.filter((change) => change.slug !== MAIN_SLUG) }
      if (out.reset === true) return { ...out, error: { code: 'stale-cursor', message: 'the cursor is from another host process or too old', nextStep: NEXT_STEP['stale-cursor'] } }
      return out
    }))

    mcp.registerTool('widget_await', {
      description: AWAIT_DESCRIPTION,
      inputSchema: lenient(awaitInput),
      annotations: { readOnlyHint: true },
    }, tool(awaitInput, async ({ since, slugs, kinds, actions, excludeSelf, timeoutMs }, signal) => {
      // turn_delivery.tool.slugs: the first slug with no live widget gives unknown-widget before the log is read.
      const dead = firstDeadSlug(slugs, MAIN_SLUG, (slug) => widgets.describe(slug))
      if (dead !== undefined) throw unknownWidget(dead)
      const matches = awaitMatcher({ slugs, kinds, actions, excludeSelf }, agentId, MAIN_SLUG)
      const deadline = Date.now() + (timeoutMs ?? AWAIT_DEFAULT_MS)
      // turn_delivery.tool.place: the examined place. Each round examines the log from it, not from since.
      let place = since
      for (;;) {
        const read = widgets.changes(place)
        if (read.reset === true) return { status: 'reset', cursor: read.cursor, nextStep: AWAIT_RESET_NEXT_STEP }
        const found = read.changes.filter(matches)
        if (found.length > 0) return { status: 'changed', cursor: read.cursor, changes: found }
        place = read.cursor
        const left = deadline - Date.now()
        if (left <= 0) return { status: 'timeout', cursor: read.cursor, nextStep: AWAIT_TIMEOUT_NEXT_STEP }
        const epoch = read.cursor.split(':')[0] ?? ''
        // turn_delivery.tool: the read above and the listener below are in one synchronous block, so no record lands
        // between them. The listener runs inside the write: it moves the place past a record that does not match, and
        // at a match it only ends the round. The next round then examines the log after the write.
        const event = await hold({
          request: signal,
          stop: stopping.signal,
          timeoutMs: left,
          watch: (end) => {
            try {
              return widgets.listen((change) => {
                if (matches(change)) end()
                else place = `${epoch}:${String(change.seq)}`
              })
            } catch (error) {
              // `listen` owns its listener through an effect of this fiber, which throws while the fiber unloads.
              if ((error as { code?: unknown } | null)?.code === 'INACTIVE_EFFECT') throw new ServerStoppedError(undefined)
              throw error
            }
          },
        })
        // The client is gone, so no one reads this answer.
        if (event === 'abort') return { status: 'timeout', cursor: place, nextStep: AWAIT_TIMEOUT_NEXT_STEP }
      }
    }))

    mcp.registerTool('widget_screenshot', {
      description: 'Give a PNG image of the page of one widget window, as the user sees it, without the bar of the window. The image has the pixels of the display, scaled down to a longest side of 1600 pixels for a larger page. A hidden window gives window-hidden.',
      inputSchema: lenient(describeInput),
      annotations: { readOnlyHint: true },
    }, async (input) => {
      const parsed = describeInput.safeParse(input ?? {})
      if (!parsed.success) return toolError('invalid-args', z.prettifyError(parsed.error))
      try {
        return await screenshot(parsed.data.slug)
      } catch (error) {
        return failure(error)
      }
    })

    mcp.registerTool('widget_template', {
      description: 'Give the files of the TypeScript widget template, with the slug and title filled in. Write them into an empty folder, change them, then call widget_install with the absolute folder path.',
      inputSchema: lenient(templateInput),
      annotations: { readOnlyHint: true },
    }, tool(templateInput, async ({ slug, title }) => {
      const files = await templateFiles(slug ?? 'my-widget', title ?? 'My widget')
      return { files, nextStep: 'Write each file under one empty folder (src/index.ts), change it, then call widget_install with the absolute folder path. Call widget_guide with mode "create" for the API and the components.' }
    }))

    mcp.registerTool('widget_guide', {
      description: 'Give the guide of one mode. interact: how to list, describe, call, and follow widgets. create: the widget API types, the rules that the install gates check, and the OpenUI Lang guide of the component set for the program. library: how to write the page of a widget with the parts of the widget kit and your own components, and the page gates; with parts, the props of those parts. window: the window data of a widget, how to show, hide, minimise, and move its window, and what a lock and chosen mean.',
      inputSchema: lenient(guideInput),
      annotations: { readOnlyHint: true },
    }, tool(guideInput, async ({ mode, parts }) => ({ mode, ...(mode === 'library' ? await libraryGuide(parts) : { guide: mode === 'interact' ? INTERACT_GUIDE : mode === 'window' ? WINDOW_GUIDE : await guideText() }) }), {
      invalidNextStep: 'Pass mode: interact, create, library, or window. berberine_modes lists the modes. With mode library, parts takes 1 to 20 file names, such as ["stat", "list"].',
    }))

    mcp.registerTool('widget_install', {
      description: 'Install the widget in a folder (absolute path, with src/index.ts). The gates compile, lint, type-check, and test-run the code first; code that fails a gate is not installed. A folder with page/ also runs the page gates: the fixed files, the type check, the build, and the render check. A page that imports or uses a file outside page/ installs with a warning. A second install of the same slug replaces the bundle; the state stays.',
      inputSchema: lenient(installInput),
    }, tool(installInput, async ({ dir }) => withNextStep(logFence(await creator().install(dir)), 'Call widget_describe with the slug, then widget_call each action to check it.'), { mode: 'create' }))

    mcp.registerTool('widget_reload', {
      description: 'Run the gates again on the folder that the widget was installed from, and replace the bundle. Use it after you edit the files. The state stays.',
      inputSchema: lenient(slugInput),
    }, tool(slugInput, async ({ slug }) => withNextStep(logFence(await creator().reload(slug)), 'Call widget_describe with the slug, then widget_call the changed actions.'), { mode: 'create' }))

    mcp.registerTool('widget_remove', {
      description: 'Remove the bundle of a widget that widget_install installed. Its window closes. The state stays, so a later install of the slug gets it back.',
      inputSchema: lenient(slugInput),
    }, tool(slugInput, async ({ slug }) => ({ ...await creator().remove(slug) }), { mode: 'create' }))

    mcp.registerTool('library_template', {
      description: 'Give the files of the page folder of a widget, with the slug filled in: the fixed index.html, main.tsx, and styles.css, an example child.tsx, and an example library.tsx that adds one component to the component set of the shell. Write them under page/ in the folder of the widget. Call widget_guide with mode "library" first.',
      inputSchema: lenient(libraryTemplateInput),
      annotations: { readOnlyHint: true },
    }, tool(libraryTemplateInput, async ({ slug }) => {
      const name = slug ?? 'my-widget'
      return {
        files: await pageTemplateFiles(name),
        nextStep: `Write each file under the folder of the widget, next to src/. In src/index.ts, set catalog: '${name}@1' in the widget definition: it is the CATALOG_ID of page/child.tsx. Do not change page/index.html, page/main.tsx, or the brne-core block of page/styles.css. Then call widget_install with the absolute folder path. Call widget_guide with mode "library" for the page rules.`,
      }
    }, { mode: 'library' }))

    mcp.registerTool('window_get', {
      description: 'Give the window data of one widget: shown (false: the window is hidden, and window_set with shown true shows it), layer, locked, the position x and y, the size width and height, resizable, minimised, chosen, and look (icon, color, and foreground). chosen names the fields that the user set. The look comes from window.icon and window.color of the definition, unless the user chose it.',
      inputSchema: lenient(windowGetInput),
      annotations: { readOnlyHint: true },
    }, tool(windowGetInput, ({ slug }) => {
      windowSlug(slug)
      return { slug, window: records.windowData(slug) }
    }, { mode: 'window' }))

    mcp.registerTool('window_set', {
      description: 'Change the window of one widget. Send only the fields to change: layer ("top" or "normal"), locked, x and y together, width and height together (only when resizable is true, from 80 to 4096 points), shown (true shows a hidden window with no focus, also out of the dock; false hides it), or minimised (true puts the window in the dock, false opens it with no focus). x and y of a locked window give window-locked, and the call then changes no field. A value that you set is not a choice of the user, so its field leaves chosen.',
      inputSchema: lenient(windowSetInput),
    }, tool(windowSetInput, async ({ slug, ...change }) => {
      windowSlug(slug)
      return { slug, window: await records.setWindow(slug, change, { by: 'agent' }) }
    }, {
      mode: 'window',
      invalidNextStep: 'Send slug and only the fields to change: layer "top" or "normal", locked true or false, x and y together, width and height together, each as a whole number, shown true or false, or minimised true or false. Call widget_guide with mode "window" for the rules.',
    }))
    return mcp
  }

  /** window_manager.tools: Electron main captures each widget window. A CLI host has no Electron main. */
  const capture = forwarded && process.connected ? mainScreenshot() : undefined

  /**
   * window_manager.tools: the answer of `widget_screenshot`, an MCP image of the page of the window of `slug`. `main` and
   * a slug that `widget_list` does not give are unknown (`main_widget.widget`). A widget that is off has no window. The
   * shown state of the runtime gives `window-hidden` before Electron main is asked.
   */
  async function screenshot(slug: string): Promise<CallToolResult> {
    const listed = slug === MAIN_SLUG ? undefined : ctx.widgets.list().find((widget) => widget.slug === slug)
    if (listed === undefined) throw unknownWidget(slug)
    if (listed.off !== undefined) return toolError('no-window', `${JSON.stringify(slug)} has no widget window: it is not live, it is turned off, or safe mode keeps it off`)
    if (capture === undefined) return toolError('screenshot-unavailable', 'this host has no Electron main, so it has no widget windows')
    if (!ctx.widgetRecords.windowShown(slug)) return toolError('window-hidden', `the window of ${slug} is hidden`)
    const answer = await capture(slug)
    if (answer.ok) {
      // screenshot_has_no_size_cap: Electron main scales a page with a side over 1600 device pixels down, and the text says so.
      const scaled = answer.scaledFrom === undefined ? {} : { scaledFrom: answer.scaledFrom, note: `The page is ${String(answer.scaledFrom.width)} by ${String(answer.scaledFrom.height)} device pixels, so the image is scaled down to a longest side of 1600 pixels, with the same aspect ratio.` }
      return { content: [{ type: 'image', data: answer.png, mimeType: 'image/png' }, { type: 'text', text: JSON.stringify({ slug, width: answer.width, height: answer.height, ...scaled }) }] }
    }
    // Each refusal of Electron main has its own code: a page that loads and a failed capture are not a failed host.
    return toolError(answer.code, answer.message)
  }

  /**
   * window_manager.tools: refuse a slug with no widget window before a window tool reads or writes it. `main` is unknown,
   * as in widget_describe (`main_widget.widget`). A live or a failed widget has a window. A widget that safe mode keeps
   * off, or a slug that is turned off or removed, has no window (`no-window`, as the route gives it). Another slug is
   * unknown.
   */
  function windowSlug(slug: string): void {
    if (slug === MAIN_SLUG) throw unknownWidget(slug)
    const listed = ctx.widgets.list().find((widget) => widget.slug === slug)
    if (listed !== undefined && listed.off === undefined) return
    if (listed !== undefined || ctx.widgetRecords.windowKnown(slug)) throw noWindow(slug)
    throw unknownWidget(slug)
  }

  /**
   * The answer of `widget_install` and `widget_reload` with its next step. main_widget.widgets: when the user turned the
   * widget off in the main window, the new version is off, and the agent asks the user to turn it on.
   */
  function withNextStep(outcome: InstallOutcome, nextStep: string): Record<string, unknown> {
    if (outcome.turnedOff === undefined) return { ...outcome, nextStep }
    return { ...outcome, nextStep: 'The user turned this widget off in the main window of berberine, so the new version is installed off and does not run. Ask the user to turn it on in the main window. Until then, widget_describe and widget_call do not find it.' }
  }

  /**
   * agent_library.fence_warn: one log line for an install whose page used an import or a file outside the fences.
   * Each warning of the gate `page-build` is a fence warning. A warning of the output fence starts with the path of the
   * file, and a warning of the import fence names the file that the import reaches, or the import.
   */
  function logFence(outcome: InstallOutcome): InstallOutcome {
    const fence = outcome.gates.find((gate) => gate.gate === 'page-build')?.warnings ?? []
    // The caps of the fences and of the gate add summary lines such as `3 more fence warning(s)`: the count is of findings.
    const findings = fenceFindings(fence)
    const count = fenceCount(fence)
    if (count > 0) {
      const path = (line: string): string => / reaches (.+?), outside the page folder/.exec(line)?.[1] ?? / the import (".+?")/.exec(line)?.[1] ?? line.split(': ')[0] ?? line
      const first = findings.slice(0, 3).map(path).join(', ')
      ctx.logger.warn(`mcp: the page of ${outcome.slug} installed with ${String(count)} fence warning(s): ${first}`)
    }
    return outcome
  }

  // first_run.connect.seen: the last request time of each agent name starts from the file and stays after a restart.
  const seen = await AgentsSeen.load(seenFile, ctx.logger, writeFileAtomic)
  ctx.effect(() => () => seen.stop(), 'mcp: the file of the last request times')

  // main_widget.settings: the Settings tab reads and writes the settings file and reads the port file of this row.
  new McpSettingsService(ctx, settingsFile, portFile, seen.times)

  /** The installer, while the plugin manager and the profile are there (`widget_phase2.creation`). */
  let installer: WidgetInstaller | undefined
  function creator(): WidgetInstaller {
    if (installer === undefined) throw new CreationError('creation-unavailable', 'the host has no plugin manager or no profile')
    return installer
  }
  ctx.inject(['pluginManager', 'profileContext'], (inner) => {
    installer = new WidgetInstaller({
      pluginManager: inner.pluginManager,
      profileDir: inner.profileContext.dir,
      installAnchor: inner.profileContext.installAnchor,
      widgets: ctx.widgets,
      records: ctx.widgetRecords,
      // agent_library.build_gate.render: only the desktop host has Electron main. A CLI host skips the check.
      renderCheck: forwarded && process.connected ? mainRenderCheck() : undefined,
      // agent_library.serving.changes: Electron main serves each page from the folder of its slug below the root.
      onPages: forwarded && process.connected ? (state) => {
        sendToMain({ type: 'berberine-pages', ...state }).catch((error: unknown) => {
          ctx.logger.warn('mcp: Electron main did not get the page state of the widgets', error)
        })
      } : undefined,
      // agent_library.guide.mode: the installer asks at its one look at page/, so a page/ written during the host
      // gates can not pass the switch.
      checkPageMode: async () => {
        if (!(await readSettings(settingsFile)).on.library) throw new ModeOffError('library')
      },
      // kit.gates: the kit row is not a dependency of this row, so a widget with no page/ installs without it.
      kit: () => ctx.get('kit'),
    })
    new WidgetInstallerService(inner, installer)
    // skins.old_pages: the shell hash of the app, one time for each host start, before the first query needs it.
    void appShellHash().catch((error: unknown) => { ctx.logger.warn('mcp: the shell hash of the app was not calculated, so no page shows as stale', error) })
    // canvas.ship: the desktop app installs the widgets of widget/seed/ one time for each profile. The page gates need a
    // whole kit, so the seed waits for the start of the kit. BERBERINE_SEED=off turns it off, for the checks.
    const seeding = installer
    if (forwarded && process.connected && process.env.BERBERINE_SEED !== 'off') {
      inner.inject(['kit'], (withKit) => {
        void runSeed(withKit.kit.read(), () => seedWidgets({ install: (dir) => seeding.install(dir, { byApp: true }), source: (slug) => seeding.source(slug), stale: async (slug) => (await stalePages(seeding.root, [slug])).has(slug), profileDir: inner.profileContext.dir, seedRoot: seedRoot(), logger: ctx.logger }), ctx.logger)
      })
    } else if (forwarded && process.connected) startupMark('seed-end', { skipped: 'off' })
    inner.effect(() => () => { installer = undefined }, 'mcp: the widget installer')
  })

  const modern = createMcpHandler((request) => buildServer(request.authInfo?.clientId ?? 'anonymous'), {
    legacy: 'stateless',
    onerror: (error) => { ctx.logger.warn('mcp: the handler reported an error', error) },
  })
  const mcpNode = toNodeHandler(modern, { onerror: (error) => { ctx.logger.warn('mcp: the request failed', error) } })
  const validateHost = localhostHostValidation()

  /**
   * The fence, for each request on `/mcp` and `/mcp/token`:
   * - In the desktop app, a request without the forward secret gets 403: only Electron main may call this port.
   * - A peer that is not loopback gets 403, also when the web server binds a wider address.
   * - An MCP client is never a browser, so a request with `Origin` or `Sec-Fetch-Site` gets 403.
   * - A `Host` that is not exactly loopback gets 403, then the SDK guard checks it again.
   * @returns true when the request may go on; false when the fence answered it.
   */
  function fence(req: IncomingMessage, res: ServerResponse): boolean {
    if (forwarded && !sameSecret(req.headers[FORWARD_HEADER], secret)) {
      send(res, 403, { error: 'use the port of mcp.json; this port takes only requests that the desktop app forwards' })
      return false
    }
    if (!isLoopbackAddress(req.socket.remoteAddress)) {
      send(res, 403, { error: 'only loopback clients may use /mcp' })
      return false
    }
    if (req.headers.origin !== undefined || req.headers['sec-fetch-site'] !== undefined) {
      send(res, 403, { error: 'browser requests are refused' })
      return false
    }
    if (!isLoopbackHost(req.headers.host)) {
      send(res, 403, { error: 'the Host must be 127.0.0.1, localhost, or [::1]' })
      return false
    }
    return validateHost(req, res)
  }

  async function issueToken(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'POST') {
      send(res, 405, { error: 'use POST' }, { allow: 'POST' })
      return
    }
    const text = await readSmallBody(req)
    if (text === undefined) {
      send(res, 413, { error: `the body is larger than ${String(TOKEN_BODY_LIMIT)} bytes` })
      return
    }
    let agent: unknown
    let challenge: unknown
    try {
      ({ agent, challenge } = (JSON.parse(text) as { agent?: unknown; challenge?: unknown } | null) ?? {})
    } catch {
      send(res, 400, { error: 'the body must be JSON { agent, challenge }' })
      return
    }
    if (typeof agent !== 'string' || !AGENT_NAME.test(agent)) {
      send(res, 400, { error: 'agent must be 1 to 64 printable ASCII characters' })
      return
    }
    if (typeof challenge !== 'string' || !CHALLENGE.test(challenge)) {
      send(res, 400, { error: 'challenge must be at least 16 random bytes as base64url or hex (22 to 256 characters of A-Z a-z 0-9 _ -)' })
      return
    }
    const token = randomBytes(24).toString('base64url')
    const base = agent.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent'
    const agentId = `${base}-${randomBytes(3).toString('hex')}`
    const key = hashToken(token)
    tokens.set(key, { agentId, agent, issuedAt: new Date().toISOString(), epoch })
    // The map keeps insertion order, so the first keys are the oldest tokens.
    const dropped: [string, TokenRow][] = []
    for (const [oldKey, oldRow] of tokens) {
      if (tokens.size <= MAX_AGENTS) break
      tokens.delete(oldKey)
      dropped.push([oldKey, oldRow])
    }
    try {
      await persist()
    } catch (error) {
      // Hand out only a token that the file holds; keep the old rows.
      tokens.delete(key)
      const kept = [...tokens]
      tokens.clear()
      for (const [oldKey, oldRow] of [...dropped, ...kept]) tokens.set(oldKey, oldRow)
      ctx.logger.error(`mcp: the token file ${tokenFile} was not written; no token was issued`, error)
      send(res, 500, { error: 'the token was not saved; retry later' })
      return
    }
    send(res, 200, { token, agentId, proof: mcpProof(nonce, challenge) })
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!fence(req, res)) return
    const path = (req.url ?? '/').split('?')[0]
    if (path === '/mcp/token') {
      await issueToken(req, res)
      return
    }
    if (path !== '/mcp') {
      send(res, 404, { error: 'not found' })
      return
    }
    const row = agentOf(req.headers.authorization)
    if (row === undefined) {
      send(res, 401, { error: 'missing or unknown bearer token; POST /mcp/token { agent, challenge } first' }, { 'www-authenticate': 'Bearer' })
      return
    }
    if (req.method === 'POST') seen.record(row.agent)
    // The SDK types `method` and `url` as present under exactOptionalPropertyTypes; node:http fills both for a server request.
    const authed = Object.assign(req, { auth: { token: row.token, clientId: row.agentId, scopes: [] } }) as NodeIncomingMessageLike
    await mcpNode(authed, res)
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/mcp',
    // The route checks the loopback source, the forward secret, and the MCP tokens itself. The web server requires a
    // Connection session for a route by default (upstream 71753fdf91), and an agent has no session.
    auth: 'anonymous',
    handler: (req, res) => handle(req, res).catch((error: unknown) => {
      ctx.logger.warn('mcp: a request failed', error)
      if (!res.headersSent) send(res, 500, { error: error instanceof Error ? error.message : String(error) })
      else res.end()
    }),
  }), 'mcp: the /mcp route')
  ctx.effect(() => () => modern.close(), 'mcp: close the MCP handler')
  // The route is live before the file names the port, so an agent that reads the file finds /mcp.
  await ctx.effect(async () => {
    const port = ctx.webServer.port
    if (port === undefined) throw new Error('mcp: the web server has no listening port; the port file was not written')
    if (forwarded) {
      // Electron main writes the port file with its own port and this nonce, then forwards to this port.
      await sendToMain({ type: 'berberine-mcp', mcp: { port, nonce, secret } })
      return async () => {
        try {
          await sendToMain({ type: 'berberine-mcp', mcp: null })
        } catch (error) {
          ctx.logger.warn('mcp: Electron main did not get the end of the route', error)
        }
      }
    }
    // A live host owns the file (for example the desktop app while a CLI host starts); do not take it.
    const owner = await otherOwner(portFile)
    if (owner !== undefined) {
      ctx.logger.warn(`mcp: ${portFile} belongs to the live host process ${String(owner)}; this host on port ${String(port)} does not write it`)
      return () => {}
    }
    const content: PortFile = { port, nonce, pid: process.pid, started: Math.round(performance.timeOrigin) }
    await writeFileAtomic(portFile, `${JSON.stringify(content)}\n`)
    return async () => {
      try {
        await removePortFile(portFile, nonce)
      } catch (error) {
        ctx.logger.warn(`mcp: the port file ${portFile} was not removed`, error)
      }
    }
  }, 'mcp: the port file')
}
