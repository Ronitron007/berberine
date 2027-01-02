/** Electron Node-mode child lifecycle for the shared Web application. */

import { spawn, type ChildProcess, type Serializable } from 'node:child_process'
// berberine-trim: added import; startup_telemetry.log_file. The log file gets each line of the Host output.
import { createInterface } from 'node:readline'
// berberine-trim: added import; startup_telemetry.timeline.host. The Host sends its startup marks.
import { STARTUP_MESSAGE } from './berberine-startup.ts'
import { DesktopParentAuthentication } from './parent-authentication.ts'
import { join } from 'node:path'
import { z } from 'zod'
import type { PlatformSession } from '@deepseek-ai/dsh-deepseek-account'
import { desktopNodeEnvironment } from './node-environment.ts'
// berberine-trim: safe_host.port. Electron main owns the MCP port file now, so a Host exit does not remove it.
// import { removeDeadMcpPortFile } from './berberine-port-file.ts'
import { isHostMcp, type HostMcp } from './berberine-mcp-port.ts'
// berberine-trim: added import; agent_library.build_gate.render. The Host asks Electron main for the render check of a page.
import { parseRenderCheckJob, type RenderCheckJob, type RenderCheckResult } from './berberine-render-check.ts'
// berberine-trim: header_presence.
import { watchersSchema, type WatchersBySlug } from './berberine-watchers.ts'
// berberine-trim: added import; agent_library.serving. The Host sends the page state of the widgets.
import { parseWidgetPages, type WidgetPages } from './berberine-origin.ts'
// berberine-trim: added import; main_widget.settings. The Host asks Electron main for the login item.
import { LOGIN_ITEM_MESSAGE, parseLoginItemRequest, type LoginItemAnswer } from './berberine-login-item.ts'
// berberine-trim: added import; main_widget.panel. The Host asks Electron main to quit.
import { parseQuitRequest, QUIT_MESSAGE, runQuit } from './berberine-quit.ts'
import { parseSkinRequest, SKIN_MESSAGE, type SkinMode } from './berberine-skin-setting.ts'
// berberine-trim: added import; window_manager.tools. The Host asks Electron main for the screenshot of a widget page.
import { parseScreenshotRequest, SCREENSHOT_MESSAGE, type ScreenshotAnswer } from './berberine-screenshot-protocol.ts'
// berberine-trim: added import; main_widget.widgets.list. The Host asks Electron main to bring a window to the front.
import { FRONT_MESSAGE, parseFrontRequest } from './berberine-window-front-protocol.ts'
import type { WindowUseMessage } from './berberine-window-use.ts'
// berberine-trim: added import; window_manager.shortcuts. The Host passes the requests of the section Shortcuts.
import { parseShortcutsRequest, SHORTCUTS_MESSAGE, type ShortcutsAnswer, type ShortcutsOp, type ShortcutsRequest } from './berberine-shortcuts.ts'
import { parsePluginOperationRecord, type PluginOperationRecord, type PluginOperationRunId } from '@deepseek-ai/dsh-plugin-manager/diagnostic'

/** The parts of a spawned Host process a {@link DesktopHostChannel} uses; a `ChildProcess` satisfies it. */
export interface DesktopHostChild {
  readonly pid?: number | undefined
  readonly connected: boolean
  send(message: Serializable, callback?: (error: Error | null) => void): boolean
  kill(signal?: NodeJS.Signals): boolean
}

/**
 * An additional message exchange over one Host process's IPC channel, owned by a Main feature.
 * `attach` runs once per spawned Host before any message arrives.
 */
export interface DesktopHostChannel {
  /**
   * @param child - The spawned Host process; the channel sends on it only while it is connected.
   * @param host - `fail` reports an unexpected Host failure; `stopping` is true once Main requested teardown.
   * @returns Receiver offered every Host message first; true claims the message, false leaves it to the shell events.
   */
  attach(child: DesktopHostChild, host: { fail(error: Error): void; stopping(): boolean }): (message: unknown) => boolean
}

interface ReadyEvent {
  readonly type: 'ready'
  readonly url: string
  readonly injections?: readonly unknown[] | undefined
}

interface FatalEvent {
  readonly type: 'fatal'
  readonly message: string
  /** The Host's complete inspected error: stack, enumerable properties, cause chain. */
  readonly diagnostic?: string
}

interface PlatformSessionEvent {
  readonly type: 'platform-session'
  readonly session: PlatformSession | null
}

// berberine-trim: safe_host.port. The MCP row tells Electron main its port, nonce, and forward secret, or null when it goes.
// type DesktopHostEvent = ReadyEvent | FatalEvent | PlatformSessionEvent | {
/**
 * The berberine events: the MCP row state (`safe_host.port`), a request for the render check of a built page
 * (`agent_library.build_gate.render`), and the page state of the widgets (`agent_library.serving.changes`).
 */
// berberine-trim: agent_library.serving. The page state of the widgets is one more event.
// type BerberineHostEvent = { readonly type: 'berberine-mcp'; readonly mcp: HostMcp | null }
//   | { readonly type: 'berberine-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
// berberine-trim: main_widget.settings. The request of the login item is one more event.
// type BerberineHostEvent = { readonly type: 'berberine-mcp'; readonly mcp: HostMcp | null }
//   | { readonly type: 'berberine-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
//   | { readonly type: 'berberine-pages'; readonly root: string; readonly pages: Readonly<Record<string, string>> }
// berberine-trim: window_manager.tools. The request of the screenshot of a widget page is one more event.
// type BerberineHostEvent = { readonly type: 'berberine-mcp'; readonly mcp: HostMcp | null }
//   | { readonly type: 'berberine-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
//   | { readonly type: 'berberine-pages'; readonly root: string; readonly pages: Readonly<Record<string, string>> }
//   | { readonly type: 'berberine-login-item'; readonly callId: number; readonly open: boolean | null }
// berberine-trim: main_widget.panel. The quit request of the Quit control of the panel is one more event.
// type BerberineHostEvent = { readonly type: 'berberine-mcp'; readonly mcp: HostMcp | null }
//   | { readonly type: 'berberine-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
//   | { readonly type: 'berberine-pages'; readonly root: string; readonly pages: Readonly<Record<string, string>> }
//   | { readonly type: 'berberine-login-item'; readonly callId: number; readonly open: boolean | null }
//   | { readonly type: 'berberine-screenshot'; readonly callId: number; readonly slug: string }
// berberine-trim: window_manager.shortcuts. The request of the section Shortcuts is one more event.
// type BerberineHostEvent = { readonly type: 'berberine-mcp'; readonly mcp: HostMcp | null }
//   | { readonly type: 'berberine-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
//   | { readonly type: 'berberine-pages'; readonly root: string; readonly pages: Readonly<Record<string, string>> }
//   | { readonly type: 'berberine-login-item'; readonly callId: number; readonly open: boolean | null }
//   | { readonly type: 'berberine-screenshot'; readonly callId: number; readonly slug: string }
//   | { readonly type: 'berberine-quit'; readonly callId: number }
type BerberineHostEvent = { readonly type: 'berberine-mcp'; readonly mcp: HostMcp | null }
  | { readonly type: 'berberine-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
  | { readonly type: 'berberine-watchers'; readonly watchers: WatchersBySlug }
  | { readonly type: 'berberine-pages'; readonly root: string; readonly pages: Readonly<Record<string, string>> }
  | { readonly type: 'berberine-login-item'; readonly callId: number; readonly open: boolean | null }
  | { readonly type: 'berberine-screenshot'; readonly callId: number; readonly slug: string }
  | { readonly type: 'berberine-quit'; readonly callId: number }
  | ({ readonly type: 'berberine-shortcuts' } & ShortcutsRequest)
  // berberine-trim: added member; main_widget.widgets.list. The front request of a row click of the panel.
  | { readonly type: 'berberine-window-front'; readonly callId: number; readonly slug: string }
  // berberine-trim: added member; skins.switch. A change of the skin setting.
  | { readonly type: 'berberine-skin'; readonly callId: number; readonly mode: SkinMode }

// berberine-trim: agent_library.build_gate.render. The berberine events are one type, with the render check.
// type DesktopHostEvent = ReadyEvent | FatalEvent | PlatformSessionEvent
//   | { readonly type: 'berberine-mcp'; readonly mcp: HostMcp | null } | {
type DesktopHostEvent = ReadyEvent | FatalEvent | PlatformSessionEvent | BerberineHostEvent | {
  readonly type: 'starting'
  readonly runId: PluginOperationRunId
} | { readonly type: 'shutdown-complete' } | {
  readonly type: 'file-drag-resource'
  readonly requestId: number
  readonly resource: { readonly path: string; readonly sha256: string; readonly size: number } | null
  readonly error?: string
} | {
  readonly type: 'update-tasks'
  readonly requestId: number
  readonly active: boolean
  readonly error?: string
} | {
  readonly type: 'quit-inspection'
  readonly requestId: number
  readonly activeTasks: boolean
  readonly scheduledTasks: boolean
  readonly error?: string
}

/** Correlated answer to one shell control request. */
type DesktopHostControlResponse = Extract<DesktopHostEvent, { readonly requestId: number }>

/** What quitting now would affect, as reported by the Host. */
export interface DesktopQuitInspection {
  readonly activeTasks: boolean
  readonly scheduledTasks: boolean
}

/** Quit inspection deadline; a slower Host counts as unknown work and the shell asks before quitting. */
export const QUIT_INSPECTION_DEADLINE_MS = 2_000

const MAX_HOST_DIAGNOSTIC_CHARS = 64 * 1024
const runIdSchema = z.uuid()

function isOwnedHostUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:')
      && url.hostname === '127.0.0.1' && url.username === '' && url.password === ''
      && url.pathname === '/' && url.search === '' && url.hash === ''
  } catch (_invalidUrl) {
    return false
  }
}

function isDesktopHostEvent(message: unknown): message is DesktopHostEvent {
  if (typeof message !== 'object' || message === null || !('type' in message)) return false
  const candidate = message as Record<string, unknown>
  switch (candidate.type) {
    case 'starting':
      return runIdSchema.safeParse(candidate.runId).success
    case 'shutdown-complete':
      return true
    // berberine-trim: added case; safe_host.port.
    case 'berberine-mcp':
      return candidate.mcp === null || isHostMcp(candidate.mcp)
    // berberine-trim: added case; agent_library.build_gate.render.
    case 'berberine-render-check':
      return Number.isSafeInteger(candidate.checkId) && parseRenderCheckJob(candidate.check) !== undefined
    // berberine-trim: header_presence.
    case 'berberine-watchers':
      return watchersSchema.safeParse(candidate.watchers).success
    // berberine-trim: added case; agent_library.serving.
    case 'berberine-pages':
      return parseWidgetPages(candidate) !== undefined
    // berberine-trim: added case; main_widget.settings.
    case LOGIN_ITEM_MESSAGE:
      return parseLoginItemRequest(candidate) !== undefined
    // berberine-trim: added case; window_manager.tools.
    case SCREENSHOT_MESSAGE:
      return parseScreenshotRequest(candidate) !== undefined
    // berberine-trim: added case; main_widget.panel.
    case QUIT_MESSAGE:
      return parseQuitRequest(candidate) !== undefined
    // berberine-trim: added case; window_manager.shortcuts.
    case SHORTCUTS_MESSAGE:
      return parseShortcutsRequest(candidate) !== undefined
    // berberine-trim: added case; main_widget.widgets.list.
    case FRONT_MESSAGE:
      return parseFrontRequest(candidate) !== undefined
    // berberine-trim: added case; skins.switch.
    case SKIN_MESSAGE:
      return parseSkinRequest(candidate) !== undefined
    case 'ready':
      return isOwnedHostUrl(candidate.url)
    case 'platform-session': {
      const session = candidate.session
      if (session === null) return true
      if (typeof session !== 'object' || !('origin' in session) || !('token' in session)
        || typeof session.origin !== 'string' || typeof session.token !== 'string' || session.token.length === 0) return false
      if (!('userId' in session) || (session.userId !== null
        && (typeof session.userId !== 'string' || session.userId.length === 0))) return false
      if ('embeddedPageDist' in session && typeof session.embeddedPageDist !== 'string') return false
      if ('requestHeaders' in session && (typeof session.requestHeaders !== 'object' || session.requestHeaders === null
        || Array.isArray(session.requestHeaders)
        || Object.entries(session.requestHeaders).some(([name, value]) => typeof value !== 'string'
          || name !== name.toLowerCase() || /[\r\n]/.test(value)
          || ['authorization', 'x-dsh-auth-token', 'host', 'content-length', 'transfer-encoding', 'connection', 'content-type'].includes(name)))) return false
      try {
        const url = new URL(session.origin)
        return url.origin === session.origin && !url.username && !url.password
          && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
      } catch { return false }
    }
    case 'fatal':
      return typeof candidate.message === 'string' && (candidate.diagnostic === undefined || typeof candidate.diagnostic === 'string')
    case 'update-tasks':
      return Number.isSafeInteger(candidate.requestId) && typeof candidate.active === 'boolean'
        && (candidate.error === undefined || typeof candidate.error === 'string')
    case 'file-drag-resource': {
      const resource = candidate.resource
      return Number.isSafeInteger(candidate.requestId) && (candidate.error === undefined || typeof candidate.error === 'string')
        && (resource === null || (typeof resource === 'object' && 'path' in resource && typeof resource.path === 'string'
          && 'sha256' in resource && typeof resource.sha256 === 'string' && /^[a-f0-9]{64}$/u.test(resource.sha256)
          && 'size' in resource && typeof resource.size === 'number' && Number.isSafeInteger(resource.size) && resource.size >= 0))
    }
    case 'quit-inspection':
      return Number.isSafeInteger(candidate.requestId) && typeof candidate.activeTasks === 'boolean'
        && typeof candidate.scheduledTasks === 'boolean' && (candidate.error === undefined || typeof candidate.error === 'string')
    default:
      return false
  }
}

async function exitsWithin(exit: Promise<void>, milliseconds: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => { resolve(false) }, milliseconds)
    timer.unref()
  })
  try {
    return await Promise.race([exit.then(() => true), timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Host readiness plus the parent-owned credential used only by the main process. */
export interface DesktopHostReady {
  readonly url: string
  readonly injections?: readonly unknown[] | undefined
  /** Cookie header for the owned Host; synthesized locally and never received from the renderer. */
  readonly authenticationCookie: string
}

/** The child has exited, but task teardown did not finish successfully. */
export class DesktopHostUncleanExitError extends Error {}

/**
 * A Host failure reported over IPC before the process exited. `message` is what
 * the Host chose to show; `diagnostic` is its complete inspected error, kept
 * separately so a crash report can print it verbatim instead of a string escaped
 * inside another error's properties.
 */
export class DesktopHostFatalError extends Error {
  readonly #diagnostic: string | undefined

  /**
   * @param message - The Host's failure message.
   * @param diagnostic - The Host's inspected error, when the Host supplied one.
   */
  constructor(message: string, diagnostic: string | undefined) {
    super(message)
    this.#diagnostic = diagnostic
  }

  /** The Host's inspected error; a getter so `util.inspect` of this error does not repeat it as an escaped property. */
  get diagnostic(): string | undefined { return this.#diagnostic }
}

/** Launch configuration and Main-process listeners for one Desktop Host. */
export interface DesktopHostProcessOptions {
  /** Loopback inspector port for workspace development. */
  readonly inspectPort?: number | undefined
  /** Environment inherited by the Host and its plugin subprocesses. Defaults to the current process environment. */
  readonly environment?: NodeJS.ProcessEnv
  /** Dependency payload exposed to the profile as `DSH_PRIMARY_RUNTIME`. */
  readonly primaryRuntime?: string
  /** Bundled pnpm entry and Node launcher directory, scoped to package operations. */
  readonly packageManager?: { readonly pnpm: string; readonly nodeBin: string }
  /** Absolute path of the receiver preinstalled by Desktop. */
  readonly frameReceiverPath?: string
  /** Receives the first unexpected child failure, including after readiness. */
  readonly onFailure?: ((error: Error) => void) | undefined
  /** Private credential updates for embedded Platform views. */
  readonly onPlatformSession?: (session: PlatformSession | null) => void
  /** Diagnostic sink; malformed records are ignored without failing the Host. */
  readonly onPluginOperation?: (record: PluginOperationRecord) => void
  /** Feature exchanges attached before the spawned Host sends its first message. */
  readonly channels?: readonly DesktopHostChannel[]
  // berberine-trim: header_presence.
  readonly onWatchers?: (watchers: WatchersBySlug) => void
  // berberine-trim: added option; safe_host.port. Receives the MCP row state of this Host, and null at its exit.
  readonly onMcp?: (mcp: HostMcp | null) => void
  // berberine-trim: added option; agent_library.build_gate.render. Runs the render check that the Host asks for.
  readonly onRenderCheck?: (check: RenderCheckJob) => Promise<RenderCheckResult>
  // berberine-trim: added option; agent_library.serving. Receives the page state of the widgets.
  readonly onPages?: (pages: WidgetPages) => void
  // berberine-trim: added option; main_widget.settings. Reads or sets the login item that the Host asks for.
  readonly onLoginItem?: (open: boolean | null) => LoginItemAnswer
  // berberine-trim: added option; window_manager.tools. Captures the page of the widget window that the Host asks for.
  readonly onScreenshot?: (slug: string) => Promise<ScreenshotAnswer>
  // berberine-trim: added option; main_widget.panel. Quits through the same function as the menu item Quit.
  readonly onQuit?: () => void
  // berberine-trim: added option; window_manager.shortcuts. Runs one request of the section Shortcuts.
  readonly onShortcuts?: (request: ShortcutsOp) => Promise<ShortcutsAnswer>
  // berberine-trim: added option; main_widget.widgets.list. Brings the widget window of a slug to the front with focus.
  readonly onFront?: (slug: string) => boolean
  // berberine-trim: added option; skins.switch. Sets the theme source to the skin setting.
  readonly onSkin?: (mode: SkinMode) => void
  // berberine-trim: added option; startup_telemetry.log_file. Gets each line of the stdout and the stderr of the Host.
  readonly onOutputLine?: (source: 'host' | 'host-err', line: string) => void
  // berberine-trim: added option; startup_telemetry.timeline.host. Gets the `mark` of each `berberine-startup` message.
  readonly onStartupMark?: (mark: unknown) => void
}

/** One Web backend running under the Electron executable in Node mode. */
export class DesktopHostProcess {
  readonly #authentication = new DesktopParentAuthentication()
  private runId: PluginOperationRunId | undefined
  private child: ChildProcess | undefined
  private readyResolve!: (ready: DesktopHostReady) => void
  private readyReject!: (error: Error) => void
  private readonly readyPromise = new Promise<DesktopHostReady>((resolve, reject) => {
    this.readyResolve = resolve
    this.readyReject = reject
  })
  private exitPromise: Promise<void> | undefined
  private stderr = ''
  private failureReported = false
  private stopping = false
  private shutdownCompleted = false
  private nextControlId = 1
  private readonly controlRequests = new Map<number, {
    resolve: (response: DesktopHostControlResponse) => void
    reject: (error: Error) => void
  }>()

  /**
   * @param node - Absolute Electron executable in Node mode.
   * @param runtimeDir - Immutable packages carried by the current application.
   * @param projectDir - Desktop plugin profile and child working directory.
   * @param options - Launch configuration and listeners for this child.
   */
  constructor(
    private readonly node: string,
    private readonly runtimeDir: string,
    private readonly projectDir: string,
    private readonly options: DesktopHostProcessOptions = {},
  ) {}

  /**
   * Start this child once and await its Web application URL.
   * @returns Ready facts supplied by the child after application startup.
   */
  async start(): Promise<DesktopHostReady> {
    if (this.child !== undefined) return this.readyPromise
    const entry = join(this.runtimeDir, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'index.js')
    const { inspectPort, primaryRuntime, packageManager, frameReceiverPath, environment = process.env, channels = [] } = this.options
    const child = spawn(this.node, [
      '--expose-internals',
      // berberine-trim: memory_use.host_heap; added line. The Host gives memory back early instead of keeping it.
      '--optimize-for-size',
      ...(inspectPort === undefined ? [] : [`--inspect=127.0.0.1:${String(inspectPort)}`]),
      entry,
      this.runtimeDir,
      this.projectDir,
      // Empty asks the Host for the payload beside its runtime directory, so that layout has one owner.
      primaryRuntime ?? '',
      ...packageManager === undefined ? [] : [packageManager.pnpm, packageManager.nodeBin],
      ...(frameReceiverPath === undefined ? [] : ['--frame-receiver-path', frameReceiverPath]),
    ], {
      cwd: this.projectDir,
      env: desktopNodeEnvironment(this.node, undefined, environment),
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    })
    this.child = child
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => { this.stderr = (this.stderr + chunk).slice(-MAX_HOST_DIAGNOSTIC_CHARS) })
    child.stdout?.pipe(process.stdout)
    // berberine-trim: added lines; startup_telemetry.log_file. The stdout still goes to the stdout of Electron main.
    const { onOutputLine } = this.options
    if (onOutputLine !== undefined) {
      if (child.stdout !== null) createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => { onOutputLine('host', line) })
      if (child.stderr !== null) createInterface({ input: child.stderr, crlfDelay: Infinity }).on('line', (line) => { onOutputLine('host-err', line) })
    }
    const receivers = channels.map(channel => channel.attach(child, {
      fail: (error) => { this.fail(error) },
      stopping: () => this.stopping,
    }))
    child.on('message', (message: unknown) => {
      if (typeof message === 'object' && message !== null && 'type' in message && message.type === 'plugin-operation') {
        const record = 'record' in message ? parsePluginOperationRecord(message.record) : undefined
        if (record !== undefined && record.runId === this.runId) {
          try { this.options.onPluginOperation?.(record) }
          catch (_error) {
            // Diagnostic persistence cannot invalidate the Host's business IPC channel.
            console.error('desktop plugin operation diagnostic sink failed')
          }
        }
        return
      }
      // berberine-trim: added branch; startup_telemetry.timeline.host. The timeline parses the mark and drops a mark that
      // does not parse, so a bad mark never fails the Host.
      if (typeof message === 'object' && message !== null && 'type' in message && message.type === STARTUP_MESSAGE) {
        this.options.onStartupMark?.('mark' in message ? message.mark : undefined)
        return
      }
      if (receivers.some(receive => receive(message))) return
      if (!isDesktopHostEvent(message)) {
        this.fail(new Error('dsh desktop host sent an invalid IPC event'))
        child.kill('SIGTERM')
        return
      }
      if (message.type === 'starting') {
        if (this.runId === undefined && !this.failureReported && !this.stopping) {
          this.runId = message.runId
          void this.#authentication.deliver(child).catch((error: unknown) => {
            this.fail(error instanceof Error ? error : new Error(String(error)))
            child.kill('SIGTERM')
          })
        }
      }
      else if (message.type === 'ready') {
        void this.#authentication.readyCookie().then((authenticationCookie) => {
          if (this.failureReported || this.stopping) return
          this.readyResolve({ url: message.url, injections: message.injections, authenticationCookie })
        }, (error: unknown) => {
          this.fail(error instanceof Error ? error : new Error(String(error)))
          child.kill('SIGTERM')
        })
      }
      else if (message.type === 'platform-session') this.options.onPlatformSession?.(message.session)
      // berberine-trim: added branch; safe_host.port.
      else if (message.type === 'berberine-mcp') this.options.onMcp?.(message.mcp)
      // berberine-trim: added branch; agent_library.build_gate.render.
      else if (message.type === 'berberine-render-check') {
        const check = parseRenderCheckJob(message.check)
        if (check !== undefined) this.renderCheck(child, message.checkId, check)
      }
      // berberine-trim: header_presence.
      else if (message.type === 'berberine-watchers') this.options.onWatchers?.(message.watchers)
      // berberine-trim: added branch; agent_library.serving.
      else if (message.type === 'berberine-pages') {
        const pages = parseWidgetPages(message)
        if (pages !== undefined) this.options.onPages?.(pages)
      }
      // berberine-trim: added branch; main_widget.settings.
      else if (message.type === 'berberine-login-item') this.loginItem(child, message.callId, message.open)
      // berberine-trim: added branch; window_manager.tools.
      else if (message.type === 'berberine-screenshot') this.screenshot(child, message.callId, message.slug)
      // berberine-trim: added branch; main_widget.panel.
      else if (message.type === 'berberine-quit') this.quitApp(child, message.callId)
      // berberine-trim: added branch; window_manager.shortcuts.
      else if (message.type === 'berberine-shortcuts') {
        const request = parseShortcutsRequest(message)
        if (request !== undefined) this.shortcuts(child, request)
      }
      // berberine-trim: added branch; main_widget.widgets.list.
      else if (message.type === 'berberine-window-front') {
        const front = this.options.onFront?.(message.slug) ?? false
        // A Host that exited during the call gets no answer.
        if (child.connected) child.send({ type: FRONT_MESSAGE, callId: message.callId, front }, (_error) => {})
      }
      // berberine-trim: added branch; skins.switch.
      else if (message.type === SKIN_MESSAGE) {
        const request = parseSkinRequest(message)
        if (request !== undefined) {
          this.options.onSkin?.(request.mode)
          // A Host that exited during the call gets no answer.
          if (child.connected) child.send({ type: SKIN_MESSAGE, callId: request.callId, ok: this.options.onSkin !== undefined }, (_error) => {})
        }
      }
      else if (message.type === 'shutdown-complete') {
        if (this.stopping) this.shutdownCompleted = true
        else this.fail(new Error('dsh desktop host acknowledged an unrequested shutdown'))
      }
      else if (message.type === 'fatal') this.fail(new DesktopHostFatalError(message.message, message.diagnostic))
      else {
        const request = this.controlRequests.get(message.requestId)
        if (message.error === undefined) request?.resolve(message)
        else request?.reject(new Error(message.error))
      }
    })
    child.once('error', (error) => { this.fail(error) })
    this.exitPromise = new Promise<void>((resolve) => {
      // berberine-trim: widget_phase2.isolation.watchdog. The exit failure also carries the code and the signal, so the
      // supervisor can tell an out-of-memory abort from another exit.
      // child.once('close', (code) => {
      child.once('close', (code, signal) => {
        // berberine-trim: safe_host.port. Electron main keeps the port file across a Host restart; the gap answers 503.
        // removeDeadMcpPortFile(child.pid, this.environment)
        this.options.onMcp?.(null)
        const suffix = this.stderr.trim() === '' ? '' : `: ${this.stderr.trim()}`
        // berberine-trim: widget_phase2.isolation.blame. The exit failure carries the child pid, so the supervisor
        // matches only the crash record of this Host.
        // if (code !== 0 && code !== null) this.fail(new Error(`dsh desktop host exited with ${String(code)}${suffix}`))
        // else this.fail(new Error(`dsh desktop host stopped${suffix}`))
        const exited = code !== 0 && code !== null ? new Error(`dsh desktop host exited with ${String(code)}${suffix}`) : new Error(`dsh desktop host stopped${suffix}`)
        this.fail(Object.assign(exited, { hostPid: child.pid, hostCode: code, hostSignal: signal }))
        resolve()
      })
    })
    return this.readyPromise
  }

  /**
   * berberine `agent_library.build_gate.render`: run one render check and send its result to the Host. A Host with
   * no handler here gets a failed result, so its install stops with a diagnostic.
   * @param child - the Host process that asked.
   * @param checkId - the id of the request, echoed in the answer.
   * @param check - the parsed check.
   */
  private renderCheck(child: ChildProcess, checkId: number, check: RenderCheckJob): void {
    const run = this.options.onRenderCheck ?? ((): Promise<RenderCheckResult> => Promise.resolve({ ok: false, diagnostics: ['load-failed: Electron main has no render check'], warnings: [] }))
    void run(check).catch((error: unknown): RenderCheckResult => ({
      ok: false, diagnostics: [`load-failed: ${error instanceof Error ? error.message : String(error)}`], warnings: [],
    })).then((result) => {
      // A Host that exited during the check gets no answer.
      if (child.connected) child.send({ type: 'berberine-render-check', checkId, result }, (_error) => {})
    })
  }

  tell(message: WindowUseMessage): void {
    if (this.child?.connected === true && !this.stopping) this.child.send(message, (_error) => {})
  }

  /**
   * berberine `main_widget.settings`: read or set the login item and send the answer to the Host. A Host with no
   * handler here gets a refusal, so its Settings tab shows that the login item is not there.
   * @param child - the Host process that asked.
   * @param callId - the id of the request, echoed in the answer.
   * @param open - null to read, or the value to set.
   */
  private loginItem(child: ChildProcess, callId: number, open: boolean | null): void {
    const answer: LoginItemAnswer = this.options.onLoginItem?.(open) ?? { ok: false, code: 'login-item-failed', message: 'Electron main has no login item' }
    // A Host that exited during the call gets no answer.
    if (child.connected) child.send({ type: LOGIN_ITEM_MESSAGE, callId, answer }, (_error) => {})
  }

  /**
   * berberine `window_manager.shortcuts.change`: run one request of the section Shortcuts and send the answer to the
   * Host. A Host with no handler here gets a refusal, so the section shows that the shortcuts are not there.
   * @param child - the Host process that asked.
   * @param request - the parsed request, with the id that the answer echoes.
   */
  private shortcuts(child: ChildProcess, request: ShortcutsRequest): void {
    const { callId, ...op } = request
    const run = this.options.onShortcuts
    const unavailable = { ok: false, code: 'unavailable', message: 'Electron main has no shortcuts' } as const
    void (run === undefined ? Promise.resolve(unavailable) : run(op).catch((error: unknown) => ({
      ...unavailable, message: `the shortcuts failed: ${error instanceof Error ? error.message : String(error)}`,
    }))).then((answer) => {
      // A Host that exited during the call gets no answer.
      if (child.connected) child.send({ type: SHORTCUTS_MESSAGE, callId, answer }, (_error) => {})
    })
  }

  /**
   * berberine `main_widget.panel`: quit through `onQuit`, the same function as the menu item Quit of the menu bar icon,
   * and answer the Host. The confirmation of `before-quit` stays in Electron main. A Host with no handler here gets a
   * refusal.
   * @param child - the Host process that asked.
   * @param callId - the id of the request, echoed in the answer.
   */
  private quitApp(child: ChildProcess, callId: number): void {
    const answer = runQuit(this.options.onQuit)
    // A Host that exited during the call gets no answer.
    if (child.connected) child.send({ type: QUIT_MESSAGE, callId, ...answer }, (_error) => {})
  }

  /**
   * berberine `window_manager.tools`: capture the page of the widget window of `slug` and send the answer to the Host.
   * A Host with no handler here gets `no-window`, so the tool tells the agent that no window is there.
   * @param child - the Host process that asked.
   * @param callId - the id of the request, echoed in the answer.
   * @param slug - the slug of the widget window.
   */
  private screenshot(child: ChildProcess, callId: number, slug: string): void {
    const run = this.options.onScreenshot ?? ((): Promise<ScreenshotAnswer> => Promise.resolve({ ok: false, code: 'no-window', message: 'Electron main has no widget windows' }))
    void run(slug).catch((error: unknown): ScreenshotAnswer => ({
      ok: false, code: 'capture-failed', message: error instanceof Error ? error.message : String(error),
    })).then((answer) => {
      // A Host that exited during the capture gets no answer.
      if (child.connected) child.send({ type: SCREENSHOT_MESSAGE, callId, answer }, (_error) => {})
    })
  }

  /**
   * Inspect active work or lock request admission for update handoff.
   * @param action - Read-only inspection, admission lock, or recovery unlock.
   * @returns Whether live tasks would be affected. Locking drains admitted API writes before inspecting tasks;
   * an unanswered drain fails at the control-request deadline without authorizing installation.
   */
  async updateTasks(action: 'inspect' | 'lock' | 'unlock'): Promise<boolean> {
    const response = await this.control({ type: 'update-tasks', action }, 10_000, 'desktop update: task inspection timed out', 'desktop update')
    if (response.type !== 'update-tasks') throw new Error('desktop update: Host answered with a different control response')
    return response.active
  }

  /**
   * Ask the Host what quitting now would interrupt.
   * @returns Active tasks and armed scheduled reminders; rejects when the Host is unavailable or misses
   * {@link QUIT_INSPECTION_DEADLINE_MS}, and the shell then asks before quitting.
   */
  async inspectQuit(): Promise<DesktopQuitInspection> {
    const response = await this.control({ type: 'quit-inspection' }, QUIT_INSPECTION_DEADLINE_MS, 'desktop quit: inspection timed out', 'desktop quit')
    if (response.type !== 'quit-inspection') throw new Error('desktop quit: Host answered with a different control response')
    return { activeTasks: response.activeTasks, scheduledTasks: response.scheduledTasks }
  }

  /**
   * @param address - Session-scoped file reference.
   * @param signal - preparation cancellation.
   * @returns privately authorized local resource, or null when nonlocal.
   */
  async resolveDragResource(address: string, signal?: AbortSignal): Promise<
    { readonly path: string; readonly sha256: string; readonly size: number } | null
  > {
    const response = await this.control({ type: 'file-drag-resource', address }, 12_000, 'File drag authorization timed out', 'file drag', signal)
    if (response.type !== 'file-drag-resource') throw new Error('Host returned a different control response')
    return response.resource
  }

  private async control(
    request: { readonly type: 'update-tasks'; readonly action: 'inspect' | 'lock' | 'unlock' } | { readonly type: 'quit-inspection' }
      | { readonly type: 'file-drag-resource'; readonly address: string },
    deadlineMs: number, deadlineMessage: string, operation: string, signal?: AbortSignal,
  ): Promise<DesktopHostControlResponse> {
    const child = this.child
    if (child === undefined || !child.connected || this.failureReported || this.stopping) {
      throw new Error(`${operation}: Host is unavailable`)
    }
    signal?.throwIfAborted()
    const requestId = this.nextControlId++
    let timer: ReturnType<typeof setTimeout> | undefined
    const abort = (): void => {
      if (request.type === 'file-drag-resource' && child.connected) child.send({ type: 'file-drag-cancel', requestId }, (_error) => {
        // The request still rejects locally if the Host has disconnected.
      })
      const reason: unknown = signal?.reason
      this.controlRequests.get(requestId)?.reject(reason instanceof Error ? reason : new Error(deadlineMessage))
    }
    try {
      return await new Promise<DesktopHostControlResponse>((resolve, reject) => {
        this.controlRequests.set(requestId, { resolve, reject })
        timer = setTimeout(abort, deadlineMs)
        signal?.addEventListener('abort', abort, { once: true })
        child.send({ ...request, requestId }, (error) => { if (error !== null) reject(error) })
      })
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      this.controlRequests.delete(requestId)
    }
  }

  /**
   * Request teardown and await child exit, escalating termination when needed.
   * @param requireGraceful - Reject update handoff after forced termination or unsuccessful child exit.
   * @returns Completion of owned process teardown. DesktopHostUncleanExitError confirms exit but refuses installation;
   * other failures do not confirm exit.
   */
  async stop(requireGraceful = false): Promise<void> {
    const child = this.child
    if (child === undefined) return
    this.stopping = true
    this.options.onPlatformSession?.(null)
    if (child.connected) child.send({ type: 'shutdown' }, (error) => { if (error !== null) this.fail(error) })
    const exited = this.exitPromise ?? Promise.resolve()
    const graceful = await exitsWithin(exited, 10_000)
    if (!graceful) child.kill('SIGTERM')
    if (!await exitsWithin(exited, 5_000)) {
      child.kill('SIGKILL')
      if (!await exitsWithin(exited, 5_000)) {
        throw new Error('dsh desktop host did not exit after SIGKILL')
      }
    }
    this.child = undefined
    if (requireGraceful && (!graceful || child.exitCode !== 0 || !this.shutdownCompleted)) {
      // This diagnostic reaches expandable UI; arbitrary plugin stderr can contain credentials.
      throw new DesktopHostUncleanExitError(`desktop update: Host did not complete graceful task teardown (exit ${String(child.exitCode)}, signal ${String(child.signalCode)}, shutdown acknowledged ${String(this.shutdownCompleted)}, graceful deadline exceeded ${String(!graceful)})`)
    }
  }

  private fail(error: Error): void {
    if (this.runId !== undefined) Object.assign(error, { hostRunId: this.runId })
    // berberine-trim: added lines; widget_fv.crash. Each failure of the child carries its pid, also the IPC `fatal`
    // event that comes before the exit, so the supervisor matches the records of this Host and discards its provisional record.
    const hostPid = this.child?.pid
    if (hostPid !== undefined && !('hostPid' in error)) Object.assign(error, { hostPid })
    this.options.onPlatformSession?.(null)
    this.readyReject(error)
    for (const request of this.controlRequests.values()) request.reject(error)
    this.controlRequests.clear()
    if (!this.failureReported && !this.stopping) {
      this.failureReported = true
      try { this.options.onFailure?.(error) } catch (listenerError) {
        console.error('desktop host failure listener failed', listenerError)
      }
    }
  }
}
