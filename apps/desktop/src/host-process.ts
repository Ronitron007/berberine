/** Electron Node-mode child lifecycle for the shared Web application. */

import { spawn, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { z } from 'zod'
import type { PlatformSession } from '@deepseek-ai/dsh-deepseek-account'
import { desktopNodeEnvironment } from './node-environment.ts'
// deepwidgets-trim: safe_host.port. Electron main owns the MCP port file now, so a Host exit does not remove it.
// import { removeDeadMcpPortFile } from './deepwidgets-port-file.ts'
import { isHostMcp, type HostMcp } from './deepwidgets-mcp-port.ts'
// deepwidgets-trim: added import; agent_library.build_gate.render. The Host asks Electron main for the render check of a page.
import { parseRenderCheckJob, type RenderCheckJob, type RenderCheckResult } from './deepwidgets-render-check.ts'
// deepwidgets-trim: added import; agent_library.serving. The Host sends the page state of the widgets.
import { parseWidgetPages, type WidgetPages } from './deepwidgets-origin.ts'
// deepwidgets-trim: added import; main_widget.settings. The Host asks Electron main for the login item.
import { LOGIN_ITEM_MESSAGE, parseLoginItemRequest, type LoginItemAnswer } from './deepwidgets-login-item.ts'
// deepwidgets-trim: added import; main_widget.panel. The Host asks Electron main to quit.
import { QUIT_MESSAGE, parseQuitRequest } from './deepwidgets-quit.ts'
// deepwidgets-trim: added import; window_manager.tools. The Host asks Electron main for the screenshot of a widget page.
import { parseScreenshotRequest, SCREENSHOT_MESSAGE, type ScreenshotAnswer } from './deepwidgets-screenshot.ts'
import { parsePluginOperationRecord, type PluginOperationRecord, type PluginOperationRunId } from '@deepseek-ai/dsh-plugin-manager/diagnostic'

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

// deepwidgets-trim: safe_host.port. The MCP row tells Electron main its port, nonce, and forward secret, or null when it goes.
// type DesktopHostEvent = ReadyEvent | FatalEvent | PlatformSessionEvent | {
/**
 * The deepWidgets events: the MCP row state (`safe_host.port`), a request for the render check of a built page
 * (`agent_library.build_gate.render`), and the page state of the widgets (`agent_library.serving.changes`).
 */
// deepwidgets-trim: agent_library.serving. The page state of the widgets is one more event.
// type DeepwidgetsHostEvent = { readonly type: 'deepwidgets-mcp'; readonly mcp: HostMcp | null }
//   | { readonly type: 'deepwidgets-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
// deepwidgets-trim: main_widget.settings. The request of the login item is one more event.
// type DeepwidgetsHostEvent = { readonly type: 'deepwidgets-mcp'; readonly mcp: HostMcp | null }
//   | { readonly type: 'deepwidgets-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
//   | { readonly type: 'deepwidgets-pages'; readonly root: string; readonly pages: Readonly<Record<string, string>> }
// deepwidgets-trim: window_manager.tools. The request of the screenshot of a widget page is one more event.
// type DeepwidgetsHostEvent = { readonly type: 'deepwidgets-mcp'; readonly mcp: HostMcp | null }
//   | { readonly type: 'deepwidgets-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
//   | { readonly type: 'deepwidgets-pages'; readonly root: string; readonly pages: Readonly<Record<string, string>> }
//   | { readonly type: 'deepwidgets-login-item'; readonly callId: number; readonly open: boolean | null }
type DeepwidgetsHostEvent = { readonly type: 'deepwidgets-mcp'; readonly mcp: HostMcp | null }
  | { readonly type: 'deepwidgets-render-check'; readonly checkId: number; readonly check: RenderCheckJob }
  | { readonly type: 'deepwidgets-pages'; readonly root: string; readonly pages: Readonly<Record<string, string>> }
  | { readonly type: 'deepwidgets-login-item'; readonly callId: number; readonly open: boolean | null }
  | { readonly type: 'deepwidgets-quit'; readonly callId: number }
  | { readonly type: 'deepwidgets-screenshot'; readonly callId: number; readonly slug: string }

// deepwidgets-trim: agent_library.build_gate.render. The deepWidgets events are one type, with the render check.
// type DesktopHostEvent = ReadyEvent | FatalEvent | PlatformSessionEvent
//   | { readonly type: 'deepwidgets-mcp'; readonly mcp: HostMcp | null } | {
type DesktopHostEvent = ReadyEvent | FatalEvent | PlatformSessionEvent | DeepwidgetsHostEvent | {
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

function isDesktopHostEvent(message: unknown): message is DesktopHostEvent {
  if (typeof message !== 'object' || message === null || !('type' in message)) return false
  const candidate = message as Record<string, unknown>
  switch (candidate.type) {
    case 'starting':
      return runIdSchema.safeParse(candidate.runId).success
    case 'shutdown-complete':
      return true
    // deepwidgets-trim: added case; safe_host.port.
    case 'deepwidgets-mcp':
      return candidate.mcp === null || isHostMcp(candidate.mcp)
    // deepwidgets-trim: added case; agent_library.build_gate.render.
    case 'deepwidgets-render-check':
      return Number.isSafeInteger(candidate.checkId) && parseRenderCheckJob(candidate.check) !== undefined
    // deepwidgets-trim: added case; agent_library.serving.
    case 'deepwidgets-pages':
      return parseWidgetPages(candidate) !== undefined
    // deepwidgets-trim: added case; main_widget.settings.
    case LOGIN_ITEM_MESSAGE:
      return parseLoginItemRequest(candidate) !== undefined
    // deepwidgets-trim: added case; main_widget.panel.
    case QUIT_MESSAGE:
      return parseQuitRequest(candidate) !== undefined
    // deepwidgets-trim: added case; window_manager.tools.
    case SCREENSHOT_MESSAGE:
      return parseScreenshotRequest(candidate) !== undefined
    case 'ready':
      return typeof candidate.url === 'string'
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

/** Browser authentication URL reported by the running Web application. */
export interface DesktopHostReady {
  readonly url: string
  readonly injections?: readonly unknown[] | undefined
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

/** One Web backend running under the Electron executable in Node mode. */
export class DesktopHostProcess {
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
   * @param inspectPort - Optional loopback inspector port for workspace development.
   * @param environment - Environment inherited by the Host and its plugin subprocesses.
   * @param onFailure - Receives the first unexpected child failure, including after readiness.
   * @param primaryRuntime - Optional bundled dependency payload; when supplied, missing sibling
   *   `office-skills` resources fail Host startup.
   * @param packageManager - Bundled pnpm entry and Node launcher directory, scoped to package operations.
   * @param onPlatformSession - Private credential updates for embedded Platform views.
   * @param onPluginOperation - Optional diagnostic sink; malformed records are ignored without failing the Host.
   * @param onMcp - deepWidgets `safe_host.port`: the MCP row state of this Host, and null when the Host exits.
   * @param onRenderCheck - deepWidgets `agent_library.build_gate.render`: runs the render check of a built page.
   * @param onPages - deepWidgets `agent_library.serving.changes`: the page state of the widgets, at each change.
   * @param onLoginItem - deepWidgets `main_widget.settings`: reads or sets the login item that the Host asks for.
   * @param onQuit - deepWidgets `main_widget.panel`: quits through the same function as the menu bar.
   * @param onScreenshot - deepWidgets `window_manager.tools`: captures the page of the widget window of a slug.
   */
  constructor(
    private readonly node: string,
    private readonly runtimeDir: string,
    private readonly projectDir: string,
    private readonly inspectPort?: number,
    private readonly environment: NodeJS.ProcessEnv = process.env,
    private readonly onFailure?: (error: Error) => void,
    private readonly primaryRuntime?: string,
    private readonly packageManager?: { readonly pnpm: string; readonly nodeBin: string },

    private readonly onPlatformSession?: (session: PlatformSession | null) => void,
    private readonly onPluginOperation?: (record: PluginOperationRecord) => void,
    // deepwidgets-trim: added parameter; safe_host.port. Receives the MCP row state of this Host, and null at its exit.
    private readonly onMcp?: (mcp: HostMcp | null) => void,
    // deepwidgets-trim: added parameter; agent_library.build_gate.render. Runs the render check that the Host asks for.
    private readonly onRenderCheck?: (check: RenderCheckJob) => Promise<RenderCheckResult>,
    // deepwidgets-trim: added parameter; agent_library.serving. Receives the page state of the widgets.
    private readonly onPages?: (pages: WidgetPages) => void,
    // deepwidgets-trim: added parameter; main_widget.settings. Reads or sets the login item that the Host asks for.
    private readonly onLoginItem?: (open: boolean | null) => LoginItemAnswer,
    // deepwidgets-trim: added parameter; main_widget.panel. Quits through the same function as the menu bar.
    private readonly onQuit?: () => void,
    // deepwidgets-trim: added parameter; window_manager.tools. Captures the page of the widget window that the Host asks for.
    private readonly onScreenshot?: (slug: string) => Promise<ScreenshotAnswer>,
  ) {}

  /**
   * Start this child once and await its Web application URL.
   * @returns Ready facts supplied by the child after application startup.
   */
  async start(): Promise<DesktopHostReady> {
    if (this.child !== undefined) return this.readyPromise
    const entry = join(this.runtimeDir, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'index.js')
    const child = spawn(this.node, [
      '--expose-internals',
      ...(this.inspectPort === undefined ? [] : [`--inspect=127.0.0.1:${String(this.inspectPort)}`]),
      entry,
      this.runtimeDir,
      this.projectDir,
      this.primaryRuntime ?? join(this.runtimeDir, '..', 'runtime', 'primary-runtime'),
      ...this.packageManager === undefined ? [] : [this.packageManager.pnpm, this.packageManager.nodeBin],
    ], {
      cwd: this.projectDir,
      env: desktopNodeEnvironment(this.node, undefined, this.environment),
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    })
    this.child = child
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => { this.stderr = (this.stderr + chunk).slice(-MAX_HOST_DIAGNOSTIC_CHARS) })
    child.stdout?.pipe(process.stdout)
    child.on('message', (message: unknown) => {
      if (typeof message === 'object' && message !== null && 'type' in message && message.type === 'plugin-operation') {
        const record = 'record' in message ? parsePluginOperationRecord(message.record) : undefined
        if (record !== undefined && record.runId === this.runId) {
          try { this.onPluginOperation?.(record) }
          catch (_error) {
            // Diagnostic persistence cannot invalidate the Host's business IPC channel.
            console.error('desktop plugin operation diagnostic sink failed')
          }
        }
        return
      }
      if (!isDesktopHostEvent(message)) {
        this.fail(new Error('dsh desktop host sent an invalid IPC event'))
        child.kill('SIGTERM')
        return
      }
      if (message.type === 'starting') this.runId = message.runId
      else if (message.type === 'ready') this.readyResolve({ url: message.url, injections: message.injections })
      else if (message.type === 'platform-session') this.onPlatformSession?.(message.session)
      // deepwidgets-trim: added branch; safe_host.port.
      else if (message.type === 'deepwidgets-mcp') this.onMcp?.(message.mcp)
      // deepwidgets-trim: added branch; agent_library.build_gate.render.
      else if (message.type === 'deepwidgets-render-check') {
        const check = parseRenderCheckJob(message.check)
        if (check !== undefined) this.renderCheck(child, message.checkId, check)
      }
      // deepwidgets-trim: added branch; agent_library.serving.
      else if (message.type === 'deepwidgets-pages') {
        const pages = parseWidgetPages(message)
        if (pages !== undefined) this.onPages?.(pages)
      }
      // deepwidgets-trim: added branch; main_widget.settings.
      else if (message.type === 'deepwidgets-login-item') this.loginItem(child, message.callId, message.open)
      // deepwidgets-trim: added branch; main_widget.panel.
      else if (message.type === 'deepwidgets-quit') this.quitApp(child, message.callId)
      // deepwidgets-trim: added branch; window_manager.tools.
      else if (message.type === 'deepwidgets-screenshot') this.screenshot(child, message.callId, message.slug)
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
      // deepwidgets-trim: widget_phase2.isolation.watchdog. The exit failure also carries the code and the signal, so the
      // supervisor can tell an out-of-memory abort from another exit.
      // child.once('close', (code) => {
      child.once('close', (code, signal) => {
        // deepwidgets-trim: safe_host.port. Electron main keeps the port file across a Host restart; the gap answers 503.
        // removeDeadMcpPortFile(child.pid, this.environment)
        this.onMcp?.(null)
        const suffix = this.stderr.trim() === '' ? '' : `: ${this.stderr.trim()}`
        // deepwidgets-trim: widget_phase2.isolation.blame. The exit failure carries the child pid, so the supervisor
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
   * deepWidgets `agent_library.build_gate.render`: run one render check and send its result to the Host. A Host with
   * no handler here gets a failed result, so its install stops with a diagnostic.
   * @param child - the Host process that asked.
   * @param checkId - the id of the request, echoed in the answer.
   * @param check - the parsed check.
   */
  private renderCheck(child: ChildProcess, checkId: number, check: RenderCheckJob): void {
    const run = this.onRenderCheck ?? ((): Promise<RenderCheckResult> => Promise.resolve({ ok: false, diagnostics: ['load-failed: Electron main has no render check'], warnings: [] }))
    void run(check).catch((error: unknown): RenderCheckResult => ({
      ok: false, diagnostics: [`load-failed: ${error instanceof Error ? error.message : String(error)}`], warnings: [],
    })).then((result) => {
      // A Host that exited during the check gets no answer.
      if (child.connected) child.send({ type: 'deepwidgets-render-check', checkId, result }, (_error) => {})
    })
  }

  /**
   * deepWidgets `main_widget.settings`: read or set the login item and send the answer to the Host. A Host with no
   * handler here gets a refusal, so its Settings tab shows that the login item is not there.
   * @param child - the Host process that asked.
   * @param callId - the id of the request, echoed in the answer.
   * @param open - null to read, or the value to set.
   */
  private loginItem(child: ChildProcess, callId: number, open: boolean | null): void {
    const answer: LoginItemAnswer = this.onLoginItem?.(open) ?? { ok: false, code: 'login-item-failed', message: 'Electron main has no login item' }
    // A Host that exited during the call gets no answer.
    if (child.connected) child.send({ type: LOGIN_ITEM_MESSAGE, callId, answer }, (_error) => {})
  }

  /**
   * deepWidgets `main_widget.panel`: quit through `onQuit`, the same function as the menu item "Quit deepWidgets",
   * and answer the Host. The confirmation stays in Electron main.
   * @param child - the Host process that asked.
   * @param callId - the id of the request, echoed in the answer.
   */
  private quitApp(child: ChildProcess, callId: number): void {
    let ok = true
    let message: string | undefined
    if (this.onQuit === undefined) {
      ok = false
      message = 'Electron main has no quit path'
    } else {
      try { this.onQuit() }
      catch (error) {
        ok = false
        message = error instanceof Error ? error.message : String(error)
      }
    }
    if (child.connected) child.send({ type: QUIT_MESSAGE, callId, ok, ...(message === undefined ? {} : { message }) }, (_error) => {})
  }

  /**
   * deepWidgets `window_manager.tools`: capture the page of the widget window of `slug` and send the answer to the Host.
   * A Host with no handler here gets `no-window`, so the tool tells the agent that no window is there.
   * @param child - the Host process that asked.
   * @param callId - the id of the request, echoed in the answer.
   * @param slug - the slug of the widget window.
   */
  private screenshot(child: ChildProcess, callId: number, slug: string): void {
    const run = this.onScreenshot ?? ((): Promise<ScreenshotAnswer> => Promise.resolve({ ok: false, code: 'no-window', message: 'Electron main has no widget windows' }))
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
   * @returns Whether live tasks would be affected. Locking drains admitted API requests before inspecting tasks;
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
    this.onPlatformSession?.(null)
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
    // deepwidgets-trim: added lines; widget_fv.crash. Each failure of the child carries its pid, also the IPC `fatal`
    // event that comes before the exit, so the supervisor matches the records of this Host and discards its provisional record.
    const hostPid = this.child?.pid
    if (hostPid !== undefined && !('hostPid' in error)) Object.assign(error, { hostPid })
    this.onPlatformSession?.(null)
    this.readyReject(error)
    for (const request of this.controlRequests.values()) request.reject(error)
    this.controlRequests.clear()
    if (!this.failureReported && !this.stopping) {
      this.failureReported = true
      try { this.onFailure?.(error) } catch (listenerError) {
        console.error('desktop host failure listener failed', listenerError)
      }
    }
  }
}
