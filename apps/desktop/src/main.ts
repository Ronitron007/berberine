/** Electron shell: desktop project ownership, custom protocol, windows, and lifecycle. */

import { installFileActions } from './file-actions.ts'
import { configurationFailure, channelSaveFailure, configurationMessage } from './update-configuration.ts'
import type { DesktopChannelState, DesktopChannelChangeResult } from '@deepseek-ai/dsh-client-ui-settings-general/types'
import { DesktopUpdateSettings, type DesktopUpdateConfigVersion } from './update-settings.ts'
import { isDesktopUpdateChannel } from './settings-file.ts'
import type { ProductEventMap, ProductEvent } from '@deepseek-ai/dsh-client-product-analytics/types'
import { WINDOWS_TITLEBAR_HEIGHT } from './windows-layout.ts'
import { access, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
// berberine-trim: packaged_app. Added import for the SIGTERM quit.
import nodeProcess from 'node:process'
import { fileURLToPath } from 'node:url'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  powerMonitor,
  nativeImage,
  nativeTheme,
  protocol,
  session,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from 'electron'
import { readDesktopBuildIdentity } from './berberine-identity.ts'
import { resolveDesktopPaths } from './paths.ts'
import { DesktopProjectManager } from './project-manager.ts'
import { createDesktopSharedTextures } from './shared-texture/main.ts'
import { DesktopHostFatalError, DesktopHostProcess, DesktopHostUncleanExitError } from './host-process.ts'
import { DesktopPlatformView, PLATFORM_IPC, platformBounds } from './platform-view.ts'
import { installDesktopFileDrag } from './file-drag.ts'
import { installDesktopDirectoryPicker } from './directory-picker.ts'
import { installMicrophonePermissions } from './microphone-permissions.ts'
import { DesktopBackendController } from './backend-controller.ts'
import { DESKTOP_IPC, SCHEME, assertDesktopSender, type DesktopUpdateState } from './ipc.ts'
import { readDeviceInfo } from './device-info.ts'
import { desktopUpdateReadyConfirmation, formatDesktopMessage, resolveDesktopLocale, resolveDesktopStartupLocale } from './locale.ts'
import type { DesktopMessages } from './locale.ts'
import { claimDesktopSingleInstance } from './single-instance.ts'
import { DesktopUpdateCoordinator } from './update-coordinator.ts'
import { prepareDesktopUpdateWindow } from './update-window.ts'
// berberine-trim: packaged_app.unused.
// import { DesktopCommandManager } from './command-management.ts'
import { serveWebDocument, forwardWebRequest, removeLegacyHostCookies } from './web-document.ts'
import { DesktopFatalRecovery } from './fatal-recovery.ts'
import { pruneCrashReports, RendererConsoleTail, writeCrashReport, type CrashReportSource } from './crash-report.ts'
import { OperationJournal } from './operation-journal.ts'
import { runOperationReportJob, type OperationReportJobResult } from './operation-report-job.ts'
import { openWelcomeWindow } from './welcome-window.ts'
import { WELCOME_IPC, needsWelcome, type WelcomeNotice } from './welcome-api.ts'
import { connectDesktopWelcome, type DesktopWelcomeBackend } from './welcome-backend.ts'
import { DesktopUpdateJournal } from './update-journal.ts'
import { DesktopUpdatePreparationError } from './update-error.ts'
import { DesktopUpdateSchedule, resolveDesktopUpdateScheduleConfig } from './update-schedule.ts'
import { desktopUpdateErrorSummary, presentDesktopUpdate } from './update-presentation.ts'
import { desktopErrorState } from './startup-error.ts'
import { readDesktopLoginShellEnvironment, resolveDesktopLoginShellConfig } from './login-shell-environment.ts'
import { DesktopMandatoryUpdatePolicy, resolveDesktopPolicyConfig, type DesktopPolicyState } from './mandatory-update-policy.ts'
import { desktopClientMetadata, desktopClientVersion } from './client-metadata.ts'
import { DesktopMandatoryUpdateWindow } from './mandatory-update-window.ts'
import { DesktopPolicyTestAuth } from './policy-test-auth.ts'
import { readDesktopSettings } from './settings.ts'
import { readDesktopLocaleCache, writeDesktopLocaleCache } from './locale-cache.ts'
import { DesktopUpdateDialog, type UpdateDialogOptions } from './update-dialog.ts'
import { readDesktopRuntime } from './runtime-tree.ts'
import { DesktopBrowserGuests } from './browser-guests.ts'
import { installDesktopShortcuts } from './keyboard.ts'
import { DesktopUpdateOverlays } from './update-overlay.ts'
import { DesktopUpdateNotice } from './berberine-update-notice.ts'
import { DesktopQuitConfirmation } from './quit-confirmation.ts'
import { DesktopTray } from './tray.ts'
import { DesktopBackgroundNotice } from './background-notice.ts'
import { DesktopTraceSteps, openTraceWindow } from './berberine-trace.ts'
// berberine-trim: widget_mvp.windows opens one panel window for each widget.
import { DesktopWidgetWindows } from './berberine-windows.ts'
import type { ReportWindowUse, WindowUseMessage } from './berberine-window-use.ts'
// berberine-trim: added imports; window_manager.shortcuts.
import { globalShortcut } from 'electron'
import { bringAllToFront, DesktopShortcuts, minimiseAll, shortcutFileStore } from './berberine-shortcuts.ts'
// berberine-trim: widget_phase2.isolation.supervisor restarts a Host that exits unexpectedly.
import { DesktopHostSupervisor } from './berberine-supervisor.ts'
// berberine-trim: safe_host.port. Electron main owns the MCP port and forwards each request to the current Host.
import { MCP_FORWARDED_ENV, startMcpPortOwner, type McpHostLink, type McpPortOwner } from './berberine-mcp-port.ts'
// berberine-trim: agent_library.build_gate.render. A hidden window checks the built page of a widget bundle.
import { DesktopRenderCheck, RENDER_CHECK_HOST } from './berberine-render-check.ts'
import { MESSAGE_PAGE } from './berberine-message-window.ts'
import { isSkinFile, serveDressed } from './berberine-skin-door.ts'
// berberine-trim: agent_library.serving. Each widget page has the origin of its slug, dsh-app://w-<slug>.widget.
import { slugOfHost, withWidgetCsp } from './berberine-origin.ts'
// berberine-trim: main_widget.menu_bar. On macOS the app lives in the menu bar, and its panel shows the main widget.
import { DesktopMenuBar } from './berberine-menu-bar.ts'
// berberine-trim: first_run.window; added line.
import { DesktopSetupWindow, FIRST_RUN_RECORD, isFirstStart } from './berberine-setup-window.ts'
// berberine-trim: main_widget.settings. The Settings tab of the main widget sets the login item through Electron main.
import { DesktopLoginItem } from './berberine-login-item.ts'
// berberine-trim: window_manager.tools. The tool widget_screenshot captures the page of a widget window.
import { captureWidget } from './berberine-screenshot.ts'
// berberine-trim: added import; main_widget.widgets.list.
import { frontWindow, windowOfPage } from './berberine-window-front.ts'
// berberine-trim: connect.path. Electron main writes the fixed path $DSH_HOME/bin/berberine-mcp at each start.
import { mcpAdapterPath, writeMcpAdapterScript } from './berberine-mcp-adapter-path.ts'
// berberine-trim: connect.path. Added import: the home of the fixed path is the home of the MCP port owner.
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
// berberine-trim: rename.migration. Added import.
import { migrateDataHome } from './berberine-migration.ts'
import { homedir } from 'node:os'
import { useBerberineUserData } from './berberine-user-data.ts'
import { OLD_APP_TEXT, settleOldApp } from './berberine-old-app.ts'
// berberine-trim: added import; startup_telemetry.log_file.
import { BerberineLogFile, copyConsole } from './berberine-log-file.ts'
// berberine-trim: added import; startup_telemetry.timeline.
import { StartupTimeline } from './berberine-startup.ts'
// berberine-trim: added imports; failures.record.
import { causeOf, FailureLog, updateFailure } from './berberine-failures.ts'
import { watchPages } from './berberine-page-failures.ts'
// berberine-trim: added import; skins.switch.
import { readSkinMode, settingsFile } from './berberine-skin-setting.ts'
import { dockHideChannel, readDockHide } from './berberine-dock-setting.ts'

// berberine-trim: rename.migration. Added line. The user data folder of berberine, before its first read and before the
// single-instance lock, so the app before the rename never holds the lock of berberine.
const userDataFolders = useBerberineUserData(app)

// berberine-trim: added lines; startup_telemetry.log_file. The log file of this start. Its lines wait in memory until
// main() opens it after the migration of the data home.
const logFile = new BerberineLogFile()
copyConsole(logFile)

/** berberine trace: the start-up steps for `POST /api/trace` (`floating_widget.sources`). */
const traceSteps = new DesktopTraceSteps()
// berberine-trim: widget_mvp.windows. One panel window for each widget of the ready Host.
// berberine-trim: agent_library.serving. The window URL of a slug follows its page state, on the origin of the slug.
// const widgetWindows = new DesktopWidgetWindows(slug => `${SCHEME}://app/widget/?slug=${encodeURIComponent(slug)}`)
// berberine-trim: added lines; startup_telemetry.timeline. The startup timeline of this start. Each mark goes to the log
// file, and one record goes to `$DSH_HOME/berberine/startup.jsonl`. The path is read at the write, after the migration.
const startupTimeline = new StartupTimeline({
  origin: performance.timeOrigin,
  about: { pid: process.pid, version: app.getVersion(), packaged: app.isPackaged },
  log: (mark) => { logFile.line('startup', JSON.stringify(mark)) },
  warn: (text) => { console.warn(text) },
  recordFile: () => join(resolveDshHome(undefined, process.env), 'berberine', 'startup.jsonl'),
})
// berberine-trim: added lines; failures.record. One log for each failure of the app. Its lines wait in memory until main()
// opens it after the migration of the data home. The page listeners come before the first window.
const failureLog = new FailureLog({
  run: { version: app.getVersion(), packaged: app.isPackaged },
  folder: () => join(resolveDshHome(undefined, process.env), 'berberine'),
  warn: (text) => { console.warn(text) },
})
watchPages(app, (failure) => { failureLog.record(failure) })
process.on('uncaughtExceptionMonitor', (error) => { failureLog.record({ place: 'app', failure: 'error', cause: causeOf(error) }) })
// berberine-trim: startup_telemetry.timeline. The windows give their marks to the timeline.
// const widgetWindows = new DesktopWidgetWindows()
let tellHost: ReportWindowUse = () => {}
const widgetWindows = new DesktopWidgetWindows(startupTimeline, (message) => { tellHost(message) })
// berberine-trim: agent_library.build_gate.render. One render check at a time, for each Host.
const renderChecks = new DesktopRenderCheck()

let focusPrimaryWindow = (): void => {}
let stopForRecovery = async (): Promise<void> => { await stopOperationReports() }
let shuttingDown = false
/**
 * Set by quit entries that must not ask: crash recovery exit and restart, and the
 * development restart command. The installer handoff has its own before-quit branch.
 */
let skipQuitConfirmation = false
let windowsLanguage: string | undefined = readDesktopLocaleCache(app.getPath('userData'))
/**
 * Whether the backend has reached ready: false until the first ready, back to
 * false when a restart returns it to starting, frozen during shutdown so a
 * failure while tearing down a ready backend still reads as `running`.
 */
let backendReady = false
/** Error-level console output of the primary window, attached to crash reports. */
const rendererConsole = new RendererConsoleTail()

// Platform-conventional logs directory (macOS ~/Library/Logs/<name>, otherwise under userData);
// set before ready so the first fatal report already resolves under it.
// berberine-trim: a smoke run sets BERBERINE_LOGS_DIR, so its crash reports and crash dumps stay in its temp folder.
// app.setAppLogsPath()
const berberineLogsDir = process.env.BERBERINE_LOGS_DIR
if (berberineLogsDir !== undefined && berberineLogsDir !== '') {
  app.setAppLogsPath(join(berberineLogsDir, 'logs'))
  app.setPath('crashDumps', join(berberineLogsDir, 'crash-dumps'))
} else {
  app.setAppLogsPath()
}

function currentDesktopLocale(): ReturnType<typeof resolveDesktopLocale> {
  return resolveDesktopLocale(windowsLanguage ?? app.getLocale())
}
/** Quit without the task confirmation; the caller has already decided the application must stop. */
function quitWithoutConfirmation(): void {
  skipQuitConfirmation = true
  app.quit()
}
const recovery = new DesktopFatalRecovery({
  messages: () => currentDesktopLocale().messages,
  // berberine-trim: widget_phase2.isolation.supervisor. The give-up smoke reads this line to see that the fatal dialog opened.
  // show: options => dialog.showMessageBox(options),
  show: (options) => {
    console.info(`berberine-fatal-dialog ${JSON.stringify({ at: Date.now(), title: options.title ?? '' })}`)
    return dialog.showMessageBox(options)
  },
  stop: () => { shuttingDown = true; return stopForRecovery() },
  disablePlugins: async () => {
    const manager = new DesktopProjectManager(resolveDesktopPaths(), runtimeResources())
    const backupPath = await manager.disableAllPlugins()
    console.info('Desktop profile recovery completed:', { profilePatchBackup: backupPath ?? null, homePatch: 'unchanged' })
  },
  exit: () => { quitWithoutConfirmation() },
  restart: () => { app.relaunch(); quitWithoutConfirmation() },
  writeReport: (error, source) => persistCrashReport(error, source),
  revealReport: async (path) => { await access(path); shell.showItemInFolder(path) },
})

let operationJournal: OperationJournal | undefined
let operationReportJob: Promise<OperationReportJobResult> | undefined
let operationReportAbort: AbortController | undefined
let operationReportsStopping = false
let operationReportStop: Promise<void> | undefined

/** Bound application shutdown waiting without claiming that an unresponsive Worker has exited. */
function stopOperationReports(): Promise<void> {
  operationReportStop ??= waitForOperationReports()
  return operationReportStop
}

async function waitForOperationReports(): Promise<void> {
  operationReportsStopping = true
  operationReportAbort?.abort()
  const job = operationReportJob
  if (job === undefined) return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const exited = await Promise.race([job.then(() => true), new Promise<false>((resolve) => {
      timer = setTimeout(() => { resolve(false) }, 500)
    })])
    if (!exited) console.error('dsh desktop: operation report Worker has not exited; continuing shutdown')
  } finally { clearTimeout(timer) }
}

function desktopBuildIdentity() {
  return readDesktopBuildIdentity(app.getAppPath(), app.isPackaged, app.getVersion())
}

function persistCrashReport(error: unknown, source: CrashReportSource): Promise<string | undefined> {
  const directory = app.getPath('logs')
  const report = writeCrashReport(directory, {
    operationHistoryPlanned: !shuttingDown && !operationReportsStopping,
    source,
    phase: backendReady ? 'running' : 'startup',
    error,
    ...(error instanceof DesktopHostFatalError && error.diagnostic !== undefined ? { hostDiagnostic: error.diagnostic } : {}),
    rendererConsole: rendererConsole.snapshot(),
    app: {
      name: app.name, ...desktopBuildIdentity(), platform: process.platform, arch: process.arch,
      electron: process.versions.electron, node: process.versions.node, locale: currentDesktopLocale().id,
    },
    time: new Date(),
  })
  void report.then((path) => {
    if (path !== undefined && operationReportJob === undefined && !shuttingDown && !operationReportsStopping) {
      operationReportAbort = new AbortController()
      operationReportJob = runOperationReportJob({ reportPath: path, directory: join(app.getPath('userData'), 'plugin-operations'),
        limits: { bytes: 64 * 1024, recordBytes: 4096, records: 100, outputBytes: 64 * 1024 },
        journal: operationJournal?.status() ?? null,
      }, { timeoutMs: 500, cancellationGraceMs: 100 }, operationReportAbort.signal)
      void operationReportJob.finally(() => { operationReportJob = undefined; operationReportAbort = undefined })
    }
  }).catch((_error: unknown) => { /* Basic persistence failure is owned by fatal recovery. */ })
  return report
}

function reportFatal(error: unknown, source: CrashReportSource): void {
  console.error(error)
  if (shuttingDown) {
    // No dialog during shutdown, but the report still records what failed on the way out.
    void persistCrashReport(error, source)
    return
  }
  // berberine-trim: added line; failures.record.
  failureLog.recordFatal(error, source)
  void recovery.report(error, source).catch(async (failure: unknown) => {
    console.error(failure)
    shuttingDown = true
    await stopOperationReports()
    app.exit(1)
  })
}

protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    corsEnabled: true,
    stream: true,
    codeCache: true,
  },
}])

interface RuntimeResources {
  readonly frameReceiverPath: string
  readonly nodeBin: string
  readonly node: string
  readonly pnpm: string
  readonly dsh: string
}

function runtimeResources(): RuntimeResources {
  const development = !app.isPackaged
  const node = process.execPath
  const nodeBin = development ? join(app.getAppPath(), 'scripts', 'node-bin') : join(process.resourcesPath, 'runtime', 'bin')
  const pnpm = (development ? process.env.DSH_DESKTOP_PNPM_ENTRY : undefined)
    ?? (development ? join(app.getAppPath(), 'node_modules', 'pnpm', 'bin', 'pnpm.mjs')
      : join(process.resourcesPath, 'runtime', 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'))
  const dsh = (development ? process.env.DSH_DESKTOP_DSH_DIR : undefined)
    ?? (development ? join(app.getAppPath(), '.desktop-build', 'development', 'project') : join(app.getAppPath(), 'dsh'))
  const nativeRoot = development ? app.getAppPath() : join(process.resourcesPath, 'app.asar.unpacked')
  const frameReceiverPath = join(nativeRoot, 'lib', 'native', `${process.platform}-${process.arch}`, 'frame-forwarding.node')
  return { node, nodeBin, pnpm, dsh, frameReceiverPath }
}

function developmentPrimaryRuntime(): string {
  const directory = process.env.DSH_DESKTOP_PRIMARY_RUNTIME_DIR
  if (directory === undefined || directory === '') {
    throw new Error('dsh desktop: DSH_DESKTOP_PRIMARY_RUNTIME_DIR is required for an unpackaged launch')
  }
  return directory
}

function developmentHostInspectPort(enabled: boolean): number | undefined {
  const configured = process.env.DSH_DESKTOP_HOST_INSPECT_PORT
  if (!enabled || configured === undefined || configured === '') return undefined
  const port = Number(configured)
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error('dsh desktop: DSH_DESKTOP_HOST_INSPECT_PORT must be an integer from 1 through 65535')
  }
  return port
}

/**
 * Opaque chrome fallback matching the built-in sidebar palette (the resolved
 * `--dsw-static-neutral-bluish-900` / `-50` tokens). An approximation for
 * custom themes: Windows captions use the renderer's measured palette over
 * windowsAppearance IPC. The Windows workspace base stays opaque and follows
 * the effective light/dark theme; macOS uses it only while minimized or hidden.
 * @returns the sidebar fill hex for the effective application color scheme.
 */
function chromeFallbackFill(): string {
  return nativeTheme.shouldUseDarkColors ? '#1b1b1c' : '#f9fafb'
}

/**
 * Add the effective Desktop palette to a Platform authorization URL so the
 * login page opens in the application's theme. `system` resolves through
 * `nativeTheme.shouldUseDarkColors`, which follows the theme source the
 * application preload publishes.
 * @param authorizeUrl - validated Platform authorization URL.
 * @returns the authorization URL carrying `theme=light` or `theme=dark`.
 */
function platformLoginUrl(authorizeUrl: string): string {
  const url = new URL(authorizeUrl)
  url.searchParams.set('theme', nativeTheme.shouldUseDarkColors ? 'dark' : 'light')
  return url.href
}

function createWindow(preload: string, show = false, primary = false): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 520,
    minHeight: 600,
    show,
    ...(process.platform === 'win32' && primary ? {
      backgroundColor: chromeFallbackFill(),
      titleBarStyle: 'hidden' as const,
      titleBarOverlay: { height: WINDOWS_TITLEBAR_HEIGHT, color: chromeFallbackFill(),
        symbolColor: nativeTheme.shouldUseDarkColors ? '#f9fafb' : '#0f1115' },
    } : {}),
    // hiddenInset places traffic lights inside the sidebar; sidebar vibrancy
    // needs a transparent window background to show through the page.
    ...(process.platform === 'darwin' ? {
      titleBarStyle: 'hiddenInset' as const,
      trafficLightPosition: { x: 16, y: 18 },
      vibrancy: 'sidebar' as const,
      // 'active' keeps the vibrancy material stable when the window blurs;
      // 'followWindow' washes the sidebar out behind an unfocused window.
      visualEffectState: 'active' as const,
      backgroundColor: '#00000000',
    } : {}),
    webPreferences: {
      preload,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: primary,
      devTools: true,
    },
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (['http:', 'https:'].includes(new URL(url).protocol)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.platform === 'darwin' || process.platform === 'win32') {
    // Fullscreen hides native window controls; overlays drop their caption clearance.
    const sendFullscreen = (): void => {
      if (!window.isDestroyed()) window.webContents.send(DESKTOP_IPC.windowFullscreen, window.isFullScreen())
    }
    window.on('enter-full-screen', sendFullscreen)
    window.on('leave-full-screen', sendFullscreen)
    // Reloads and navigations re-register the preload listener; resend the
    // current state so a fullscreen reload does not fall back to windowed CSS.
    window.webContents.on('did-finish-load', sendFullscreen)
  }
  if (process.platform === 'win32' && primary) {
    const updateBackground = (): void => {
      if (!window.isDestroyed()) window.setBackgroundColor(chromeFallbackFill())
    }
    nativeTheme.on('updated', updateBackground)
    window.once('closed', () => { nativeTheme.removeListener('updated', updateBackground) })
  }
  if (process.platform === 'darwin') {
    // Deminiaturize reattaches the NSVisualEffectView material late
    // (electron/electron#25368), so a transparent window shows the desktop
    // through the sidebar until then. Paint an opaque base while minimized or
    // hidden so the deminiaturize animation and the reattachment gap show a
    // solid fill; restoring flips back, and the null -> 'sidebar' transition
    // forces the material to reattach.
    const applyBackdrop = (): void => {
      if (window.isDestroyed()) return
      if (window.isMinimized() || !window.isVisible()) {
        window.setVibrancy(null)
        window.setBackgroundColor(chromeFallbackFill())
      } else {
        window.setVibrancy('sidebar')
        window.setBackgroundColor('#00000000')
      }
    }
    window.on('minimize', applyBackdrop)
    window.on('hide', applyBackdrop)
    window.on('restore', applyBackdrop)
    window.on('show', applyBackdrop)
  }
  window.webContents.on('context-menu', (_event, { isEditable, selectionText, editFlags }) => {
    const items: MenuItemConstructorOptions[] = []
    if (isEditable) {
      items.push(
        { role: 'undo', enabled: editFlags.canUndo },
        { role: 'redo', enabled: editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', enabled: editFlags.canCut },
        { role: 'copy', enabled: editFlags.canCopy },
        { role: 'paste', enabled: editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll', enabled: editFlags.canSelectAll },
      )
    } else if (selectionText.length > 0) {
      items.push({ role: 'copy', enabled: editFlags.canCopy })
    }
    // Empty accelerators suppress Electron's default shortcut labels for native roles.
    if (items.length > 0) {
      const messages = currentDesktopLocale().messages
      Menu.buildFromTemplate(items.map(item => ({
        ...item,
        ...(process.platform === 'win32' && item.role !== undefined && item.role in messages
          ? { label: messages[item.role as keyof typeof messages] } : {}),
        accelerator: '',
      }))).popup({ window })
    }
  })
  window.webContents.on('will-navigate', (event, url) => {
    const destination = new URL(url)
    const current = new URL(window.webContents.getURL())
    if (destination.protocol !== `${SCHEME}:`
      && !(destination.protocol === 'http:' && destination.origin === current.origin)) {
      event.preventDefault()
      if (['http:', 'https:'].includes(destination.protocol)) void shell.openExternal(url)
    }
  })
  return window
}

async function main(): Promise<void> {
  traceSteps.step('app-ready')
  // berberine-trim: added line; skins.switch. Until the read of the skin setting after the migration, the light skin.
  nativeTheme.themeSource = 'light'
  // berberine-trim: added lines; startup_telemetry.timeline. A quit before the record writes it with `complete` false.
  // Not at `before-quit`: the operator can cancel that quit, and the start goes on.
  startupTimeline.start()
  app.on('will-quit', () => { startupTimeline.quit() })
  // berberine-trim: rename.migration. Added lines. A home of the old app name becomes the berberine home, after the
  // single-instance lock and before the first read of the home. Never fatal.
  // A running app of the old name owns the old home and the MCP port. berberine goes on only after it ends.
  if (userDataFolders !== undefined) {
    const old = await settleOldApp(userDataFolders.shared, {
      ask: async () => (await dialog.showMessageBox({
        type: 'warning', message: OLD_APP_TEXT.message, detail: OLD_APP_TEXT.detail,
        buttons: [OLD_APP_TEXT.quitOld, OLD_APP_TEXT.quitNew], defaultId: 0, cancelId: 1,
      })).response === 0,
    })
    if (old === 'stuck') dialog.showErrorBox(OLD_APP_TEXT.message, OLD_APP_TEXT.stuck)
    if (old !== 'clear') {
      shuttingDown = true
      app.exit(0)
      return
    }
  }
  for (const line of migrateDataHome(homedir(), process.env, resolveDshHome(undefined, process.env)).lines) console.info(`berberine-migration: ${line}`)
  // berberine-trim: added line; startup_telemetry.log_file. After the migration, so the home does not move under the file.
  logFile.open(join(resolveDshHome(undefined, process.env), 'berberine', 'logs'), new Date(performance.timeOrigin), process.pid)
  // berberine-trim: added lines; failures.record. `quit` comes also after `app.exit`, which gives no `will-quit`.
  failureLog.open()
  app.on('quit', () => { failureLog.runEnded() })
  // berberine-trim: added line; skins.switch. The skin setting before the first window, after the migration of the
  // home. Each page reads its skin from prefers-color-scheme, which follows the theme source.
  nativeTheme.themeSource = readSkinMode(settingsFile(resolveDshHome(undefined, process.env)))
  // berberine-trim: added line; dock.rest.
  widgetWindows.dock.setHides(readDockHide(settingsFile(resolveDshHome(undefined, process.env))))
  const desktopSettings = await readDesktopSettings(app.getPath('userData'))
  void pruneCrashReports(app.getPath('logs'))
  const journalDirectory = process.env.DSH_DESKTOP_UPDATE_JOURNAL_DIR
  const updateJournal = journalDirectory === undefined ? undefined : new DesktopUpdateJournal(journalDirectory, app.getVersion())
  const resources = runtimeResources()
  const paths = resolveDesktopPaths()
  // berberine-trim: connect.path; added lines. Once per primary start, after app ready, with the home of the MCP
  // port owner. Never fatal.
  if (process.platform !== 'win32') {
    void (async () => {
      try {
        const written = await writeMcpAdapterScript(resolveDshHome(undefined, process.env), process.execPath, mcpAdapterPath(resources.dsh))
        if ('error' in written) console.warn(`berberine: the MCP adapter path was not written: ${written.error.message}`)
      } catch (error) {
        console.warn(`berberine: the MCP adapter path was not written: ${error instanceof Error ? error.message : String(error)}`)
      }
    })()
  }
  const development = !app.isPackaged
  const primaryRuntime = development
    ? developmentPrimaryRuntime()
    : join(process.resourcesPath, 'runtime', 'primary-runtime')
  const activeProject = paths.profile
  const manager = new DesktopProjectManager(paths, resources)
  // Dock and Finder launches inherit only launchd's environment; every Host shares one login-shell read.
  const loginShellRead = new AbortController()
  // The probe runs in its own process group, which outlives Desktop unless the read is aborted.
  app.on('will-quit', () => { loginShellRead.abort() })
  const loginShell = readDesktopLoginShellEnvironment(process.env, resolveDesktopLoginShellConfig(process.env), {
    signal: loginShellRead.signal,
  }).then((result) => {
    for (const failure of result.failures) console.warn(`desktop login shell: ${failure.shell} failed (${failure.reason})`)
    return result.environment
  })
  let hostEnvironment: NodeJS.ProcessEnv = process.env
  const prepareHostEnvironment = async (): Promise<void> => { hostEnvironment = await loginShell }
  let quitting = false
  let startup: Promise<void> | undefined
  let workspaceRecovery: Promise<void> | undefined
  let mainWindow: BrowserWindow | undefined
  let welcomeWindow: BrowserWindow | undefined
  const installFileDrag = (): (() => Promise<void>) => installDesktopFileDrag(
    event => assertProductSender(event),
    (address, signal) => {
      const host = backend.host
      if (host === undefined) return Promise.reject(new Error('File drag Host unavailable'))
      return host.resolveDragResource(address, signal)
    },
  )
  const fileDragCleanups = new Set([installFileDrag()])
  let fileDragStopped = false
  const disposeFileDrag = async (): Promise<void> => {
    fileDragStopped = true
    const results = await Promise.allSettled([...fileDragCleanups].map(async (release) => {
      await release()
      fileDragCleanups.delete(release)
    }))
    const failure = results.find(result => result.status === 'rejected')
    if (failure?.status === 'rejected') throw failure.reason
  }
  let enteredWorkspace = false
  // NSIS passes --updated when it launches the application after installation.
  let raiseAfterUpdate = process.platform === 'win32' && process.argv.includes('--updated')
  let shellInstallerOwnsQuit = false
  let requireCleanStop = false
  let updateStoppedHost = false
  let updateStopFailure: DesktopHostUncleanExitError | undefined
  let updateState: DesktopUpdateState = { phase: 'idle' }
  let channelState: DesktopChannelState | undefined
  const updatePresentation = (state: DesktopUpdateState) => ({ ...presentDesktopUpdate(state),
    ...(channelState?.error === undefined ? {} : { configurationError: channelState.error }) })
  const systemLanguages = app.getPreferredSystemLanguages()
  let locale = windowsLanguage === undefined
    ? resolveDesktopStartupLocale(null, systemLanguages) : resolveDesktopLocale(windowsLanguage)
  windowsLanguage = locale.id
  let mandatoryPolicy: DesktopMandatoryUpdatePolicy | undefined
  let mandatoryUI: DesktopMandatoryUpdateWindow | undefined
  let policyAuth: DesktopPolicyTestAuth | undefined
  let tray: DesktopTray | undefined
  // berberine-trim: main_widget.menu_bar. The menu bar icon and the panel on macOS; added line.
  let menuBar: DesktopMenuBar | undefined
  // berberine-trim: first_run.wizard.window. The setup window of the wizard on macOS; added line.
  let setupWindow: DesktopSetupWindow | undefined
  // berberine-trim: main_widget.settings. The login item of the Settings tab; a dev run sets none. Added line.
  const loginItem = new DesktopLoginItem(app, process.platform)
  // berberine-trim: main_widget.panel. The quit function of the menu item Quit of the menu bar icon. Quit in the panel
  // calls it too, so both reach the confirmation of before-quit. Added line.
  const requestQuit = (): void => { app.quit() }
  // berberine-trim: window_manager.shortcuts. The global keys Bring all to front, Minimise all, and Switch widgets of
  // the widget windows; only macOS registers keys. The app is ready here, and the data home has its new name. Added lines.
  const widgetShortcuts = new DesktopShortcuts({
    shortcut: globalShortcut,
    platform: process.platform,
    ...shortcutFileStore(resolveDshHome(undefined, process.env)),
    actions: {
      front: () => { bringAllToFront(widgetWindows.shortcutWindows()) },
      minimise: () => { minimiseAll(widgetWindows.shortcutWindows()) },
      // switcher.keys: the next key and the back key of the widget switcher.
      next: () => { widgetWindows.switcher.press(1) },
      back: () => { widgetWindows.switcher.press(-1) },
    },
  })
  // berberine-trim: added line; switcher.flow. While the switcher has the keys, only its own ↓ and ↑ are global.
  widgetWindows.switcher.setKeyHold((on) => { widgetShortcuts.holdForSwitcher(on) })
  widgetShortcuts.start()
  app.on('will-quit', () => { widgetShortcuts.stop() })
  // A recording ends when the panel loses the focus, which a close of the panel also does, and when its page ends.
  app.on('browser-window-blur', (_event, window) => { if (window === menuBar?.panel) widgetShortcuts.panelClosed() })
  app.on('render-process-gone', (_event, contents) => { if (contents === menuBar?.panel?.webContents) widgetShortcuts.panelClosed() })
  /**
   * The operating system is ending the session: the quit skips its confirmation. Windows sets it
   * on the definitive session-end message. macOS sets it on the power-off notification, which
   * another application can still cancel, so the next focus or show of the main window clears it.
   */
  let sessionEnding = false
  const isQuitting = (): boolean => quitting
  const currentMainWindow = (): BrowserWindow | undefined => mainWindow
  const ordinaryDialogs = new Set<AbortController>()
  const currentDialogWindow = (): BrowserWindow | undefined => welcomeWindow ?? mainWindow
  const updateOverlays = new DesktopUpdateOverlays()
  const updateDialog = new DesktopUpdateDialog(fileURLToPath(new URL('./preload-update-dialog.cjs', import.meta.url)), () => locale, updateOverlays,
    (item, size) => widgetWindows.dock.beside(item, size))
  let updateNotice: DesktopUpdateNotice | undefined
  const isMandatory = (): boolean => mandatoryPolicy?.state.blocking === true
  // berberine-trim: packaged_app.release_build; added lines. On macOS the DSH main window stays hidden, so an overlay
  // attached to it would be invisible. Then the dialog gets a window of its own (berberine-message-window.ts). A native
  // message box with no parent stops each click in the app until its answer, so no update dialog uses one.
  const usesOwnWindow = (parent: BrowserWindow | undefined): boolean =>
    menuBar !== undefined && (parent === undefined || parent === mainWindow && !parent.isVisible())
  const ordinaryMessageBox = async (options: UpdateDialogOptions,
    parent = currentDialogWindow()): Promise<Electron.MessageBoxReturnValue> => {
    const controller = new AbortController()
    ordinaryDialogs.add(controller)
    try {
      // berberine-trim: packaged_app.release_build; added line.
      if (usesOwnWindow(parent)) return await updateDialog.show(undefined, { ...options, signal: controller.signal })
      if (parent === undefined) return { response: options.cancelId ?? 0, checkboxChecked: false }
      return await updateDialog.show(parent, { ...options, signal: controller.signal })
    }
    finally { ordinaryDialogs.delete(controller) }
  }
  // Copy comes from the same locale as the update prompts so the dialog
  // chrome and its content never mix languages.
  const showAbout = async (): Promise<void> => {
    await ordinaryMessageBox({ type: 'info', title: locale.messages.aboutMenu, message: 'berberine',
      detail: [formatDesktopMessage(locale.messages.aboutVersion, { version: identity.version }), buildDetail()].join('\n'),
      buttons: [locale.messages.updateAcknowledge], cancelId: 0 })
  }
  // berberine-trim: packaged_app.unused. The app does not install the command `dsh`.
  // const commandManager = new DesktopCommandManager({
  //   // berberine-trim: packaged_app.omit; added line.
  //   node: process.execPath,
  //   resources: process.resourcesPath,
  //   isPackaged: app.isPackaged,
  //   isInstalledLocation: () => process.platform !== 'darwin' || app.isInApplicationsFolder(),
  //   isInstalling: () => updateState.phase === 'installing',
  //   isQuitting,
  //   messages: () => currentDesktopLocale().messages,
  //   show: ordinaryMessageBox,
  // })
  const appPreload = fileURLToPath(new URL('./preload-app.cjs', import.meta.url))
  const applicationUrl = `${SCHEME}://app/`
  let hostUrl: string | undefined
  let hostCookie: string | undefined
  const browserGuests = new DesktopBrowserGuests(() => hostUrl)
  let injections: readonly unknown[] = []
  let welcomeBackend: DesktopWelcomeBackend | undefined
  let reportedLaunch = false
  let analyticsEnabled = false
  const track = async <K extends keyof ProductEventMap>(eventName: K, attributes: ProductEventMap[K]): Promise<void> => {
    const event = { eventName, attributes, timestamp: Date.now() } as ProductEvent
    try {
      if (analyticsEnabled) await welcomeBackend?.report(event)
    } catch (_error) { /* Analytics cannot interrupt native actions. */ }
  }
  let stopAccount: (() => void) | undefined
  let openedAttempt: string | undefined
  let returnedAttempt: string | undefined
  let pendingWelcomeNotice: WelcomeNotice | undefined
  let previousAccountStatus: string | undefined
  const assertProductSender = (event: IpcMainInvokeEvent): BrowserWindow => {
    assertDesktopSender(event, ['app'])
    if (mainWindow === undefined || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents
      || event.senderFrame === null || event.senderFrame !== mainWindow.webContents.mainFrame) {
      throw new Error('dsh desktop: rejected IPC from an unowned renderer')
    }
    return mainWindow
  }
  const textures = createDesktopSharedTextures(app.getAppPath(), () => mainWindow)
  app.on('child-process-gone', (_event, details) => {
    // A new GPU process can composite on another adapter.
    if (details.type === 'GPU') void textures.reset({ gpuProcessGone: true }).catch((error: unknown) => {
      console.error('Shared textures could not reset after GPU exit', error)
    })
  })
  let navigation: { window: BrowserWindow; url: string; promise: Promise<void> } | undefined
  const navigateMain = (url: string): Promise<void> => {
    const window = mainWindow
    if (quitting || window === undefined || window.isDestroyed()) return Promise.resolve()
    if (navigation?.window === window && navigation.url === url) return navigation.promise
    const next = { window, url, promise: Promise.resolve() }
    next.promise = window.loadURL(url).catch((error: unknown) => {
      if (quitting || shuttingDown || window.isDestroyed() || navigation !== next
        || (error instanceof Error && 'code' in error && error.code === 'ERR_ABORTED')) return
      navigation = undefined
      throw error
    })
    navigation = next
    return next.promise
  }
  const platformView = new DesktopPlatformView(join(app.getAppPath(), 'lib', 'preload-platform-account.cjs'),
    () => locale.id === 'zh-CN' ? 'zh_CN' : 'en_US', process.platform === 'win32' ? 'win32' : 'darwin',
    owner => isMandatory() || updateOverlays.input(owner).blocked)
  // berberine-trim: widget_phase2.isolation.supervisor. `restartHost` is set below, after the backend exists.
  const supervisor = new DesktopHostSupervisor(() => restartHost(), undefined, undefined, undefined, (failure) => { failureLog.record(failure) })
  // berberine-trim: added line; startup_telemetry.timeline. The count of Host starts of this app start.
  let hostAttempts = 0
  // berberine-trim: safe_host.port. The first Host start opens the port; a taken port fails that start loudly.
  let mcpPortStart: Promise<McpPortOwner> | undefined
  let mcpPortOwner: McpPortOwner | undefined
  app.on('will-quit', () => { mcpPortOwner?.close() })
  tellHost = (message) => { backend.host?.tell(message) }
  const backend = new DesktopBackendController((onFailure) => {
    // berberine-trim: safe_host.port. Each Host process gets its own link to the port owner.
    let mcpLink: McpHostLink | undefined
    const host = new DesktopHostProcess(resources.node, resources.dsh, activeProject, {
      inspectPort: developmentHostInspectPort(development),
      // berberine-trim: widget_phase2.isolation.supervisor passes safe mode to the Host in its environment.
      // safe_host.port: the MCP row of the Host sends its route to Electron main and takes only forwarded requests.
      // environment: { ...hostEnvironment, DSH_CLIENT_VERSION: desktopClientVersion() },
      environment: { ...hostEnvironment, DSH_CLIENT_VERSION: desktopClientVersion(), BERBERINE_VERSION: desktopBuildIdentity().version, BERBERINE_PACKAGED: app.isPackaged ? '1' : '0', ...supervisor.hostEnvironment(), [MCP_FORWARDED_ENV]: '1' },
      primaryRuntime,
      packageManager: resources,
      frameReceiverPath: resources.frameReceiverPath,
      // berberine-trim: added channel; dock.rest.
      channels: [textures.channel, dockHideChannel((hide) => { widgetWindows.dock.setHides(hide) })],
      onFailure(error) {
        void textures.dispose().catch((closeError: unknown) => { console.error('Shared texture cleanup failed', closeError) })
        onFailure(error)
      },
      onPlatformSession: (next) => { platformView.setSession(next) },
      onPluginOperation(record) {
        operationJournal ??= new OperationJournal(join(app.getPath('userData'), 'plugin-operations'), {
          segmentBytes: 256 * 1024, recordBytes: 4096, queuedBytes: 64 * 1024,
        })
        operationJournal.enqueue(JSON.stringify(record))
      },
      // berberine-trim: added options. safe_host.port: the Host sends the state of its MCP row to the link of this Host.
      // agent_library.build_gate.render: the Host asks for the render check of a built page.
      // agent_library.serving: the Host sends the page state of the widgets.
      // main_widget.settings: the Host asks for the login item of the Settings tab.
      // window_manager.tools: the Host asks for the screenshot of the page of a widget window.
      // main_widget.panel: the Quit control of the panel asks Electron main to quit.
      onWatchers: (watchers) => { widgetWindows.bars.setWatchers(watchers) },
      // header_presence: listeners end with the MCP row, on unload and on a Host crash alike.
      onMcp: (mcp) => {
        mcpLink?.update(mcp)
        if (mcp === null) widgetWindows.bars.setWatchers({})
      },
      onRenderCheck: check => renderChecks.run(check),
      onPages: (pages) => { widgetWindows.setPages(pages) },
      onLoginItem: open => loginItem.answer(open),
      onScreenshot: slug => captureWidget(slug, widgetWindows.captureTarget(slug)),
      onQuit: requestQuit,
      // berberine-trim: added option; window_manager.shortcuts. The section Shortcuts of the Settings tab.
      onShortcuts: request => widgetShortcuts.answer(request),
      // berberine-trim: added option; main_widget.widgets.list. A row click of the panel brings its window to the front.
      onFront: slug => frontWindow(windowOfPage(widgetWindows.captureTarget(slug)?.page)),
      // berberine-trim: added option; skins.switch. Electron main is the only writer of the theme source.
      onSkin: (mode) => { nativeTheme.themeSource = mode },
      // berberine-trim: added option; startup_telemetry.log_file.
      onOutputLine: (source, line) => { logFile.line(source, line) },
      // berberine-trim: added option; startup_telemetry.timeline.host.
      onStartupMark: (mark) => { startupTimeline.hostMark(mark) },
    })
    return {
      start: async () => {
        traceSteps.step('host-started')
        // berberine-trim: safe_host.port; added lines.
        mcpPortStart ??= startMcpPortOwner(hostEnvironment, activeProject)
        mcpPortOwner = await mcpPortStart
        mcpLink = mcpPortOwner.link()
        // berberine-trim: added lines; startup_telemetry.timeline.
        const attempt = ++hostAttempts
        startupTimeline.mark('host-spawn', { attempt })
        const ready = await host.start()
        startupTimeline.mark('host-ready', { attempt })
        const cookie = ready.authenticationCookie
        hostCookie = cookie
        hostUrl = ready.url
        void removeLegacyHostCookies(session.defaultSession.cookies, ready.url)
          .catch((error: unknown) => { console.error('desktop: legacy Host cookie cleanup failed', error) })
        if (ready.injections === undefined) throw new Error('Desktop Host did not provide boot injections')
        injections = ready.injections
        welcomeBackend = connectDesktopWelcome(ready.url, cookie)
        analyticsEnabled = await welcomeBackend.analyticsEnabled().catch(() => false)
        if (!reportedLaunch) { reportedLaunch = true; void track('desktop_app_launch', {}) }
        stopAccount?.()
        const accountBackend = welcomeBackend.account
        stopAccount = accountBackend.watch((state) => {
          if (quitting) return
          if (welcomeWindow !== undefined && !welcomeWindow.isDestroyed()) welcomeWindow.webContents.send(WELCOME_IPC.state, state)
          const attempt = state.attempt
          if (attempt?.phase === 'waiting-browser' && attempt.authorizeUrl !== undefined && openedAttempt !== attempt.id) {
            openedAttempt = attempt.id
            void shell.openExternal(platformLoginUrl(attempt.authorizeUrl)).catch(() => undefined)
          }
          if ((attempt?.phase === 'failed' || attempt?.phase === 'expired') && returnedAttempt !== attempt.id) {
            returnedAttempt = attempt.id
            focusPrimaryWindow()
          }
          if (state.status === 'credential-stored' && attempt?.phase === 'succeeded' && welcomeWindow !== undefined) void enterWorkspace({ activate: false }).catch(() => undefined)
          if (previousAccountStatus === 'credential-stored' && state.status === 'signed-out') {
            void readWelcomeState().then(async (value) => {
              if (needsWelcome(value) && !quitting) {
                if (enteredWorkspace) {
                  enteredWorkspace = false
                  refreshApplicationMenu()
                }
                await showWelcome()
                if (welcomeWindow !== undefined && !welcomeWindow.isDestroyed()) welcomeWindow.webContents.send(WELCOME_IPC.state, state)
              }
              return undefined
            }).catch(() => undefined)
          }
          previousAccountStatus = state.status
        }, () => {
          // The stream reconnects; a transport failure does not change account state.
        }, () => {
          void readWelcomeState().then(async (value) => {
            if (!needsWelcome(value) || quitting) return
            pendingWelcomeNotice = 'session-expired'
            if (enteredWorkspace) {
              enteredWorkspace = false
              refreshApplicationMenu()
            }
            await showWelcome()
            const state = await accountBackend.state()
            if (welcomeWindow !== undefined && !welcomeWindow.isDestroyed()) welcomeWindow.webContents.send(WELCOME_IPC.state, state)
          }).catch(() => undefined)
        }, (enabled) => { analyticsEnabled = enabled })
      },
      stop: async () => {
        analyticsEnabled = false
        stopAccount?.()
        try { await host.stop(requireCleanStop) }
        catch (error) {
          if (!requireCleanStop || !(error instanceof DesktopHostUncleanExitError)) throw error
          // Installation still rejects the unsuccessful task teardown after resources are released.
          updateStopFailure = error
        } finally {
          // A cleanup failure must not replace the stop outcome.
          await textures.dispose().catch((error: unknown) => { console.error('Shared texture cleanup failed', error) })
        }
      },
      updateTasks: (action: 'inspect' | 'lock' | 'unlock') => host.updateTasks(action),
      inspectQuit: () => host.inspectQuit(),
      resolveDragResource: (address: string, signal?: AbortSignal) => host.resolveDragResource(address, signal),
      tell: (message: WindowUseMessage) => { host.tell(message) },
    }
  }, (state) => {
    if (state.phase === 'ready' && hostUrl !== undefined && hostCookie !== undefined) traceSteps.hostReady(hostUrl, hostCookie)
    if (state.phase !== 'ready') traceSteps.hostGone()
    // berberine-trim: widget_mvp.windows reads GET /api/widgets/events of each ready Host. The windows stay open in the gap.
    if (state.phase === 'ready' && hostUrl !== undefined && hostCookie !== undefined && !quitting) widgetWindows.hostReady(hostUrl, hostCookie)
    if (state.phase !== 'ready') widgetWindows.hostGone()
    // berberine-trim: widget_phase2.isolation.supervisor restarts the Host with backoff. It gives up, and the
    // fatal dialog shows, after 4 crashes in 60 s. A Host that never was ready fails loudly at once, as before.
    // if (state.phase === 'error') reportFatal(state.failure, 'host')
    if (state.phase === 'ready') supervisor.ready()
    if (state.phase === 'error' && !supervisor.failed(state.failure, quitting || shuttingDown)) reportFatal(state.failure, 'host')
    else if (!shuttingDown) backendReady = state.phase === 'ready'
  })

  const updateErrors = new WeakMap<DesktopUpdateState, Promise<void>>()
  const showUpdateFailure = (state: DesktopUpdateState): Promise<void> => {
    if (state.phase !== 'error') return Promise.resolve()
    if (isMandatory()) { mandatoryUI?.sync(); return Promise.resolve() }
    let shown = updateErrors.get(state)
    if (shown === undefined) {
      shown = ordinaryMessageBox({ type: 'error', title: locale.messages.updateFailedTitle,
        message: desktopUpdateErrorSummary(state, locale.messages),
        technicalDetails: state.technicalDetails ?? state.message ?? '' }).then(() => {})
      updateErrors.set(state, shown)
    }
    return shown
  }
  const publishUpdate = (state: DesktopUpdateState): DesktopUpdateState => {
    updateJournal?.state(state)
    // berberine-trim: added lines; failures.record.
    const failure = state === updateState ? undefined : updateFailure(state)
    if (failure !== undefined) failureLog.record(failure)
    updateState = state
    mandatoryUI?.sync()
    updateNotice?.observe(state)
    // berberine-trim: packaged_app.release_build. Surface available/ready updates in the macOS menu bar menu.
    if (menuBar !== undefined) {
      const label = state.phase === 'ready'
        ? `Restart to Update${state.version ? ` (v${state.version})` : ''}`
        : state.phase === 'available'
          ? `Update Available${state.version ? ` (v${state.version})` : ''}…`
          : state.phase === 'downloading'
            ? 'Downloading Update…'
            : state.phase === 'verifying'
              ? 'Verifying Update…'
              : 'Check for Updates…'
      menuBar.setUpdateMenuLabel(label)
    }
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(DESKTOP_IPC.updatesPresentation, updatePresentation(state))
    }
    if (state.phase === 'error' && state.failedOperation !== 'check' && state.failedOperation !== 'configuration') {
      if (state.failedOperation === 'install' && fileDragStopped && !quitting) {
        fileDragCleanups.add(installFileDrag())
        fileDragStopped = false
      }
      const restoreHost = state.failedOperation === 'install' && updateStoppedHost && !quitting
      if (state.failedOperation === 'install' && !quitting) {
        operationReportsStopping = shuttingDown
        operationReportStop = undefined
      }
      shellInstallerOwnsQuit = false
      updateStoppedHost = false
      if (restoreHost) {
        // Only confirmed process exit permits replacement before another installation confirmation.
        const hostReady = backend.start(prepareHostEnvironment)
        startup = hostReady
        const recovery = hostReady.then(async () => {
          if (quitting) return
          // A replacement Host can have a new port, cookie, or boot injections even at the same URL.
          navigation = undefined
          await navigateMain(applicationUrl)
          if (backend.host !== undefined) updateJournal?.action('workspace-ready')
        })
        workspaceRecovery = recovery
        void recovery.catch((error: unknown) => { reportFatal(error, 'main') }).finally(() => {
          if (startup === hostReady) startup = undefined
          if (workspaceRecovery === recovery) workspaceRecovery = undefined
        })
      }
      if (updateNotice?.active !== true) void showUpdateFailure(state).catch((error: unknown) => { console.error(error) })
    }
    return state
  }

  const readWelcomeState = async () => {
    if (backend.host === undefined || welcomeBackend === undefined) throw new Error('desktop welcome: backend unavailable')
    return welcomeBackend.read()
  }
  stopForRecovery = async () => {
    const reports = stopOperationReports()
    try { await backend.close() }
    finally { await Promise.all([operationJournal?.drain(500), reports]) }
  }

  // berberine-trim: widget_phase2.isolation.supervisor restarts the Host as the update-failure branch does:
  // a new Host, then the main window loads again. The widget windows stay open; their pages reconnect.
  const restartHost = async (): Promise<void> => {
    const hostReady = backend.start(prepareHostEnvironment)
    startup = hostReady
    try {
      await hostReady
      if (quitting) return
      // A replacement Host has a new port, cookie, and boot injections.
      navigation = undefined
      await navigateMain(applicationUrl)
    } finally {
      if (startup === hostReady) startup = undefined
    }
  }

  const reconcileBackend = (): Promise<void> => {
    startup ??= (async () => {
      await navigateMain(applicationUrl)
      traceSteps.step('main-window-open')
      await backend.start(async () => {
        await Promise.all([manager.applyRelease(), prepareHostEnvironment()])
      })
      if (backend.host !== undefined) await openInitialWindow()
      if (backend.host !== undefined && !isQuitting()) openTraceWindow(() => { traceSteps.step('trace-window-open') })
      if (backend.host !== undefined) updateJournal?.action('workspace-ready')
      // The existing Web document resumes through the boot IPC response.
    })().catch((error: unknown) => {
      updateJournal?.action('workspace-failed')
      reportFatal(error, 'main')
      throw error
    }).finally(() => { startup = undefined })
    return startup
  }

  const manifest: unknown = JSON.parse(await readFile(join(app.getAppPath(), 'package.json'), 'utf8'))
  const channelSettings = new DesktopUpdateSettings(app.getPath('userData'))
  const initialChannel = await channelSettings.load()
  let configVersion: DesktopUpdateConfigVersion = initialChannel.kind === 'ready' ? initialChannel.configVersion : '0'
  channelState = {
    channel: initialChannel.kind === 'ready' ? initialChannel.channel : null,
    unlocked: initialChannel.kind === 'ready' ? initialChannel.unlocked : false,
    changing: false,
    ...(initialChannel.kind === 'error' ? { error: configurationFailure(initialChannel.error) } : {}),
  }
  const updateChannel = initialChannel.kind === 'ready' ? initialChannel.channel : 'stable'
  let cachedBundledDshVersion: string | undefined
  const readBundledDshVersion = (): string =>
    cachedBundledDshVersion ??= app.isPackaged ? readDesktopRuntime(resources.dsh).release.version : app.getVersion()
  const updates = new DesktopUpdateCoordinator(
    publishUpdate,
    async () => {
      // berberine-trim: packaged_app.unused.
      // await commandManager.idle()
      await workspaceRecovery
      await startup?.catch(() => undefined)
      const host = backend.host
      if (host === undefined) throw new DesktopUpdatePreparationError('tasks-unavailable', locale.messages.updateTasksUnavailable)
      const active = await host.updateTasks('inspect')
      const parent = currentDialogWindow()
      // berberine-trim: packaged_app.release_build; changed lines, here and at the confirmation below.
      const ownWindow = usesOwnWindow(parent)
      if (!ownWindow && (parent === undefined || !await prepareDesktopUpdateWindow(parent, locale.messages.updateFullscreenTimeout))) return false
      const ready = desktopUpdateReadyConfirmation(locale.messages, updates.state.version ?? '', process.platform)
      const confirmation: Electron.MessageBoxOptions = {
        type: active ? 'warning' : 'info', title: locale.messages.updateTitle,
        message: active ? locale.messages.updateActiveTasks : ready.message,
        detail: active ? locale.messages.updateActiveTasksDetail : ready.detail,
        buttons: active ? [locale.messages.updateStopTasks, locale.messages.updateLater] : [locale.messages.installAndRestart],
        defaultId: 1, cancelId: 1,
      }
      if (isMandatory()) {
        if (!await mandatoryUI?.confirm(updates.state.version ?? '', active)) return false
      } else if (active || updateNotice?.confirmedRestart(updates.state.version) !== true) {
        const result = updateNotice?.active === true ? await updateNotice.ask(confirmation)
          : await updateDialog.show(ownWindow ? undefined : parent, confirmation)
        if (result.response !== 0 || isMandatory()) return false
      }
      // The update lock rejects new HTTP requests, including analytics intake.
      await track('desktop_upgrade_install_restart_click', {})
      if (backend.host !== host) throw new DesktopUpdatePreparationError('tasks-unavailable', locale.messages.updateTasksUnavailable)
      try {
        const stillActive = await host.updateTasks('lock')
        if (stillActive && !active) throw new DesktopUpdatePreparationError('tasks-changed', locale.messages.updateTasksChanged)
        mandatoryUI?.preparingRestart(stillActive)
        // The embedded Platform document holds credentials issued by the Host that is about to stop.
        await platformView.closeAndWait()
        await disposeFileDrag().catch((error: unknown) => { console.error(error) })
        requireCleanStop = true
        updateStopFailure = undefined
        // berberine-trim: supervisor.replacement_restart; added line. Electron main stops the Host on purpose. No restart
        // runs while the installer owns the quit, and a replacement Host after a failed install is owned only after it is ready.
        supervisor.disarm()
        await Promise.all([backend.stop(), stopOperationReports()])
        updateStoppedHost = true
        // The backend's async cleanup callback can assign this after the reset above.
        const stopFailure = updateStopFailure as DesktopHostUncleanExitError | undefined
        if (stopFailure !== undefined) throw new DesktopUpdatePreparationError('stop-failed', locale.messages.updateStopFailed, stopFailure.message)
        await operationJournal?.drain(500)
        updateJournal?.action('install-confirmed')
        shellInstallerOwnsQuit = true
      } catch (error) {
        operationReportsStopping = shuttingDown
        operationReportStop = undefined
        if (!updateStoppedHost) await host.updateTasks('unlock').catch((unlockError: unknown) => { console.error(unlockError) })
        throw error
      } finally {
        requireCleanStop = false
      }
      return true
    },
    undefined, undefined, undefined,
    (success, reason) => { void track('desktop_upgrade_download_result', { is_success: success, ...reason === undefined ? {} : { error_reason: reason } }) },
    updateChannel,
    undefined,
    () => ({ configVersion, unlocked: channelState?.unlocked ?? false, bundledDshVersion: readBundledDshVersion() }),
  )

  if (initialChannel.kind === 'error') updates.suspendConfiguration(initialChannel.error.path)
  const publishChannel = (state: DesktopChannelState): DesktopChannelState => {
    channelState = state
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(DESKTOP_IPC.updatesChannelChanged, state)
      window.webContents.send(DESKTOP_IPC.updatesPresentation, updatePresentation(updates.state))
    }
    return state
  }

  const updateSchedule = new DesktopUpdateSchedule(updates, resolveDesktopUpdateScheduleConfig(process.env))

  const startDownload = (version: string, revision = updates.revision): Promise<DesktopUpdateState> => {
    void track('desktop_upgrade_click', {})
    updateJournal?.action('download-requested')
    return updates.download(version, revision)
  }
  const downloadUpdate = async (version: string, revision = updates.revision): Promise<DesktopUpdateState> => {
    const state = await startDownload(version, revision)
    if (state.phase !== 'ready' || quitting) return state
    // Only a completed user-driven download opens this prompt; cancelling installation does not reopen it.
    // A confirmation on a hidden window would go unseen, so it waits for the next show; the mandatory
    // flow keeps its own taskbar and Dock attention instead.
    if (!isMandatory()) await windowShown()
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- A quit can begin while the show is awaited.
    if (quitting) return state
    return updates.install(version, revision)
  }
  const windowShown = (): Promise<void> => new Promise((resolve) => {
    if (menuBar !== undefined) { resolve(); return }
    const window = currentDialogWindow()
    if (window === undefined || window.isDestroyed() || window.isVisible()) { resolve(); return }
    window.once('show', () => { resolve() })
    window.once('closed', () => { resolve() })
  })

  protocol.handle(SCHEME, (request) => {
    const url = new URL(request.url)
    // berberine-trim: skins.default. Each berberine page wears the default skin, and the shell holds its sheets.
    const shellRoot = join(resources.dsh, 'node_modules', '@berberine', 'shell', 'dist')
    if (url.hostname === 'shell' && isSkinFile(url.pathname)) return serveDressed(request, shellRoot)
    if (request.url === MESSAGE_PAGE) return serveDressed(request, join(app.getAppPath(), 'renderer'))
    // Shell-owned documents live in the application bundle and never pass through the Host.
    if (url.hostname === 'shell') return serveWebDocument(request, join(app.getAppPath(),
      // berberine-trim: packaged_app.release_build. The skin tokens of the message window are a build asset too.
      // url.pathname === '/design-platform.css' ? 'lib/welcome' : 'renderer'))
      ['/design-platform.css', '/berberine-tokens.css'].includes(url.pathname) ? 'lib/welcome' : 'renderer'))
    // berberine-trim: agent_library.build_gate.render. The check route serves only the page of the running check.
    if (url.hostname === RENDER_CHECK_HOST) return renderChecks.handle(request, shellRequest => serveDressed(shellRequest, shellRoot))
    // berberine-trim: agent_library.serving. A widget origin serves only the page, the shared shell, and the API of its slug.
    const widgetSlug = slugOfHost(url.hostname)
    if (widgetSlug !== undefined) {
      // Node parses the scheme as not special, so `url.origin` is "null". The origin of the page is this one.
      const origin = `${SCHEME}://${url.hostname}`
      // Each response of the origin has the CSP header, also a second HTML file of a page.
      return withWidgetCsp(widgetWindows.handle(request, widgetSlug, {
        shell: (shellRequest, index) => {
          return serveDressed(index ? new Request(`${origin}/widget/index.html`, { method: shellRequest.method }) : shellRequest, shellRoot)
        },
        // A network error while the Host is down: a 503 closes an EventSource for good.
        forward: forwarded => backend.host === undefined || hostUrl === undefined || hostCookie === undefined
          ? Promise.resolve(Response.error()) : forwardWebRequest(forwarded, hostUrl, hostCookie, origin),
      }))
    }
    if (url.hostname === 'app') {
      if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname.startsWith('/assets/')
        || ['/favicon.svg', '/manifest.webmanifest'].includes(url.pathname)) {
        return serveWebDocument(request, join(resources.dsh, 'node_modules', '@deepseek-ai', 'dsh-web-frontend', 'dist'))
      }
      // berberine-trim: widget_mvp.shell serves the widget shell from disk, not from the host (widget.shell_url).
      // Vite builds the page with base /widget/ into dist/widget/, so the path /widget/<file> maps to dist/widget/<file>.
      if (url.pathname === '/widget' || url.pathname.startsWith('/widget/')) {
        // berberine-trim: agent_library.serving. The /widget/ route of the origin app has the CSP header of a widget origin.
        // if (url.pathname === '/widget' || url.pathname === '/widget/') {
        //   return serveWebDocument(new Request(`${SCHEME}://app/widget/index.html`, { method: request.method }), shellRoot)
        // }
        // return serveWebDocument(request, shellRoot)
        if (url.pathname === '/widget' || url.pathname === '/widget/') {
          return withWidgetCsp(serveDressed(new Request(`${SCHEME}://app/widget/index.html`, { method: request.method }), shellRoot))
        }
        return withWidgetCsp(serveDressed(request, shellRoot))
      }
      if (backend.host === undefined || hostUrl === undefined || hostCookie === undefined) {
        // berberine-trim: widget_mvp.shell answers a network error while the host is down. A 503 closes an EventSource for good.
        // return Promise.resolve(new Response(null, { status: 503 }))
        return Promise.resolve(Response.error())
      }
      return forwardWebRequest(request, hostUrl, hostCookie)
    }
    return Promise.resolve(new Response(null, { status: 404 }))
  })

  installDesktopDirectoryPicker(() => mainWindow)
  installMicrophonePermissions(session.defaultSession, () => mainWindow?.webContents)
  const shortcuts = installDesktopShortcuts(() => mainWindow, app.getPath('userData'),
    process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux', () => { refreshApplicationMenu() }, window => updateOverlays.input(window))
  app.on('will-quit', () => { shortcuts.dispose() })

  ipcMain.handle(DESKTOP_IPC.boot, async (event) => {
    assertDesktopSender(event, ['app'])
    await startup
    if (backend.host === undefined || hostUrl === undefined) throw new Error('Desktop Host is unavailable')
    return { injections, streamBaseUrl: new URL(hostUrl).origin }
  })

  ipcMain.handle(DESKTOP_IPC.bootFailed, (event, message: unknown) => {
    assertDesktopSender(event, ['app'])
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) {
      throw new Error('dsh desktop: rejected startup failure from a non-primary frame')
    }
    if (typeof message !== 'string') throw new Error('dsh desktop: startup failure must be text')
    // berberine-trim: widget_phase2.isolation.supervisor. A Host that dies while the main window boots fails that boot.
    // The restart loads the main window again, so the boot failure is not fatal while the supervisor recovers.
    // reportFatal(new Error(message), 'web-boot')
    if (supervisor.recovering) { console.warn('berberine-supervisor: the main window boot failed during a Host restart', message); return }
    reportFatal(new Error(message), 'web-boot')
  })

  ipcMain.handle(DESKTOP_IPC.browserAcquire, (event, workspace: unknown) => {
    assertProductSender(event)
    return browserGuests.acquire(event.sender, workspace)
  })
  ipcMain.handle(DESKTOP_IPC.browserRelease, (event, lease: unknown) => {
    assertProductSender(event)
    return browserGuests.release(event.sender, lease)
  })

  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['ws://127.0.0.1/*', 'wss://127.0.0.1/*'] }, (details, callback) => {
    if (hostUrl === undefined || hostCookie === undefined || details.webContentsId !== mainWindow?.webContents.id) {
      callback({})
      return
    }
    const target = new URL(hostUrl)
    const requested = new URL(details.url)
    if (requested.host !== target.host || requested.protocol !== (target.protocol === 'https:' ? 'wss:' : 'ws:')) { callback({}); return }
    const headers = Object.fromEntries(Object.entries(details.requestHeaders).map(([name, value]) => [name.toLowerCase(), value]))
    if (headers.origin !== 'dsh-app://app') { callback({ cancel: true }); return }
    callback({ requestHeaders: { ...headers, origin: target.origin, cookie: hostCookie, 'sec-fetch-site': 'same-origin' } })
  })

  const assertMainApplication = (event: IpcMainInvokeEvent): BrowserWindow => {
    const owner = mainWindow
    if (owner === undefined || event.sender !== owner.webContents || event.senderFrame !== owner.webContents.mainFrame
      || !event.senderFrame.url.startsWith('dsh-app://app/')) throw new Error('Rejected Platform command')
    return owner
  }
  installFileActions(assertMainApplication, () => hostUrl)
  ipcMain.on(PLATFORM_IPC.bootstrap, (event) => {
    try { event.returnValue = platformView.bootstrap(event) }
    catch { event.returnValue = null }
  })
  ipcMain.handle(PLATFORM_IPC.open, (event, page: unknown, bounds: unknown) => {
    const owner = assertMainApplication(event)
    if (page !== 'usage' && page !== 'top-up') throw new Error('Invalid Platform page')
    return platformView.open(owner, page, platformBounds(bounds))
  })
  ipcMain.handle(PLATFORM_IPC.bounds, (event, bounds: unknown) => {
    assertMainApplication(event)
    platformView.setBounds(platformBounds(bounds))
  })
  ipcMain.handle(PLATFORM_IPC.close, (event) => { assertMainApplication(event); platformView.close() })
  // Only the main window may synchronize its palette with the native material.
  ipcMain.on(DESKTOP_IPC.nativeThemeSet, (_event, _source: unknown) => {
    // berberine-trim: skins.build_source. Electron main is the only writer of the theme source (skins.switch), so the
    // DSH window can not change the skin of the widget windows. The message changes nothing.
    // if (mainWindow === undefined || event.sender !== mainWindow.webContents
    //   || event.senderFrame !== mainWindow.webContents.mainFrame
    //   || !event.senderFrame.url.startsWith(`${SCHEME}://app/`)) return
    // if (source !== 'light' && source !== 'dark' && source !== 'system') return
    // nativeTheme.themeSource = source
  })
  ipcMain.handle(DESKTOP_IPC.localeBootstrap, async (event) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== mainWindow.webContents.mainFrame
      || new URL(event.senderFrame.url).origin !== new URL(applicationUrl).origin) {
      throw new Error('desktop welcome: rejected locale request from an unowned frame')
    }
    if (welcomeBackend === undefined) throw new Error('desktop welcome: backend unavailable')
    return { languages: systemLanguages, preference: await welcomeBackend.readLocalePreference() }
  })
  ipcMain.on(DESKTOP_IPC.localeChanged, (event, next: unknown) => {
    const window = mainWindow
    if (window === undefined || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame
      || typeof next !== 'string') return
    const current = resolveDesktopStartupLocale(next, systemLanguages)
    writeDesktopLocaleCache(app.getPath('userData'), current.id)
    if (current.id === locale.id) return
    locale = current
    platformView.notifyLocaleChanged()
    windowsLanguage = locale.id
    refreshApplicationMenu()
  })
  ipcMain.handle(DESKTOP_IPC.updatesChannelGet, (event) => {
    assertProductSender(event)
    return channelState
  })
  let channelRequests = 0
  ipcMain.handle(DESKTOP_IPC.updatesChannelSet, async (event, channel: unknown): Promise<DesktopChannelChangeResult> => {
    assertProductSender(event)
    if (!isDesktopUpdateChannel(channel)) throw new Error('desktop update: unsupported channel')
    if (channelState === undefined) throw new Error('desktop update: settings are not initialized')
    channelRequests++
    publishChannel({ ...channelState, changing: true })
    try {
      const kind = await updates.switchChannel(channel, async () => {
        try {
          await channelSettings.save(channel)
          configVersion = '1'
          if (channelState !== undefined) channelState = { ...channelState, unlocked: true }
        } catch (error) {
          if (channelSaveFailure(error) === 'uncertain') {
            configVersion = '0'
            updates.suspendConfiguration('desktop update: settings save outcome is unknown')
            publishChannel({
              channel: updates.selectedChannel,
              unlocked: channelState?.unlocked ?? false,
              changing: true,
              error: 'read',
            })
          }
          throw error
        }
      })
      if (kind === 'applied') void mandatoryPolicy?.check('channel-change', true).catch((error: unknown) => { console.error(error) })
      return {
        kind,
        state: publishChannel({
          channel: updates.selectedChannel,
          unlocked: channelState.unlocked,
          changing: --channelRequests > 0,
        }),
      }
    } catch (error) {
      console.error('desktop update: channel change failed', error)
      const state = publishChannel({ ...channelState, changing: --channelRequests > 0,
        ...(updates.configurationFailure === 'cleanup' ? { error: 'cleanup' as const } : {}) })
      return { kind: 'failed', state, reason: channelSaveFailure(error) }
    }
  })
  ipcMain.handle(DESKTOP_IPC.updatesStatus, (event) => {
    assertProductSender(event)
    return updatePresentation(updates.state)
  })
  ipcMain.handle(DESKTOP_IPC.deviceInfo, (event) => {
    assertProductSender(event)
    return readDeviceInfo()
  })
  ipcMain.handle(DESKTOP_IPC.onboardingApiKey, async (event) => {
    assertProductSender(event)
    return (await readWelcomeState()).hasApiKey
  })
  const fromProductDocument = (event: IpcMainEvent): boolean => {
    const window = mainWindow
    return window !== undefined && !window.isDestroyed() && event.sender === window.webContents
      && event.senderFrame === window.webContents.mainFrame && event.senderFrame.url.startsWith(`${SCHEME}://app/`)
  }
  ipcMain.on(DESKTOP_IPC.onboardingActive, (event, active: unknown) => {
    const window = mainWindow
    if (window === undefined || !fromProductDocument(event) || typeof active !== 'boolean') return
    window.setMinimumSize(active ? 960 : 520, 600)
    if (active) {
      const { width, height } = window.getBounds()
      if (width < 960) window.setSize(960, height)
    }
  })
  ipcMain.on(DESKTOP_IPC.sharedTextureImported, (event, id: unknown, result: unknown) => {
    if (fromProductDocument(event) && typeof id === 'number') textures.rendererImported(id, result)
  })
  ipcMain.on(DESKTOP_IPC.sharedTextureReleased, (event, id: unknown) => {
    if (fromProductDocument(event) && typeof id === 'number') textures.rendererReleased(id)
  })
  ipcMain.handle(DESKTOP_IPC.updatesOpen, async (event) => {
    assertProductSender(event)
    await openUpdatePrompt()
  })

  let configurationPrompt: Promise<void> | undefined
  const showConfigurationError = (): Promise<void> => {
    configurationPrompt ??= Promise.resolve().then(async () => {
      while (channelState?.error !== undefined) {
        const result = await ordinaryMessageBox({ type: 'error', title: locale.messages.updateFailedTitle,
          message: configurationMessage(channelState.error, locale.messages),
          ...{ detail: channelSettings.path,
            buttons: [locale.messages.updateReloadSettings, locale.messages.updateShowSettingsFile, locale.messages.updateClose],
            defaultId: 0, cancelId: 2,
            keepOpenAction: { index: 1, run: () => { shell.showItemInFolder(channelSettings.path) } },
            action: { index: 0, run: async () => {
              if (channelRequests > 0 || channelState === undefined) return false
              channelRequests++
              publishChannel({ ...channelState, changing: true })
              try {
                const loaded = await channelSettings.load()
                if (loaded.kind === 'error') {
                  configVersion = '0'
                  publishChannel({ ...channelState, changing: true, error: configurationFailure(loaded.error) })
                  return false
                }
                configVersion = loaded.configVersion
                channelState = { ...channelState, unlocked: loaded.unlocked }
                await updates.switchChannel(loaded.channel, async () => {})
                publishChannel({
                  channel: updates.selectedChannel,
                  unlocked: loaded.unlocked,
                  changing: true,
                })
                return true
              } catch (error) {
                console.error('desktop update: settings reload failed', error)
                publishChannel({ ...channelState,
                  ...(updates.configurationFailure === 'cleanup' ? { error: 'cleanup' as const } : {}) })
                return false
              } finally {
                publishChannel({ ...channelState, changing: --channelRequests > 0 })
              }
            } } },
        }, mandatoryUI?.confirmationWindow ?? currentDialogWindow())
        if (result.response !== 0) return
      }
    }).finally(() => { configurationPrompt = undefined })
    return configurationPrompt
  }

  let promptOperation: Promise<void> | undefined
  let policyAuthenticationQueued = false
  /** Present check results only while their captured channel revision remains current. */
  const openUpdatePrompt = (manual = false): Promise<void> => {
    if (channelState?.error !== undefined) {
      // berberine-trim: packaged_app.release_build; added line. A second click brings the open error to the front.
      if (manual && configurationPrompt !== undefined) updateDialog.focus()
      return showConfigurationError()
    }
    if (manual && updateNotice !== undefined && mandatoryPolicy === undefined) {
      updateNotice.start()
      return Promise.resolve()
    }
    if (authenticationOperation !== undefined) {
      policyAuth?.focus(); updateDialog.focus()
    }
    // berberine-trim: packaged_app.release_build; added lines. A second click brings the open check or answer to the front.
    if (manual && promptOperation !== undefined && updateDialog.isOpen) {
      updateDialog.focus()
      return promptOperation
    }
    if (!isMandatory() && (updates.state.phase === 'downloading' || updates.state.phase === 'verifying')) {
      if (updateDialog.isOpen) {
        updateDialog.focus()
        return Promise.resolve()
      }
      const options = { type: 'info' as const, title: locale.messages.updateCheckTitle,
        message: updates.state.phase === 'downloading' ? locale.messages.updateDownloadInProgress : locale.messages.updateVerifying,
        detail: updates.state.phase === 'downloading' ? locale.messages.updateDownloadDetail : '', buttons: [locale.messages.updateClose], cancelId: 0,
      }
      return ordinaryMessageBox(options).then(() => {}).catch(async (error: unknown) => {
        console.error(error)
        try { await dialog.showMessageBox(options) }
        catch (nativeError) { console.error(nativeError) }
      })
    }
    let failedOperation: 'check' | 'download' | 'install' = 'check'
    promptOperation ??= Promise.resolve().then(async () => {
      if (manual) updateJournal?.action('check-requested')
      const joinedPolicyAuthentication = authenticationOperation !== undefined
      if (joinedPolicyAuthentication) await authenticatePolicy()
      if (isMandatory()) {
        mandatoryUI?.focus()
        if (manual) await Promise.all([checkPolicyManually(), updateSchedule.check(true)])
        return
      }
      let controller: AbortController | undefined
      let progress: Promise<unknown> | undefined
      try {
        let state = updates.state
        const revision = updates.revision
        if (manual || state.phase === 'idle' || (state.phase === 'error' && state.failedOperation === 'check')) {
          controller = new AbortController()
          ordinaryDialogs.add(controller)
          const parent = currentDialogWindow()
          // berberine-trim: packaged_app.release_build; changed lines. The own window opens at the click, so the operator
          // sees the check, and the answer takes its place in the same window.
          const ownWindow = usesOwnWindow(parent)
          progress = parent === undefined && !ownWindow ? Promise.resolve() : updateDialog.show(ownWindow ? undefined : parent, { type: 'info', title: locale.messages.updateCheckTitle,
            message: locale.messages.updateChecking, buttons: [locale.messages.later], cancelId: 0, signal: controller.signal })
          if (!joinedPolicyAuthentication) {
            void checkPolicyManually('deferred').catch((error: unknown) => { console.error(error) })
          }
          state = await updateSchedule.check(true)
        }
        if (revision !== updates.revision) return
        if (isMandatory()) { mandatoryUI?.focus(); return }
        if (state.phase === 'error' && state.failedOperation === 'check') { await showUpdateFailure(state); return }
        if (state.phase === 'idle') {
          await ordinaryMessageBox({ type: 'info', title: locale.messages.updateCheckTitle,
            message: locale.messages.updateCurrent,
            detail: formatDesktopMessage(locale.messages.updateCurrentDetail, { version: app.getVersion() }) })
          return
        }
        if (state.phase === 'ready' || (state.phase === 'error' && state.failedOperation === 'install')) {
          if (state.version !== undefined) {
            failedOperation = 'install'
            await showUpdateFailure(await updates.install(state.version, revision))
          }
          return
        }
        if (state.phase !== 'available' && !(state.phase === 'error' && state.failedOperation === 'download')) return
        if (manual) {
          const result = await ordinaryMessageBox({ title: locale.messages.updateCheckTitle,
            message: formatDesktopMessage(locale.messages.updateAvailable, { version: state.version ?? '' }),
            detail: locale.messages.updateDetail,
            buttons: [locale.messages.updateDownload], cancelId: 1 })
          if (result.response !== 0) return
        }
        if (!isMandatory() && state.version !== undefined) {
          controller?.abort()
          failedOperation = 'download'
          await showUpdateFailure(await downloadUpdate(state.version, revision))
        }
      } finally {
        controller?.abort()
        if (controller !== undefined) ordinaryDialogs.delete(controller)
        await progress
      }
    }).catch((error: unknown) => showUpdateFailure({ phase: 'error', failedOperation,
      message: desktopErrorState(error).message }))
      .finally(() => { promptOperation = undefined; flushQueuedPolicyAuthentication() })
    return promptOperation
  }

  let authenticationOperation: Promise<DesktopPolicyState | undefined> | undefined
  const authenticatePolicy = () => {
    if (authenticationOperation !== undefined) { policyAuth?.focus(); updateDialog.focus() }
    authenticationOperation ??= runPolicyAuthentication().finally(() => { authenticationOperation = undefined })
    return authenticationOperation
  }
  const flushQueuedPolicyAuthentication = (): void => {
    if (!policyAuthenticationQueued || promptOperation !== undefined || authenticationOperation !== undefined
      || isMandatory() || quitting) return
    policyAuthenticationQueued = false
    void authenticatePolicy().catch((error: unknown) => { console.error(error) })
  }
  const queuePolicyAuthentication = (): void => {
    if (!desktopSettings.updates.allowTestAuthPopupWindow) return
    if (authenticationOperation !== undefined) {
      policyAuth?.focus(); updateDialog.focus()
      return
    }
    policyAuthenticationQueued = true
    flushQueuedPolicyAuthentication()
  }
  const runPolicyAuthentication = async () => {
    if (!desktopSettings.updates.allowTestAuthPopupWindow
      || policyAuth === undefined || mandatoryPolicy === undefined || quitting) return undefined
    const parent = mandatoryUI?.confirmationWindow ?? currentDialogWindow()
    if (parent === undefined) return undefined
    const consent = await updateDialog.show(parent, { type: 'info', title: locale.messages.policyLoginTitle,
      message: locale.messages.policyLoginRequired, buttons: [locale.messages.policyLogin, locale.messages.later], cancelId: 1 })
    if (consent.response !== 0 || isQuitting()) return undefined
    const outcome = await policyAuth.login()
    if (isQuitting() || outcome === 'cancelled') return undefined
    if (outcome === 'failed') {
      await updateDialog.show(parent, { type: 'error', title: locale.messages.policyLoginTitle,
        message: locale.messages.policyLoginFailed, buttons: [locale.messages.updateAcknowledge], cancelId: 0 })
      return undefined
    }
    // Drain a pre-login request before asking the server to evaluate the new cookies.
    await mandatoryPolicy.check('login-return')
    if (isQuitting()) return undefined
    return mandatoryPolicy.check('login-return', true)
  }

  const checkPolicyManually = async (authentication: 'immediate' | 'deferred' = 'immediate') => {
    if (authenticationOperation !== undefined) return authenticatePolicy()
    const policy = await mandatoryPolicy?.check('manual', true)
    if (policy?.error !== 'authentication-required' || !desktopSettings.updates.allowTestAuthPopupWindow) return policy
    if (authentication === 'immediate') return authenticatePolicy()
    queuePolicyAuthentication()
    return policy
  }

  const automaticCheck = (): void => {
    if (!quitting) void mandatoryPolicy?.check('foreground-or-resume').catch((error: unknown) => { console.error(error) })
    if (!quitting) void updateSchedule.check().catch((error: unknown) => { console.error(error) })
  }
  powerMonitor.on('resume', automaticCheck)
  app.on('will-quit', () => {
    updateSchedule.dispose()
    powerMonitor.off('resume', automaticCheck)
    updates.dispose()
  })

  const applicationIconPath = development ? join(app.getAppPath(), 'resources', 'icon-windows.png')
    : join(process.resourcesPath, 'icon.png')
  const identity = desktopBuildIdentity()
  const buildDetail = (): string => {
    const labels = currentDesktopLocale().messages
    const build = formatDesktopMessage(labels.buildIdentity, { build: String(identity.build ?? '—'), commit: identity.commit?.slice(0, 7) ?? '—' })
    return [build, identity.dirty && labels.buildModified, identity.development && labels.buildDevelopment].filter(Boolean).join(' · ')
  }
  app.setAboutPanelOptions({
    // berberine-trim: packaged_app.rebrand.
    // applicationName: 'DeepSeek Harness',
    applicationName: 'berberine',
    applicationVersion: identity.version,
    version: buildDetail(),
    copyright: '',
    iconPath: applicationIconPath,
  })
  // A custom application menu replaces Electron's default menu, so macOS needs
  // its standard menus and application hide commands declared explicitly.
  // Keep app.name stable: Electron derives its default userData directory from it.
  const darwin = process.platform === 'darwin'
  // A copy of Electron 44's macOS Edit menu that binds Paste and Match Style to Shift+Command+V
  // (#7782) and keeps Electron's Option+Shift+Command+V as a hidden alias.
  const macEditMenu = (messages: DesktopMessages): MenuItemConstructorOptions => ({ role: 'editMenu', submenu: [
    { role: 'undo' },
    { role: 'redo' },
    { type: 'separator' },
    { role: 'cut' },
    { role: 'copy' },
    { role: 'paste' },
    { role: 'pasteAndMatchStyle', accelerator: 'Shift+Command+V' },
    { role: 'pasteAndMatchStyle', accelerator: 'Option+Shift+Command+V', visible: false, acceleratorWorksWhenHidden: true },
    { role: 'delete' },
    { role: 'selectAll' },
    { type: 'separator' },
    { label: messages.substitutionsMenu, submenu: [
      { role: 'showSubstitutions' },
      { type: 'separator' },
      { role: 'toggleSmartQuotes' },
      { role: 'toggleSmartDashes' },
      { role: 'toggleTextReplacement' },
    ] },
    { label: messages.speechMenu, submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }] },
  ] })
  const platformMenus = (): MenuItemConstructorOptions[] => darwin
    ? [shortcuts.fileMenu(currentDesktopLocale().messages), macEditMenu(currentDesktopLocale().messages), { role: 'windowMenu' }]
    : [{ role: 'editMenu' }]
  const hideCommands: MenuItemConstructorOptions[] = darwin
    ? [{ role: 'hide', label: currentDesktopLocale().messages.hideApplication },
      { role: 'hideOthers', label: currentDesktopLocale().messages.hideOtherApplications },
      { role: 'unhide', label: currentDesktopLocale().messages.showAllApplications }, { type: 'separator' }]
    : []
  const applicationItems = (): MenuItemConstructorOptions[] => [
    // Windows has no system About panel; Electron's fallback is a plain
    // message box, so the shell shows its own dimmed dialog instead.
    process.platform === 'win32'
      ? { label: currentDesktopLocale().messages.aboutMenu,
        click: () => { void showAbout().catch((error: unknown) => { console.error(error) }) } }
      : { label: currentDesktopLocale().messages.aboutMenu, role: 'about' },
    { type: 'separator' },
    shortcuts.settingsMenuItem(currentDesktopLocale().messages.settingsMenu,
      enteredWorkspace && !isMandatory(), () => { focusPrimaryWindow() }),
    { type: 'separator' },
    { label: currentDesktopLocale().messages.checkUpdatesMenu, click: () => { void openUpdatePrompt(true) } },
    // berberine-trim: packaged_app.unused.
    // ...process.platform === 'darwin' || process.platform === 'win32'
    //   ? [{ label: currentDesktopLocale().messages.cliCommandMenu, click: () => { void commandManager.show() } }] : [],
    { type: 'separator' },
    ...development ? [
      { label: currentDesktopLocale().messages.reloadPageMenu, role: 'reload' as const },
      { label: currentDesktopLocale().messages.restartAppHostMenu, click: () => {
        if (quitting) return
        app.relaunch()
        quitWithoutConfirmation()
      } },
    ] : [],
    { role: 'toggleDevTools', label: currentDesktopLocale().messages.toggleDevToolsMenu },
    { type: 'separator' },
    ...hideCommands,
    { role: 'quit', ...(darwin ? { label: currentDesktopLocale().messages.quitApplication }
      : process.platform === 'win32' ? { label: currentDesktopLocale().messages.exitApplication } : {}) },
  ]
  const devToolsF12Shortcut: MenuItemConstructorOptions = { role: 'toggleDevTools', visible: false, accelerator: 'F12' }
  const windowsDevToolsShortcuts: MenuItemConstructorOptions[] = [
    { role: 'toggleDevTools', visible: false },
    devToolsF12Shortcut,
  ]
  const refreshApplicationMenu = (): void => {
    Menu.setApplicationMenu(Menu.buildFromTemplate(process.platform === 'win32'
      ? windowsDevToolsShortcuts : [{
        label: darwin ? app.name : currentDesktopLocale().messages.application,
        submenu: [...applicationItems(), devToolsF12Shortcut],
      }, ...platformMenus()]))
    tray?.relabel()
  }
  refreshApplicationMenu()
  const trayIconPath = development ? join(app.getAppPath(), 'resources', 'tray-windows.ico') : join(process.resourcesPath, 'tray.ico')
  if (process.platform === 'win32') {
    // The tray is the way back to a hidden window; without it, relaunching the application still focuses it.
    try {
      tray = new DesktopTray({ iconPath: trayIconPath, locale: currentDesktopLocale,
        open: () => { focusPrimaryWindow() }, quit: () => { app.quit() } })
    } catch (error) { console.warn('desktop tray: unavailable', error) }
  }
  // berberine-trim: main_widget.menu_bar. The menu bar icon is the only way into the app on macOS, so a failure here
  // is fatal: a throw now, or a menu bar that does not start later, shows the fatal dialog, the way to quit.
  // "Quit berberine" takes the quit path of today. Added lines.
  if (darwin) {
    // berberine-trim: first_run.wizard.window; added lines. The setup window opens on the display of the menu bar icon.
    const berberineFolder = join(resolveDshHome(undefined, process.env), 'berberine')
    const setup = new DesktopSetupWindow({ app, record: join(berberineFolder, FIRST_RUN_RECORD), iconBounds: () => menuBar?.tray.getBounds() })
    setupWindow = setup
    updateNotice = new DesktopUpdateNotice({
      state: () => updates.state,
      check: () => { updateJournal?.action('check-requested'); return updateSchedule.check(true) },
      download: version => startDownload(version),
      install: version => updates.install(version),
      messages: () => locale.messages,
      appVersion: () => app.getVersion(),
      dock: (items) => { widgetWindows.dock.setNative(items) },
      show: options => updateDialog.show(undefined, options),
      focus: () => { updateDialog.focus() },
      cancel: () => { updateDialog.cancel() },
    })
    menuBar = new DesktopMenuBar(app, {
      // The app is an LSUIElement app: without the front, the panel can open behind the window of the active app.
      about: () => { app.focus({ steal: true }); app.showAboutPanel() },
      // berberine-trim: packaged_app.release_build. Expose in-app updates in the macOS menu bar menu, only in a build with
      // an update source (head.status, Packaged app): elsewhere a check only gives an error.
      ...(updates.hasUpdateSource ? { checkForUpdates: () => { void openUpdatePrompt(true) } } : {}),
      iconPath: development ? join(app.getAppPath(), 'resources', 'trayTemplate.png') : join(process.resourcesPath, 'trayTemplate.png'),
      // berberine-trim: main_widget.panel. The quit function is shared with Quit in the panel.
      // quit: () => { app.quit() },
      quit: requestQuit,
      failed: (error, source) => { reportFatal(error, source) },
      // The DSH window never shows on macOS, so the panel is the user attention that ends a cancelled shutdown.
      attention: () => { sessionEnding = false },
      // berberine-trim: first_run.wizard.first_start. The first start opens the setup window, not the panel on its
      // Connect tab (connect.wizard.first_start). Old line:
      // connectSeen: join(resolveDshHome(undefined, process.env), 'berberine', 'connect-seen'),
      setupGuide: () => { setup.open() },
      panelLoaded: () => { if (isFirstStart(berberineFolder, process.env)) setup.open() },
    })
    // berberine-trim: dock.window.menu; added lines. Settings… of a dock item opens the panel on the detail of the widget.
    const panel = menuBar
    widgetWindows.setDockSettings((slug) => { panel.open({ detail: slug }) })
    // berberine-trim: switcher.window; added line. The switcher window and its page wait hidden for the first press.
    widgetWindows.switcher.prepare()
  }
  const backgroundNotice = process.platform === 'win32'
    ? new DesktopBackgroundNotice({ markerPath: join(app.getPath('userData'), 'background-close-confirmed'),
      locale: () => locale, show: ordinaryMessageBox, focus: () => { updateDialog.focus() } })
    : undefined
  const quitConfirmation = new DesktopQuitConfirmation({
    locale: () => locale,
    inspect: () => backend.host?.inspectQuit(),
    // No owner window: a hidden window stays hidden and the native box is its own top-level window.
    show: options => dialog.showMessageBox(options),
    // macOS raises the open alert with the application; Electron exposes no handle to the Windows task
    // dialog, so a repeated request there only joins the open decision.
    focus: () => { if (process.platform === 'darwin') app.focus({ steal: true }) },
    // The task dialog draws its main icon at the system icon size; the multi-size ICO yields that
    // size directly, where the 1024 px PNG would be scaled down by GDI.
    ...(process.platform === 'win32' ? { icon: nativeImage.createFromPath(trayIconPath) } : {}),
  })

  if (process.platform === 'win32') {
    ipcMain.handle(DESKTOP_IPC.windowsMenu, (event, name: unknown, x: unknown, y: unknown) => {
      assertDesktopSender(event, ['app'])
      if (mainWindow === undefined || event.sender !== mainWindow.webContents
        || event.senderFrame !== mainWindow.webContents.mainFrame) throw new Error('desktop menu: rejected sender')
      if ((name !== 'application' && name !== 'edit')
        || typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)
        || x < 0 || y < 0 || x > 100_000 || y > 100_000) throw new Error('desktop menu: invalid popup request')
      const window = mainWindow
      // Editor-owned history listens to key events rather than Chromium's native undo stack.
      const editItem = (label: string, keyCode: string, modifiers: Array<'control'>, accelerator?: string): MenuItemConstructorOptions => ({
        label,
        ...(accelerator === undefined ? {} : { accelerator }),
        click: () => {
          shortcuts.sendEditingKey(keyCode, modifiers)
        },
      })
      const items: MenuItemConstructorOptions[] = name === 'application' ? applicationItems() : [
        editItem(currentDesktopLocale().messages.undo, 'Z', ['control'], 'Ctrl+Z'),
        editItem(currentDesktopLocale().messages.redo, 'Y', ['control'], 'Ctrl+Y'),
        { type: 'separator' },
        editItem(currentDesktopLocale().messages.cut, 'X', ['control'], 'Ctrl+X'),
        editItem(currentDesktopLocale().messages.copy, 'C', ['control'], 'Ctrl+C'),
        editItem(currentDesktopLocale().messages.paste, 'V', ['control'], 'Ctrl+V'),
        editItem(currentDesktopLocale().messages.delete, 'Delete', []),
        { type: 'separator' },
        editItem(currentDesktopLocale().messages.selectAll, 'A', ['control'], 'Ctrl+A'),
      ]
      const zoom = mainWindow.webContents.getZoomFactor()
      return new Promise<void>((resolve) => {
        Menu.buildFromTemplate(items).popup({ window, x: Math.round(x * zoom), y: Math.round(y * zoom), callback: resolve })
      })
    })
    ipcMain.on(DESKTOP_IPC.windowsAppearance, (event, _language: unknown, color: unknown, symbolColor: unknown) => {
      if (mainWindow === undefined || event.sender !== mainWindow.webContents
        || event.senderFrame !== mainWindow.webContents.mainFrame) return
      if (!event.senderFrame.url.startsWith(`${SCHEME}://app/`)) return
      // Document lang starts as English before Host locale bootstrap; only localeChanged owns shell language.
      // Empty colors precede client stylesheet installation; only CSS color values cross IPC.
      const validColor = (value: unknown): value is string => typeof value === 'string'
        && /^(?:#[\da-f]{3,8}|rgba?\([\d.,%\s]+\))$/iu.test(value)
      if (validColor(color) && validColor(symbolColor)) mainWindow.setTitleBarOverlay({ color, symbolColor })
    })
  }

  const hideMainWindow = (window: BrowserWindow): void => {
    if (process.platform === 'darwin' && window.isFullScreen()) {
      // Hiding a fullscreen window leaves an empty black space; leave fullscreen first.
      window.once('leave-full-screen', () => { if (!window.isDestroyed()) window.hide() })
      window.setFullScreen(false)
    } else {
      window.hide()
    }
  }
  const createMainWindow = (): BrowserWindow => {
    const window = createWindow(appPreload, false, true)
    mainWindow = window
    browserGuests.bind(window, (guest, name) => shortcuts.attachGuest(window, guest, name))
    shortcuts.attach(window)
    window.on('focus', automaticCheck)
    // Closing hides: the page and the Host keep running, and the next show resumes the same document.
    window.on('close', (event) => {
      if (quitting || shellInstallerOwnsQuit || sessionEnding) return
      event.preventDefault()
      if (updateDialog.isOpen) { updateDialog.focus(); return }
      const hide = (): void => {
        if (!quitting && !shellInstallerOwnsQuit && !sessionEnding && !window.isDestroyed()) hideMainWindow(window)
      }
      if (backgroundNotice === undefined) hide()
      else backgroundNotice.close(hide)
    })
    if (process.platform === 'win32') {
      // Shutdown, restart, and log-off must not wait on a confirmation. query-session-end is only a
      // question that another application can veto without any follow-up message, so it does not count.
      window.on('session-end', () => { sessionEnding = true })
    } else {
      // The macOS power-off notification arrives before the terminate request; a cancelled shutdown
      // leaves the process running, and user attention on the window shows the session continues.
      window.on('focus', () => { sessionEnding = false })
      window.on('show', () => { sessionEnding = false })
    }
    window.on('closed', () => {
      if (mainWindow !== window) return
      mainWindow = undefined
      void textures.reset().catch((error: unknown) => { console.error('Shared texture cleanup failed', error) })
    })
    window.webContents.on('console-message', (details) => {
      if (details.level !== 'error') return
      rendererConsole.push(`${details.sourceId}:${String(details.lineNumber)} ${details.message}`)
    })
    window.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      if (isMainFrame && code !== -3 && !quitting && !window.isDestroyed()) {
        reportFatal(new Error(`Desktop page failed to load: ${url} (${String(code)}: ${description})`), 'renderer')
      }
    })
    window.webContents.on('preload-error', (_event, _path, error) => {
      if (!quitting && !window.isDestroyed()) reportFatal(error, 'renderer')
    })
    // Only a committed cross-document navigation replaces the document; cancelled, intercepted, and same-document
    // navigations keep its textures.
    window.webContents.on('did-navigate', () => {
      void textures.reset().catch((error: unknown) => { console.error('Shared texture cleanup after navigation failed', error) })
    })
    window.webContents.on('render-process-gone', (_event, details) => {
      void textures.reset().catch((error: unknown) => { console.error('Shared texture cleanup failed', error) })
      navigation = undefined
      if (!quitting && !window.isDestroyed() && details.reason !== 'clean-exit') {
        reportFatal(new Error(`Desktop renderer exited: ${details.reason}`), 'renderer')
      }
    })
    return window
  }
  const enterWorkspace = async ({ activate = true }: { activate?: boolean } = {}): Promise<void> => {
    if (quitting) return
    const window = mainWindow ?? createMainWindow()
    await navigateMain(applicationUrl)
    if (isQuitting() || recovery.active || window.isDestroyed()) return
    if (process.platform === 'win32') window.setBackgroundColor(chromeFallbackFill())
    // berberine-trim: main_widget.provisional. macOS keeps the DSH window loaded and hidden; the panel is the app window.
    // if (activate) window.show()
    // else window.showInactive()
    if (!darwin) {
      if (activate) window.show()
      else window.showInactive()
    }
    const wasInWorkspace = enteredWorkspace
    enteredWorkspace = true
    if (!wasInWorkspace) refreshApplicationMenu()
    if (welcomeWindow !== undefined) {
      welcomeWindow.close()
      window.webContents.send(DESKTOP_IPC.enterWorkspace)
    }
    welcomeWindow = undefined
    if (raiseAfterUpdate) {
      raiseAfterUpdate = false
      window.moveTop()
      window.focus()
    }
    // berberine-trim: main_widget.provisional. No DevTools window for the hidden DSH window on macOS.
    // if (activate && development && process.env.DSH_DESKTOP_OPEN_DEVTOOLS !== '0') {
    if (activate && development && !darwin && process.env.DSH_DESKTOP_OPEN_DEVTOOLS !== '0') {
      window.webContents.openDevTools({ mode: 'detach' })
    }
  }
  let openingWelcome: Promise<void> | undefined
  const showWelcome = (): Promise<void> => {
    if (quitting) return Promise.resolve()
    if (welcomeWindow !== undefined && !welcomeWindow.isDestroyed()) {
      if (!welcomeWindow.isVisible()) void track('auth_page_view', {})
      welcomeWindow.show()
      welcomeWindow.focus()
      return Promise.resolve()
    }
    openingWelcome ??= (async () => {
      welcomeWindow = await openWelcomeWindow(locale, {
        analytics: track,
        analyticsEnabled: () => Promise.resolve(analyticsEnabled),
        takeNotice: () => {
          const notice = pendingWelcomeNotice
          pendingWelcomeNotice = undefined
          return Promise.resolve(notice)
        },
        startSignIn: async () => {
          if (welcomeBackend === undefined) throw new Error('desktop welcome: backend unavailable')
          return welcomeBackend.account.start(desktopClientMetadata(locale.id))
        },
        cancelSignIn: async (id) => {
          if (welcomeBackend === undefined) throw new Error('desktop welcome: backend unavailable')
          return welcomeBackend.account.cancel(id)
        },
        copySignInLink: async (id) => {
          const state = await welcomeBackend?.account.state()
          if (state?.attempt?.id !== id || state.attempt.phase !== 'waiting-browser' || state.attempt.authorizeUrl === undefined) {
            throw new Error('desktop welcome: login link is unavailable')
          }
          await clipboard.writeText(platformLoginUrl(state.attempt.authorizeUrl))
        },
        saveApiKey: async (apiKey) => {
          if (backend.host === undefined || welcomeBackend === undefined) return { ok: false }
          const saved = await welcomeBackend.save(apiKey)
          if (!saved.ok) return saved
          await enterWorkspace()
          return { ok: true }
        },
        skip: enterWorkspace,
      })
      const window = welcomeWindow
      window.once('closed', () => {
        void welcomeBackend?.account.state().then((state) => {
          if (state.attempt !== null && !enteredWorkspace) return welcomeBackend?.account.cancel(state.attempt.id)
          return undefined
        }).catch(() => undefined)
      })
      window.once('closed', () => {
        if (welcomeWindow === window) welcomeWindow = undefined
        if (enteredWorkspace || recovery.active) return
        // Nothing runs before the workspace opens. macOS keeps the Dock convention and drops the
        // unused main window so the next activation rebuilds the welcome; elsewhere the close quits.
        if (process.platform === 'darwin') mainWindow?.destroy()
        else app.quit()
      })
      if (isQuitting() || recovery.active || enteredWorkspace) window.close()
      else mainWindow?.hide()
    })().finally(() => { openingWelcome = undefined })
    return openingWelcome
  }
  const openInitialWindow = async (): Promise<void> => {
    if (quitting || recovery.active) return
    // berberine-trim: trim.startup opens the main window at once. The welcome read calls llm, and the trim turns llm off.
    // const state = await readWelcomeState()
    // if (isQuitting() || backend.state.phase !== 'ready') return
    // nativeTheme.themeSource = state.themePreference
    // locale = resolveDesktopStartupLocale(state.localePreference, systemLanguages)
    // writeDesktopLocaleCache(app.getPath('userData'), locale.id)
    // windowsLanguage = locale.id
    // refreshApplicationMenu()
    // if (!enteredWorkspace && needsWelcome({ loggedIn: state.loggedIn, hasApiKey: state.hasApiKey })) {
    //   // A later login must retain its own activation policy instead of replaying startup focus.
    //   raiseAfterUpdate = false
    //   await showWelcome()
    // } else {
    //   await enterWorkspace()
    // }
    if (isQuitting() || backend.state.phase !== 'ready') return
    await enterWorkspace()
  }
  focusPrimaryWindow = () => {
    if (quitting) return
    if (isMandatory()) { mandatoryUI?.focus(); return }
    // berberine-trim: main_widget.menu_bar. On macOS a second launch and dsh://open open the panel (widget.relaunch).
    // berberine-trim: main_widget.provisional. A second launch opens the panel on the Widgets tab, its first tab.
    // if (menuBar !== undefined) { menuBar.open(); return }
    if (menuBar !== undefined) { menuBar.open({ firstTab: true }); return }
    const window = welcomeWindow ?? mainWindow
    if (window === undefined || window.isDestroyed()) {
      try { createMainWindow() } catch (error) { reportFatal(error, 'main'); return }
      void (backend.state.phase === 'ready' ? openInitialWindow() : navigateMain(applicationUrl)).catch((error: unknown) => { reportFatal(error, 'main') })
      return
    }
    // Startup and sign-out select the visible window before activation may reveal the workspace.
    if (window === mainWindow && !enteredWorkspace) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }

  // berberine-trim: packaged_app.rebrand. External URL scheme berberine://open (internal renderer scheme remains dsh-app).
  // if (app.isPackaged || process.env.DSH_DESKTOP_DEV_APP === '1') app.setAsDefaultProtocolClient('dsh')
  // app.on('open-url', (event, url) => {
  //   event.preventDefault()
  //   if (url === 'dsh://open' || url === 'dsh://open/') focusPrimaryWindow()
  // })
  if (app.isPackaged || process.env.DSH_DESKTOP_DEV_APP === '1') app.setAsDefaultProtocolClient('berberine')
  app.on('open-url', (event, url) => {
    event.preventDefault()
    if (url === 'berberine://open' || url === 'berberine://open/') focusPrimaryWindow()
  })

  // berberine-trim: main_widget.menu_bar. A relaunch of the running app opens the panel, also while a widget window shows.
  // app.on('activate', (_event, hasVisibleWindows) => {
  //   if (!hasVisibleWindows) focusPrimaryWindow()
  // })
  app.on('activate', (_event, hasVisibleWindows) => {
    // berberine-trim: first_run.wizard.window; added line. While the setup window exists, the Dock icon shows it.
    if (setupWindow?.current !== undefined) { setupWindow.open(); return }
    if (!hasVisibleWindows || menuBar !== undefined) focusPrimaryWindow()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  if (process.platform !== 'win32') powerMonitor.on('shutdown', () => { sessionEnding = true })
  // berberine-trim: packaged_app. Added lines. Graceful SIGTERM shutdown for launchd, CLI callers, and packaged smoke
  // runs, where @electron/fuses turns `--inspect` off.
  const onSigterm = (): void => { quitWithoutConfirmation() }
  if (process.platform !== 'win32') nodeProcess.once('SIGTERM', onSigterm)
  const finishQuit = (): void => {
    // berberine-trim: packaged_app. Added line: a quit ends the SIGTERM quit.
    nodeProcess.off('SIGTERM', onSigterm)
    quitting = true
    // berberine-trim: widget_mvp.windows stops its stream at once. It awaits nothing, so it cannot hold the quit.
    updateNotice?.stop()
    widgetWindows.stop()
    // berberine-trim: agent_library.build_gate.render. A running check ends with its window.
    renderChecks.stop()
    // berberine-trim: widget_phase2.isolation.supervisor drops a waiting restart, so it cannot hold the quit.
    supervisor.dispose()
    shuttingDown = true
    updateJournal?.action('quit-requested')
    quitConfirmation.dispose()
    backgroundNotice?.dispose()
    tray?.dispose()
    // berberine-trim: main_widget.menu_bar; added line.
    menuBar?.dispose()
    stopAccount?.()
    if (welcomeWindow !== undefined && !welcomeWindow.isDestroyed()) welcomeWindow.hide()
    if (mainWindow !== undefined && !mainWindow.isDestroyed()) mainWindow.hide()
    updateSchedule.dispose()
    updateDialog.dispose()
    mandatoryUI?.dispose()
    void Promise.all([stopOperationReports(), Promise.resolve(mandatoryPolicy?.dispose()).then(() => policyAuth?.dispose()),
      // berberine-trim: safe_host.port closes the MCP port and removes its port file after the Host stops.
      // backend.close().then(async () => { await operationJournal?.drain(500) }, async (error: unknown) => {
      //   await operationJournal?.drain(500)
      //   throw error
      // }),
      backend.close().then(async () => { mcpPortOwner?.close(); await operationJournal?.drain(500) }, async (error: unknown) => {
        mcpPortOwner?.close()
        await operationJournal?.drain(500)
        throw error
      }),
      platformView.dispose(),
      disposeFileDrag(),
    ].map(cleanup => cleanup.catch((error: unknown) => { console.error(error) })))
      .then(() => { app.quit() })
  }
  app.on('before-quit', (event) => {
    if (shellInstallerOwnsQuit) {
      // berberine-trim: packaged_app. Added line: a quit ends the SIGTERM quit.
      nodeProcess.off('SIGTERM', onSigterm)
      shuttingDown = true
      // berberine-trim: widget_mvp.windows stops its stream at once.
      updateNotice?.stop()
      widgetWindows.stop()
      // berberine-trim: agent_library.build_gate.render. A running check ends with its window.
      renderChecks.stop()
      // berberine-trim: widget_phase2.isolation.supervisor drops a waiting restart.
      supervisor.dispose()
      quitConfirmation.dispose()
      backgroundNotice?.dispose()
      updateJournal?.action('quit-requested')
      tray?.dispose()
      // berberine-trim: main_widget.menu_bar; added line.
      menuBar?.dispose()
      updateDialog.dispose()
      mandatoryUI?.dispose()
      // Installation preparation already awaited Platform storage cleanup.
      void platformView.dispose().catch((error: unknown) => { console.error(error) })
      return
    }
    if (quitting) return
    event.preventDefault()
    if (skipQuitConfirmation || sessionEnding) { finishQuit(); return }
    void quitConfirmation.confirm().then((approved) => {
      if (quitting || shellInstallerOwnsQuit) return
      if (approved) { finishQuit(); return }
      // A quit that started from closing the welcome window destroyed it; a cancelled quit needs it back.
      if (!enteredWorkspace && !recovery.active) void showWelcome().catch((error: unknown) => { reportFatal(error, 'main') })
    }).catch((error: unknown) => { console.error(error); if (!quitting && !shellInstallerOwnsQuit) finishQuit() })
  })

  mainWindow = createMainWindow()
  if (typeof manifest !== 'object' || manifest === null) throw new Error('desktop policy: invalid application manifest')
  const developmentPolicy = app.isPackaged ? undefined : process.env.DSH_DESKTOP_MANDATORY_UPDATE_CONFIG
  const policyInput: unknown = app.isPackaged
    ? ('dshMandatoryUpdatePolicy' in manifest ? manifest.dshMandatoryUpdatePolicy : undefined)
    : developmentPolicy === undefined ? undefined : JSON.parse(developmentPolicy) as unknown
  const policyConfig = resolveDesktopPolicyConfig(policyInput, !app.isPackaged)
  if (policyConfig !== undefined) {
    if (policyConfig.authentication === 'feishu-test') {
      policyAuth = new DesktopPolicyTestAuth(policyConfig.origin, policyConfig.allowedAuthOrigins, locale,
        () => mandatoryUI?.confirmationWindow ?? currentDialogWindow(),
        (event) => { console.info(`desktop policy authentication: ${event}`); updateJournal?.action(`policy-login-${event}`) })
    }
    if (!['win32', 'darwin'].includes(process.platform) || !['x64', 'arm64'].includes(process.arch)) throw new Error('desktop policy: unsupported platform')
    let wasBlocking = false
    mandatoryPolicy = new DesktopMandatoryUpdatePolicy(policyConfig, {
      platform: process.platform as 'win32' | 'darwin', arch: process.arch as 'x64' | 'arm64',
      get channel() { return updates.selectedChannel },
      bundledDshVersion: readBundledDshVersion(),
    }, (state) => {
      if (state.error !== 'authentication-required') policyAuthenticationQueued = false
      if (state.blocking) {
        for (const controller of ordinaryDialogs) controller.abort()
        if (!wasBlocking) updateDialog.cancel()
      }
      mandatoryUI?.sync()
      if (state.blocking && !wasBlocking) void updateSchedule.check(false, true).catch((error: unknown) => { console.error(error) })
      if (state.blocking !== wasBlocking) {
        wasBlocking = state.blocking
        refreshApplicationMenu()
      }
    }, policyAuth?.request, () => desktopClientMetadata(locale.id))
    const policy = mandatoryPolicy
    mandatoryUI = new DesktopMandatoryUpdateWindow({
      overlays: updateOverlays,
      preload: fileURLToPath(new URL('./preload-mandatory.cjs', import.meta.url)), locale,
      allowedPageOrigins: policyConfig.allowedPageOrigins, parent: () => mainWindow,
      policy: () => policy.state, update: () => updates.state,
      refresh: async () => {
        if (channelState?.error !== undefined) await showConfigurationError()
        if (channelState?.error === undefined) await Promise.all([checkPolicyManually(), updateSchedule.check(true)])
      },
      download: downloadUpdate, install: version => updates.install(version),
    })
    void mandatoryPolicy.check('launch').then((state) => {
      if (app.isPackaged && state.error === 'authentication-required' && !isQuitting()) queuePolicyAuthentication()
    }).catch((error: unknown) => { console.error(error) })
  }
  automaticCheck()
  await reconcileBackend().catch(() => undefined)
  // Window lifecycle callbacks run while backend startup is pending.
  if (isQuitting()) return
  const window = currentMainWindow()
  // berberine-trim: main_widget.provisional. No DevTools window for the hidden DSH window on macOS.
  // if (window !== undefined && development && process.env.DSH_DESKTOP_OPEN_DEVTOOLS !== '0') {
  if (window !== undefined && development && !darwin && process.env.DSH_DESKTOP_OPEN_DEVTOOLS !== '0') {
    window.webContents.openDevTools({ mode: 'detach' })
  }
  publishUpdate(updateState)
}

const ownsDesktopInstance = claimDesktopSingleInstance(app, () => { focusPrimaryWindow() })

if (ownsDesktopInstance) void app.whenReady().then(main).catch(async (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(error)
  const diagnosticFile = process.env.DSH_DESKTOP_DIAGNOSTIC_FILE
  if (diagnosticFile !== undefined) {
    await writeFile(diagnosticFile, `${error instanceof Error ? error.stack ?? message : message}\n`).catch(() => undefined)
  }
  reportFatal(error, 'main')
}).catch(async (error: unknown) => {
  console.error(error)
  shuttingDown = true
  await stopOperationReports()
  app.exit(1)
})
