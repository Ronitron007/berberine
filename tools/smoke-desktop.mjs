/**
 * Boot the unpackaged desktop app and check that the main renderer and host answer.
 * With DSH_SMOKE_PROBE=1, also check that the renderer shows the host process id.
 * With DSH_SMOKE_TRACE=1, also read /api/trace from the main window and check the trace test. The run sets
 * BERBERINE_DEBUG=1, because the trace window opens only in debug mode.
 * With DSH_SMOKE_HELLO=1, also check that the main window shows hello and that no welcome window opened.
 * With DSH_SMOKE_ROWS set to a folder, also compare the loaded rows with the row lists in that folder.
 * With DSH_SMOKE_ROWS_SAVE set to a path, also write the host row snapshot to that file.
 * With DSH_SMOKE_ROWS_SNAPSHOT set to a path, compare that host snapshot with rows.host.txt and do not start the app.
 * With DSH_SMOKE_INSTALL set to a local bundle path, also call pluginManager.installBundle over the host Loader.
 * With DSH_SMOKE_WIDGET set to a widget slug, the check finds the widget window at the widget origin of the slug,
 * dsh-app://w-<slug>.widget/widget/?slug=<slug> (agent_library.serving).
 * It finds the count in that page, posts add from the main window, and finds the new count in the page.
 * Then it writes a new program with ctx.widgets.setProgram over the host Loader and finds its text in the page.
 * Then it registers a second widget over the Loader, loads its page (with a bar chart of two bars), ends the
 * registration, and checks that the page shows the removed state and does not open its stream again.
 * With DSH_SMOKE_CREATE set to a widget source folder (src/index.ts), an MCP client does the token
 * handshake with the proof of mcp.json, installs the folder with widget_install, finds the window of
 * its slug, removes it with widget_remove, and finds the window closed (widget.creation).
 * When the folder has page/, the install answer must have the render check gate (page-render) with no skipped warning,
 * and the built page in the profile (agent_library.build_gate). With DSH_SMOKE_CREATE_CASES set to a JSON file of
 * render cases [{ dir, refuse?: <code>, nextStep?: <text>, warnings?: [<text>], shows?: <text> }], each case installs
 * first, in order: a case with `refuse` must fail in the gate page-render with a diagnostic that starts with that code,
 * and with `nextStep` in its next step. A case with `warnings` must install with each text in its warnings. A case
 * with `shows` must install, and its window must show the page with that text in its `[data-brne=note]` element
 * (agent_library.guide). The check then removes an installed case.
 * With DSH_SMOKE_LOG=1, the check makes the folder $DSH_HOME/berberine read-only and asks the MCP port for a token.
 * The answer must be 500, and the output of the app must have the ctx.logger line of @berberine/mcp (safe_host.log).
 * With DSH_SMOKE_UISDK=1, tools/ui-sdk-parts.mjs checks the Select of UI SDK in widget windows (ui_sdk.select): three
 * Selects in the shared shell, and a page from library_template with a Select through the page gates. The keys, the
 * clicks, the focus, the place of each list in the window, the host writes, and the errors of each page must pass.
 * The check saves results.json and the screenshots in $TMPDIR/berberine-ui-sdk-parts/.
 * With DSH_SMOKE_MAIN=1, the check reads the menu bar of Electron main (main_widget.menu_bar, main_widget.panel). The
 * Dock has no icon: lsappinfo lists Electron main as a UIElement app, and app.dock.isVisible() is false, at the start and
 * after the panel opened. The menu bar icon exists, and its menu has "Open berberine", "About berberine" and "Quit berberine". A
 * programmatic click on the icon opens the panel of 420 by 600 under the icon, on all Spaces, with focus, on the page
 * dsh-app://w-main.widget/widget/main.html?slug=main (main_widget.widget). In that page, the page checks of main.page
 * run: a row for sample, and no row for main. A row is the tile of a widget and its detail view (main.tiles). A pointer on the head of the row of sample reads the query widget before a
 * click opens the row (main_widget.refresh.prefetch), and the open row shows the state rev. A state write of sample over
 * the host Loader must change the rev in that open row: the stream of main carries each change of another widget
 * (main_widget.widgets), and the open row reads widget again. The row of sample shows its state viewer, Turn off, and
 * no Remove. Turn off and Turn on in the page change its status.
 * Hide in the row hides the window of sample, and the row shows Hidden. Show shows the window again (main_widget.window_state).
 * After each click of the layer switch of the row, the menu of the header shows the new check mark, and the mark of the
 * header follows. Close in the more menu of the header of sample hides the window, and the row
 * shows Hidden. Show in the row shows it again (window_manager.header).
 * The open row of sample shows the layer top, no lock, and the default position (window_manager.panel). The layer switch in
 * the row makes isAlwaysOnTop() and isVisibleOnAllWorkspaces() of the window false, with no move, and a second click
 * makes them true. The lock switch makes isMovable() false, then true. The header has no lock control: while the lock
 * switch is on, the header shows no pin mark, its menu has no Lock Position, and a drag on the header does not move the
 * window. After a drag on the header, the row
 * shows the position, and two clicks of the layer switch keep the window there and keep the position and its choice in
 * the record. Then Reset position moves the window to the default position: the Host frame and the query
 * widgets have no position. The check saves
 * $TMPDIR/berberine-wm-panel/row.png.
 * Then a second click closes the panel, another app comes in front (lsappinfo front), and the window of sample still
 * shows. The page of the hidden panel has document.visibilityState hidden. Ten state writes of sample, 300 ms apart,
 * give the page no query call (main_widget.refresh.open): a wrapper of fetch counts each call. "Open berberine" opens it,
 * and the open row of sample shows the rev of the last write, a new window that takes the focus closes it, and a
 * second launch of the dev app (its launcher HarnessDev) exits by itself and opens it. The check saves screenshots with
 * webContents.capturePage(): $TMPDIR/berberine-main-page/main-page.png, main-page-state.png with the state of sample
 * open, and $TMPDIR/berberine-app-menu-bar/panel.png.
 * With the page open, 100 writes of sample in a row take at most 3 times the time with no page of main (the panel shows
 * about:blank for that baseline), a burst of 100 parallel writes gives no failure, and the page refreshes at most once
 * for each 250 ms of writes (fanout_query_blocks_writes). A switch to Settings and back keeps the row of sample open.
 * Then the page loads again with a wrapper of EventSource: the check cuts the stream of main, writes sample while it is
 * down, and opens it again. The open row must show the new rev from the `data` frame after the `hello` of main.
 * Then the Settings tab (main_widget.settings) shows the MCP modes with interact always on, the note of the approved
 * agents, the port and the path of mcp.json with copy buttons, and the launch-at-login switch off and disabled with its
 * note. A set of the login item through main refuses with dev-run, Electron main calls no setLoginItemSettings, and
 * macOS has no login item for the dev app. The switch of create turns create off: widget_install gives mode-off, and
 * settings.json has "create": false. On again, the install works. The check saves
 * $TMPDIR/berberine-main-settings/settings.png. Another live process holds the lock of the kit when the app starts.
 * While the kit start waits for it, the section "Widget kit" (kit.pane.view) shows the status starting, and its controls
 * are off. Then the holder ends, and the page must show ready within 5 s after the start ends, with 10 core rows and a
 * lock mark on each. An add of date-fns@^4 through the page shows the change, then the row of date-fns. While an add
 * runs, the controls are off, also the Remove button of date-fns. Remove takes the row of date-fns away. These changes
 * run pnpm online. The check saves settings-kit.png in the same folder.
 * Before the second launch, the hidden panel shows the Settings tab, and the second launch must open it on the Widgets
 * tab.
 * The Settings tab has the sections in the order of main_widget.settings, with the kit and the agents under a closed
 * Advanced. Then checkMainTiles checks the tiles of the Widgets tab (unit main.tiles): the grid at 1, 5, and 8 widgets,
 * the eye and the switch of a tile, the eye of a tile that is off, Show all and Hide all, the detail of sample, and a
 * failed card whose Reload reinstalls the widget. The check saves grid-1.png, grid-5.png, grid-8.png, detail.png, and
 * failed.png in $TMPDIR/berberine-main-tiles/. At the end, Quit in the tab bar must end the app through before-quit,
 * unless a later check of the run needs the app (main_widget.panel).
 * During these page checks the panel does not hide on a loss of focus, so another app on the Mac can not close it.
 * With DSH_SMOKE_CONNECT=1, the run checks the Connect tab of main (connect.wizard). The app starts with a temporary HOME
 * that holds .cursor/ and an empty Applications/Cursor.app, and with stub claude and codex CLIs first on its PATH. The
 * stub claude sleeps 10 s. The run has no marker file $DSH_HOME/berberine/connect-seen, so the panel must open by
 * itself on the Connect tab, and Electron main must then write the marker (connect.wizard.first_start). Each other run
 * writes the marker before the app starts, so its panel stays closed. The Cursor row shows Not connected. Connect
 * writes the entry to ~/.cursor/mcp.json, and the row shows Waiting for the first call. The check runs the fixed path
 * with --app cursor and sends tools/list, and the row shows Connected. Disconnect removes the entry, and the row shows
 * Not connected. A second round in the same host run must show Waiting for the first call again after Connect, before
 * the next tools/list (stale_request_shows_connected). Then Connect on the Claude Code row starts a change of the stub: while it runs, the button is off, and
 * the query widgets of main answers in at most 2 s. The check saves $TMPDIR/berberine-connect-tab/connect.png.
 * With DSH_SMOKE_OLD_PROFILE=1, the run starts with the desktop profile of the web template before main.runtime, which
 * has no @berberine/widget-main. The boot must add it in its template place and log the change. Run it with
 * DSH_SMOKE_MAIN=1, so the panel must also show the main widget.
 * With DSH_SMOKE_KEYS=1, the check tests the global keys of the widget windows (window_manager.shortcuts): the default keys,
 * Minimise all and Bring all to front through the function of each key, and the section Shortcuts of the Settings tab.
 * It starts a second app (tools/fixtures/shortcut-holder.mjs) that holds a key and is the front app. checkKeys tells each step.
 * With DSH_SMOKE_WINDOWS=1, the check finds one window at dsh-app://w-sample.widget/widget/?slug=sample, and no
 * floating window for main. The action hide of main hides the window of sample (main_widget.window_state). The check
 * kills the host, and after the hello of the new host the window is still hidden. Turn off and Turn on give sample a
 * new window, and it stays hidden. The action show shows it again.
 * It turns the sample row off through the host plugin manager and finds that window closed.
 * With DSH_SMOKE_WM=1, the check reads the header of the window of sample (window_manager.bar, window_manager.header,
 * window_manager.move). The window has a header view over its top 28 points and a page view under it, each in its own
 * renderer, and does not resize. The window is 28 points higher than the size in the record, and the page starts 28
 * points below the top of the window. The hover hook of the check replaces the mouse reader of the bars in Electron
 * main. At rest, the header shows the title Sample and no control, and the all-desktops mark of the layer top. With the
 * hook point in the window, the window button and the more button show too. Each control and each mark has its
 * tooltip. A click of the more button opens the menu under the header, at the right edge: the view grows down, the full
 * width of the window. The menu has Show on All Desktops, Reset Position, Minimise, and Close, and no Lock Position.
 * The hook point outside the window closes the menu. A right click on the header opens the same menu. The check saves
 * rest.png, hover.png, and menu.png of the window in $TMPDIR/berberine-wm-header/: the page with the header view over
 * it. Escape, a press in the clear part of the grown view, and a press on the page each close the menu and change no window data.
 * After window_set of an agent changes the layer and the lock, the open menu shows the new check mark, the all-desktops
 * mark follows, and the header shows no pin mark while the window is locked. At a page of 80 by 80 and of 200 by 120,
 * the more button opens a native menu with the same items, and each item works through its click function (a script
 * can not drive the mouse in a native menu). The check
 * saves small-80.png. A double click of the window button hides the window, the record has shown false, and the window
 * never becomes a chip. A single click makes the chip after the click wait of 300 ms, and the record has minimised
 * true. A double click on the drag area of the header makes the chip. Clicks in the header view (mouse events of
 * webContents.sendInputEvent) work the more button and the items: Show on All Desktops makes isAlwaysOnTop() and
 * isVisibleOnAllWorkspaces() false, then true again, and it does not move the window, also with the lock on. Each item
 * closes the menu. The header has no lock control: while the lock of the panel (the action setLock of main) is on, the
 * header shows no pin mark and the menu no Lock Position. A click on the all-desktops mark makes isAlwaysOnTop() and
 * isVisibleOnAllWorkspaces() false, and hides the mark. The Host gets each choice: the next frame has it (wm.store). A
 * drag on the header (mouse down and up in the header view, with the hook point moved between them) moves the window by
 * the move of the hook point, and the Host stores the position. With the lock of the panel on, the same drag does not
 * move it. A drag
 * to the top edge of the display stores the position that getPosition() gives, not the asked point. After a reset of the
 * position through the route, a press and a release on the header with no move store no position. With the mark of a
 * `will-move` set, a move of the window is stored once: a later window.moveTo of the page stores nothing. A
 * window.moveTo of the page 50 ms after a drag step, inside the settle time of the move, stores nothing. A move after a
 * change of the displays (the check of Electron main that the screen events call) stores nothing. A position and the
 * layer normal from the header, and the lock of the route, stay through Turn off and Turn on: the new window of sample has them. The check
 * kills the host and clicks Show on All Desktops in the gap: the choice waits in Electron main, reaches the next host,
 * and the hello of that host does not undo it. Close in the menu hides the window: the window is not visible, and the
 * record of the host has shown false. After Turn off and Turn on, the new window stays hidden. The action show of main
 * shows it again.
 * Minimise in the menu makes the window of sample a chip (window_manager.pill): the window hides, the record of the host
 * has minimised true, and a chip window shows at the place of the window, in its own renderer, with the title Sample
 * and the count of sample (its window.chip). The check saves chip.png in $TMPDIR/berberine-wm-chip/. A script in the
 * page of sample finds no chip element. A state write of sample changes the chip text. A drag on the chip (a press and
 * a release in the chip, with the hook point moved between them) moves the chip and not the window. A click on the
 * chip (a press and a release with no move) closes the chip and shows the window at its last size and place, and the
 * record has minimised false. After Minimise, Turn off, and Turn on, the new window of sample is still a chip. A
 * script in the page of sample finds no header element and no window button, and its call of
 * /api/widget-windows/sample gets 404.
 * Then widget_screenshot of sample over MCP (window_manager.tools) must give an MCP image of type image/png, of the size
 * of the page in device pixels, with pixels of more than one color. The page is the window less the header. Its text
 * item must give the size of the PNG. With the controls of the header shown, the image must be the same as with them
 * hidden. Under a window that covers it, the window of sample must give the same image.
 * After the Hide of main, the tool must give window-hidden with its next step, and main must give unknown-widget.
 * After an add of sample, the next image must differ from the image before it. A second widget from the template must
 * give its own image, not the image of sample.
 * A window of 2400 by 1500 points must give an image with a longest side of 1600 pixels, and its text item must give
 * the size of the page in scaledFrom.
 * With the renderer of the page of sample ended, the tool must give window-loading with a next step to call again, and
 * after a reload of the page it must give an image again.
 * With DSH_SMOKE_HOST_RESTART=1, the check kills the host once. The sample widget page must be live again
 * (count readable, an add shows, its stream did not close), and the main window must load again for the new host.
 * Then it kills the host again and quits the app while the restart waits; the app must exit with no kill.
 * With DSH_SMOKE_HOST_RESTART=give-up, the check installs a widget bundle that is not built in, then kills the host 4 times.
 * The second restart must be in safe mode: sample stays live, the installed widget is off with reason safe-mode,
 * and a plugin-manager enable does not turn it on. Then it installs a bundle with the package name of the sample;
 * after the third restart (safe mode), that bundle's widget must be off with reason safe-mode.
 * The fourth crash must open the fatal dialog, with no restart.
 * With DSH_SMOKE_HOST_RESTART=boot, the check kills the host as soon as it is first ready, while the main window boots.
 * The host must restart, and the main window must show the probe pid of the new host.
 * Each run sets BERBERINE_LOGS_DIR, so the crash reports of the app stay in the temp folder of the run.
 * With DSH_SMOKE_HOST_RESTART=blame, the check installs the fixture berberine/widgets/fixtures/blame-timer, whose
 * timer throws 1 s after it loads. The host must restart, the blame-timer window must show failed with the reason,
 * and the sample page must stay live, with no safe mode and no second crash. Then the check changes a file of the
 * installed fixture and kills the host: blame-timer must come back (`widget.isolation_blame`).
 * With DSH_SMOKE_HOST_RESTART=mcp-port, the check uses the MCP port of Electron main (`safe_host.port`). mcp.json has mode 0600. It names
 * the port of Electron main (BERBERINE_MCP_PORT when it is not 0) and the pid of Electron main, not the host. A bridge
 * (the handshake of berberine/mcp/README.md, which reads mcp.json again at each handshake) lists the tools through
 * Electron main. A request with Origin, with Sec-Fetch-Site, or with a Host that is not loopback gets 403 from Electron
 * main, and a request straight to the host port gets 403 from the host. Then the check kills the host. In the gap, each
 * request gets 503 with Retry-After: 1 from Electron main, then 200. A 502 may come only for a request that started
 * before Electron main saw the host exit: its connect reached the dying host, so it may have run. After the restart, mcp.json has the same port and
 * pid and a new nonce, and the bridge reconnects with a new handshake.
 * With DSH_SMOKE_HOST_RESTART=watchdog, the check installs the fixtures berberine/widgets/fixtures/watchdog-host and
 * watchdog-widget. A 150 MB JSON.parse in host code must not end the host. Then the watchdog widget loops in an
 * action: the host must die within 2.5 s and come back, the watchdog window must show failed with the reason, and the
 * sample page must stay live, with no safe mode and no second crash (`widget.isolation_watchdog`).
 * With DSH_SMOKE_CANVAS=1, the run starts with the npm registry blocked and the modes create and library off. The app
 * must install the canvas by itself at its first start (canvas.ship): its window must show, the profile must have its
 * built page, the seed record must name it, and widget_install of an agent must give mode-off. Then the modes go on, and
 * the check installs the seed folder berberine/mcp/widget/seed/canvas over MCP (canvas.board).
 * The render check must pass, and the window of canvas must show. With the window hidden by the Hide of main, six
 * agent calls must each answer in at most 500 ms, and get must hold their records. After the Show, the board must hold
 * the same shapes in at most 2 s, with no input. A drag by input events must come back through get, and widget_changes
 * must name the page only for that edit. An image dropped on the board must show with no policy error, and the board
 * must have no watermark. At the end, the Remove of main removes the canvas, and after a kill of the host the new host
 * must not install it again. Each other run sets BERBERINE_SEED=off, so the app installs no seed widget.
 * The trace test also needs the start-up steps of Electron main and a message for each client row.
 * Then it reads the rows of the trace window page dsh-app://app/trace.
 * Uses only Node built-in modules. Prints one result line.
 */

import { spawn, execFile } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { appendFileSync, chmodSync, cpSync, existsSync, openSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { crc32, deflateSync } from 'node:zlib'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { linuxGroupWatcherSource, linuxListenPorts } from './smoke-desktop-linux.mjs'
import { pinnedExpression, pinnedFunction } from './in-host.mjs'
import { capturePageRetry } from './smoke-capture.mjs'
import { checkUiSdkParts } from './ui-sdk-parts.mjs'

const root = join(import.meta.dirname, '..')
const timeoutMs = positiveInteger(process.env.DSH_SMOKE_TIMEOUT_MS, 240_000)
/** The error line of `issueToken` in berberine/mcp/src/index.ts, as the console exporter prints it. Same pattern as tools/host-log.mjs. */
const TOKEN_LOG_LINE = /\[E\] .*mcp: the token file \S+mcp-tokens\.json was not written; no token was issued/u
const groupWatcherSource = `
import ctypes, ctypes.util, os, select, sys, traceback
libc = ctypes.CDLL(ctypes.util.find_library("c"))
PROC_PIDT_SHORTBSDINFO = 13
class ShortInfo(ctypes.Structure):
    _fields_ = [
        ("pbsi_pid", ctypes.c_uint32), ("pbsi_ppid", ctypes.c_uint32), ("pbsi_pgid", ctypes.c_uint32),
        ("pbsi_status", ctypes.c_uint32), ("pbsi_comm", ctypes.c_char * 16), ("pbsi_flags", ctypes.c_uint32),
        ("pbsi_uid", ctypes.c_uint32), ("pbsi_gid", ctypes.c_uint32), ("pbsi_ruid", ctypes.c_uint32),
        ("pbsi_rgid", ctypes.c_uint32), ("pbsi_svuid", ctypes.c_uint32), ("pbsi_svgid", ctypes.c_uint32),
        ("pbsi_rfu", ctypes.c_uint32),
    ]
def child_pids(ppid):
    fn = libc.proc_listchildpids
    fn.argtypes = [ctypes.c_int, ctypes.c_void_p, ctypes.c_int]
    fn.restype = ctypes.c_int
    buf = (ctypes.c_int * 512)()
    n = fn(int(ppid), ctypes.byref(buf), ctypes.sizeof(buf))
    if n < 0:
        return []
    return [int(buf[i]) for i in range(min(n, 512))]
def pgid_of(pid):
    fn = libc.proc_pidinfo
    fn.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_uint64, ctypes.c_void_p, ctypes.c_int]
    fn.restype = ctypes.c_int
    info = ShortInfo()
    size = fn(int(pid), PROC_PIDT_SHORTBSDINFO, 0, ctypes.byref(info), ctypes.sizeof(info))
    if size <= 0 or int(info.pbsi_pid) != int(pid):
        return 0
    return int(info.pbsi_pgid)
NOTE = select.KQ_NOTE_FORK | select.KQ_NOTE_EXEC | select.KQ_NOTE_EXIT
def attach(kq, pid):
    event = select.kevent(int(pid), filter=select.KQ_FILTER_PROC, flags=select.KQ_EV_ADD | select.KQ_EV_ENABLE | select.KQ_EV_CLEAR, fflags=NOTE)
    kq.control([event], 0)
def main():
    out = sys.argv[1]
    self_group = os.getpgrp()
    print("ready", flush=True)
    root_pid = int(sys.stdin.readline())
    kq = select.kqueue()
    watched = set()
    seen_groups = set()
    def emit(pgid):
        if pgid <= 0 or pgid == self_group or pgid in seen_groups:
            return
        seen_groups.add(pgid)
        with open(out, "a") as handle:
            handle.write(str(pgid) + "\\n")
            handle.flush()
    def watch(pid):
        pgid = pgid_of(pid)
        if pgid:
            emit(pgid)
        if pid in watched:
            return
        try:
            attach(kq, pid)
        except OSError:
            return
        watched.add(pid)
    def walk(pid, seen):
        if pid in seen:
            return
        seen.add(pid)
        watch(pid)
        for child in child_pids(pid):
            walk(child, seen)
    walk(root_pid, set())
    while True:
        events = kq.control(None, 64, 0.05)
        for event in events:
            pgid = pgid_of(event.ident)
            if pgid:
                emit(pgid)
            if event.fflags & select.KQ_NOTE_FORK:
                for child in child_pids(event.ident):
                    walk(child, set())
        walk(root_pid, set())
try:
    main()
except Exception:
    traceback.print_exc()
`

if ((process.env.DSH_SMOKE_ROWS_SNAPSHOT ?? '') !== '') {
  let reason
  try {
    reason = compareHostSnapshot(process.env.DSH_SMOKE_ROWS_SNAPSHOT, process.env.DSH_SMOKE_ROWS ?? '')
  } catch (error) {
    reason = error instanceof Error ? error.message : 'snapshot failed'
  }
  const line = reason === undefined ? 'smoke-desktop: pass' : `smoke-desktop: fail: ${reason}`
  console.log(line)
  process.exit(reason === undefined ? 0 : 1)
}

const temp = await mkdtemp(join(tmpdir(), 'berberine-smoke-desktop-'))
const home = join(temp, 'home')
const userData = join(temp, 'user-data')
const logPath = join(temp, 'desktop.log')
const appLogs = join(temp, 'app-logs')
/** The slug and the Loader module name of the safe mode test widget (berberine/widgets/fixtures/safe-mode-widget). */
const TEST_WIDGET = 'safe-mode-test'
const TEST_WIDGET_MODULE = 'berberine-widget-safe-mode-test'
/** The slug of the widget of berberine/widgets/fixtures/built-in-name-widget, a bundle named @berberine/widget-sample. */
const NAME_WIDGET = 'built-in-name-test'
/** The panel URL of the main widget (main_widget.widget): the second shell entry on the widget origin of main. */
const MAIN_PAGE_URL = 'dsh-app://w-main.widget/widget/main.html?slug=main'
/** The folder of the screenshots of DSH_SMOKE_MAIN. */
const MAIN_SHOTS = join(tmpdir(), 'berberine-main-page')
/** The folder of the screenshot of the open panel of DSH_SMOKE_MAIN (main_widget.panel). */
const PANEL_SHOTS = join(tmpdir(), 'berberine-app-menu-bar')
/** The folder of the screenshot of the Settings tab of DSH_SMOKE_MAIN (main_widget.settings). */
const SETTINGS_SHOTS = join(tmpdir(), 'berberine-main-settings')
/** The folder of the screenshots of the tiles of DSH_SMOKE_MAIN (main_widget.widgets, unit main.tiles). */
const TILES_SHOTS = join(tmpdir(), 'berberine-main-tiles')
/** The index of the Settings tab in the tab bar of main: Widgets, Connect, Settings (main_widget.widget). */
const SETTINGS_TAB = 2
/** The folder of the screenshot of the window controls in the row of sample of DSH_SMOKE_MAIN (window_manager.panel). */
const WM_PANEL_SHOTS = join(tmpdir(), 'berberine-wm-panel')
/**
 * The folder of the screenshots of the window of sample of DSH_SMOKE_WM, at rest, on hover, with the menu, and at a page
 * of 80 by 80 (window_manager.header).
 */
const WM_HEADER_SHOTS = join(tmpdir(), 'berberine-wm-header')
/** The height of the header of a widget window, over its page (window_manager.header, berberine-window-bar.ts). */
const WM_HEADER_HEIGHT = 28
/** The folder of the screenshot of the chip of sample of DSH_SMOKE_WM (window_manager.pill). */
const WM_CHIP_SHOTS = join(tmpdir(), 'berberine-wm-chip')
/** The folder of the screenshot of the Connect tab of DSH_SMOKE_CONNECT (connect.wizard). */
const CONNECT_SHOTS = join(tmpdir(), 'berberine-connect-tab')
/** The marker of the first start (connect.wizard.first_start). */
const connectSeen = join(home, 'berberine', 'connect-seen')
/** The HOME of the app in DSH_SMOKE_CONNECT, the folder of its stub CLIs, and the record of their arguments. */
const connectHome = join(temp, 'os-home')
const connectBin = join(temp, 'connect-bin')
const connectCliLog = join(temp, 'connect-cli.log')
await mkdir(home)
await mkdir(userData)
openSync(logPath, 'a')
/** The web template before main.runtime: a desktop profile of that time has no @berberine/widget-main. */
const OLD_PROFILE_BUNDLES = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@berberine/probe', '@berberine/trace', '@berberine/widgets', '@berberine/widget-sample', '@berberine/mcp', '@berberine/trim']
/** The web template of today, in its order (packages/util/official-bundles/src/bundles.ts). */
const PROFILE_BUNDLES = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@berberine/probe', '@berberine/trace', '@berberine/widgets', '@berberine/widget-sample', '@berberine/widget-main', '@berberine/kit', '@berberine/mcp', '@berberine/trim']
const desktopProfile = join(home, 'profiles', 'desktop')
if (process.env.DSH_SMOKE_OLD_PROFILE === '1') {
  // The manifest that createPluginProfile wrote for a profile made before main.runtime.
  await mkdir(desktopProfile, { recursive: true })
  writeFileSync(join(desktopProfile, 'package.json'), `${JSON.stringify({ name: 'dsh-profile-desktop', private: true, dependencies: {}, dsh: { profile: { bundles: OLD_PROFILE_BUNDLES } } }, undefined, 2)}\n`)
}

/**
 * kit.pane.actions: with DSH_SMOKE_MAIN=1, another live process holds the lock of the kit when the app starts. The kit
 * start of the host waits for it, so the panel page opens while the kit status is starting. checkMainKit ends the
 * holder, and the page must then read the end of the start by itself.
 */
if (process.env.DSH_SMOKE_CANVAS === '1') {
  // canvas.ship: the seed install runs while the modes create and library are off, because the app does it, not an agent.
  await mkdir(join(home, 'berberine'), { recursive: true })
  writeFileSync(join(home, 'berberine', 'settings.json'), `${JSON.stringify({ modes: { create: false, library: false } })}\n`)
}
if (process.env.DSH_SMOKE_CONNECT === '1') {
  await mkdir(join(connectHome, '.cursor'), { recursive: true })
  await mkdir(join(connectHome, 'Applications', 'Cursor.app'), { recursive: true })
  // With no startup file in HOME, an interactive zsh runs zsh-newuser-install in the login-shell read of Electron main.
  writeFileSync(join(connectHome, '.zshrc'), '')
  await mkdir(connectBin)
  writeFileSync(join(connectBin, 'claude'), `#!/bin/sh\nprintf 'claude %s\\n' "$*" >> ${JSON.stringify(connectCliLog)}\nsleep 10\n`, { mode: 0o755 })
  writeFileSync(join(connectBin, 'codex'), `#!/bin/sh\nprintf 'codex %s\\n' "$*" >> ${JSON.stringify(connectCliLog)}\n`, { mode: 0o755 })
} else {
  await mkdir(join(home, 'berberine'), { recursive: true })
  writeFileSync(connectSeen, '')
}

let kitLockHolder
if (process.env.DSH_SMOKE_MAIN === '1') {
  const kitDir = join(home, 'berberine', 'kit')
  await mkdir(kitDir, { recursive: true })
  kitLockHolder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 900_000)'], { stdio: 'ignore' })
  writeFileSync(join(kitDir, 'current.lock'), `${String(kitLockHolder.pid)}\n`)
}

const mainInspectPort = await freePort()
const rendererPort = await freePort()
const hostInspectPort = await freePort()

function note(line) {
  appendFileSync(logPath, `${line}\n`)
}

function positiveInteger(value, fallback) {
  if (value === undefined || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 1) return fallback
  return parsed
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => { resolve(port) })
    })
  })
}

const commandPath = ['/usr/sbin', '/usr/bin', process.env.PATH ?? ''].filter((entry) => entry !== '').join(':')

function capture(command, args) {
  return new Promise((resolve) => {
    execFile(command, args, { encoding: 'utf8', env: { ...process.env, PATH: commandPath } }, (error, stdout, stderr) => {
      const status = error === null ? 0 : (typeof error.code === 'number' ? error.code : 1)
      resolve({ status, stdout: stdout ?? '', stderr: stderr ?? '' })
    })
  })
}

function lines(text) {
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '')
}

async function descendantPids(rootPid) {
  const seen = new Set([String(rootPid)])
  let frontier = [String(rootPid)]
  while (frontier.length > 0) {
    const next = []
    for (const pid of frontier) {
      const result = await capture('pgrep', ['-P', pid])
      if (result.status !== 0) continue
      for (const child of lines(result.stdout)) {
        if (seen.has(child)) continue
        seen.add(child)
        next.push(child)
      }
    }
    frontier = next
  }
  return [...seen]
}

function addGroup(pgid) {
  if (pgid === '' || pgid === '0' || pgid === selfGroup) return
  knownGroups.add(pgid)
}

function readWatchedGroups() {
  let text = ''
  try { text = readFileSync(groupFile, 'utf8') } catch { return }
  for (const line of lines(text)) addGroup(line)
}

async function rememberGroups() {
  readWatchedGroups()
  const pids = await descendantPids(groupId)
  for (const pid of pids) {
    const result = await capture('ps', ['-o', 'pgid=', '-p', pid])
    addGroup(result.stdout.trim())
  }
}

async function groupPids() {
  await rememberGroups()
  const pids = new Set()
  for (const id of knownGroups) {
    const result = await capture('pgrep', ['-g', id])
    if (result.status !== 0) continue
    for (const pid of lines(result.stdout)) pids.add(pid)
  }
  return [...pids]
}

async function commandOf(pid) {
  const result = await capture('ps', ['-o', 'command=', '-p', pid])
  if (result.status !== 0) return ''
  return result.stdout.trim()
}

function listenPorts(lsofOutput) {
  const ports = new Set()
  for (const match of lsofOutput.matchAll(/:(\d+)\s+\(LISTEN\)/g)) {
    ports.add(Number(match[1]))
  }
  return [...ports]
}

function signalGroups(signal) {
  for (const id of knownGroups) {
    try { process.kill(-Number(id), signal) } catch { /* already gone */ }
  }
}

async function stopGroup(hostPid) {
  await rememberGroups()
  note(`groups=${[...knownGroups].join(',')}`)
  signalGroups('SIGTERM')
  const deadline = Date.now() + 20_000
  let remaining = await groupPids()
  while (remaining.length > 0 && Date.now() < deadline) {
    await delay(200)
    remaining = await groupPids()
  }
  if (remaining.length > 0) {
    signalGroups('SIGKILL')
    for (const pid of remaining) {
      try { process.kill(Number(pid), 'SIGKILL') } catch { /* already gone */ }
    }
    await delay(500)
  }
  if (hostPid !== undefined) {
    const stillHost = await commandOf(hostPid)
    if (stillHost !== '') {
      try { process.kill(Number(hostPid), 'SIGKILL') } catch { /* already gone */ }
      await delay(300)
    }
  }
  const leftover = await groupPids()
  const hostGone = hostPid === undefined || (await commandOf(hostPid)) === ''
  return { leftover, hostGone }
}

function finish(ok, reason) {
  if (groupWatcher !== undefined && groupWatcher.exitCode === null) {
    try { groupWatcher.kill('SIGKILL') } catch { /* already gone */ }
  }
  if (kitLockHolder !== undefined && kitLockHolder.exitCode === null) kitLockHolder.kill('SIGKILL')
  const line = ok ? 'smoke-desktop: pass' : `smoke-desktop: fail: ${reason}`
  console.log(line)
  process.exit(ok ? 0 : 1)
}

function pythonBin() {
  const candidates = ['/opt/homebrew/bin/python3', '/usr/local/bin/python3', '/usr/bin/python3']
  return candidates.find((path) => existsSync(path))
}

function startGroupWatcher(file) {
  const python = pythonBin()
  if (python === undefined) return Promise.reject(new Error('python3 unavailable'))
  // berberine-trim: linux-x64 development target; old line:
  // const watcher = spawn(python, ['-c', groupWatcherSource, file], {
  const watcher = spawn(python, ['-c', process.platform === 'linux' ? linuxGroupWatcherSource : groupWatcherSource, file], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, PATH: commandPath },
  })
  watcher.stderr.on('data', (chunk) => { note(`group-watcher: ${chunk.toString().trim()}`) })
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { watcher.kill('SIGKILL') } catch { /* already gone */ }
      reject(new Error('group watcher did not start'))
    }, 5000)
    let buffer = ''
    let settled = false
    watcher.stdout.on('data', (chunk) => {
      buffer += chunk.toString()
      if (settled || !buffer.includes('ready')) return
      settled = true
      clearTimeout(timer)
      resolve(watcher)
    })
    watcher.once('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    })
    watcher.once('exit', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new Error(`group watcher exited ${String(code)}`))
    })
  })
}

const selfGroup = (await capture('ps', ['-o', 'pgid=', '-p', String(process.pid)])).stdout.trim()
const groupFile = join(temp, 'process-groups')
let groupWatcher
try {
  groupWatcher = await startGroupWatcher(groupFile)
} catch (error) {
  note(`group-watcher: ${error instanceof Error ? error.message : 'failed'}`)
  finish(false, 'group watcher did not start')
}
if (groupWatcher === undefined) finish(false, 'group watcher did not start')

const logFd = openSync(logPath, 'a')
/** The environment of the app, also of the second launch of DSH_SMOKE_MAIN. */
const appEnv = {
  ...process.env,
  COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
  BERBERINE_HOME: home, DSH_HOME: home,
  DSH_DESKTOP_USER_DATA_DIR: userData,
  DSH_DESKTOP_MAIN_INSPECT_PORT: String(mainInspectPort),
  DSH_DESKTOP_RENDERER_DEBUG_PORT: String(rendererPort),
  DSH_DESKTOP_HOST_INSPECT_PORT: String(hostInspectPort),
  DSH_DESKTOP_OPEN_DEVTOOLS: '0',
  // The fixed MCP port of a live app must not collide with the smoke run: let the OS pick one.
  BERBERINE_MCP_PORT: process.env.BERBERINE_MCP_PORT ?? '0',
  // Crash reports and crash dumps of the app go into the temp folder, not ~/Library/Logs.
  BERBERINE_LOGS_DIR: appLogs,
  // The trace window opens only in debug mode, and the trace test reads its page. Other runs never get it.
  BERBERINE_DEBUG: process.env.DSH_SMOKE_TRACE === '1' ? '1' : '0',
  // canvas.ship: the app installs its seed widgets at a start. Only the canvas run wants them, so each other run keeps
  // its widget list. The canvas run also blocks the npm registry: the seed install must need no network.
  BERBERINE_SEED: process.env.DSH_SMOKE_CANVAS === '1' ? 'on' : 'off',
  ...(process.env.DSH_SMOKE_CANVAS === '1' ? { npm_config_registry: 'http://127.0.0.1:9/' } : {}),
  ...(process.env.DSH_SMOKE_CONNECT === '1' ? {
    HOME: connectHome,
    // corepack keeps pnpm under the home folder: the run keeps the cache of this Mac, so it downloads nothing.
    COREPACK_HOME: process.env.COREPACK_HOME ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'node', 'corepack'),
    PATH: `${connectBin}:${process.env.PATH ?? ''}`,
  } : {}),
}
if (process.env.DSH_SMOKE_CONNECT === '1') {
  // The writers read these folders in place of the HOME of the run.
  delete appEnv.CLAUDE_CONFIG_DIR
  delete appEnv.CODEX_HOME
}
const child = spawn('corepack', ['pnpm', 'run', 'start:desktop'], {
  cwd: root,
  detached: true,
  stdio: ['ignore', logFd, logFd],
  env: appEnv,
})

const groupId = child.pid
if (groupId === undefined) finish(false, 'desktop process did not start')
const knownGroups = new Set()
addGroup(String(groupId))
if (groupWatcher !== undefined) groupWatcher.stdin.write(`${String(groupId)}\n`)
child.once('error', (error) => { note(`spawn error=${error.message}`) })
note(`group=${String(groupId)} renderer=${String(rendererPort)} hostInspect=${String(hostInspectPort)} mainInspect=${String(mainInspectPort)}`)
child.unref()
/**
 * smoke_main_needs_focus: in DSH_SMOKE_CONNECT, the first start opens the panel before the host is ready, and another
 * app on this shared Mac can take the focus in that time. The run holds the panel open from its start, and gives the
 * option of the app, so checkConnect can set it back.
 */
const connectHold = process.env.DSH_SMOKE_CONNECT === '1' ? holdPanelOpen(Date.now() + timeoutMs) : undefined
connectHold?.catch(() => undefined)

let hostPid
/** The port of the host web server, as waitForHost found it. */
let hostHttpPort
let failed
try {
  const deadline = Date.now() + timeoutMs
  if (process.env.DSH_SMOKE_HOST_RESTART === 'boot') {
    failed = await checkHostBootKill(deadline)
  } else {
    const page = await waitForRenderer(deadline)
    if (page === undefined) {
      failed = 'renderer timeout'
    } else {
      const ready = await waitUntilComplete(page, deadline)
      if (!ready) {
        failed = 'renderer readyState was not complete'
      } else {
        const host = await waitForHost(deadline)
        if (!host) failed = 'host timeout'
        if (failed === undefined && process.env.DSH_SMOKE_OLD_PROFILE === '1') failed = checkOldProfile()
        if (failed === undefined && process.env.DSH_SMOKE_PROBE === '1') failed = await checkProbe(page, deadline)
        if (failed === undefined && process.env.DSH_SMOKE_TRACE === '1') failed = await checkTrace(page, deadline)
        if (failed === undefined && process.env.DSH_SMOKE_HELLO === '1') failed = await checkHello(page, deadline)
        if (failed === undefined && (process.env.DSH_SMOKE_ROWS ?? '') !== '') failed = await checkRows(page, deadline)
        if (failed === undefined && (process.env.DSH_SMOKE_INSTALL ?? '') !== '') failed = await checkInstall(deadline)
        if (failed === undefined && (process.env.DSH_SMOKE_WIDGET ?? '') !== '') failed = await checkWidget(page, deadline)
        if (failed === undefined && process.env.DSH_SMOKE_WM === '1') failed = await checkWm(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_KEYS === '1') failed = await checkKeys(deadline)
        // Before the windows check: that check ends with the sample row off, and this one needs the sample window.
        if (failed === undefined && process.env.DSH_SMOKE_MAIN === '1') failed = await checkMain(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_CONNECT === '1') failed = await checkConnect(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_WINDOWS === '1') failed = await checkWindows(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_HOST_RESTART === '1') failed = await checkHostRestart(page, deadline)
        if (failed === undefined && process.env.DSH_SMOKE_HOST_RESTART === 'give-up') failed = await checkHostGiveUp(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_HOST_RESTART === 'blame') failed = await checkHostBlame(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_HOST_RESTART === 'watchdog') failed = await checkHostWatchdog(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_HOST_RESTART === 'mcp-port') failed = await checkMcpPortOwner(deadline)
        if (failed === undefined && (process.env.DSH_SMOKE_CREATE ?? '') !== '') failed = await checkCreate(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_CANVAS === '1') failed = await checkCanvas(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_LOG === '1') failed = await checkLog(deadline)
        if (failed === undefined && process.env.DSH_SMOKE_UISDK === '1') failed = await checkUiSdkParts({ deadline, mcpClient, widgetUrl, rendererPort, cdpSession, note })
      }
    }
  }
} catch (error) {
  failed = error instanceof Error ? error.message : 'smoke check failed'
}

const stopped = await stopGroup(hostPid)
if (stopped.leftover.length > 0 || !stopped.hostGone) {
  finish(false, `processes still alive: ${stopped.leftover.join(',') || hostPid}`)
}
finish(failed === undefined, failed ?? 'unknown')

async function waitForRenderer(deadline) {
  while (Date.now() < deadline) {
    await rememberGroups()
    try {
      const response = await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })
      if (response.ok) {
        const targets = await response.json()
        if (Array.isArray(targets)) {
          const pages = targets.filter((target) => target?.type === 'page' && typeof target.url === 'string')
          note(`pages=${pages.map((target) => target.url).join(' | ')}`)
          const match = pages.find((target) => target.url === 'dsh-app://app/')
          if (match !== undefined && typeof match.webSocketDebuggerUrl === 'string') return match
        }
      }
    } catch {
      /* renderer debugger is not up yet */
    }
    await delay(250)
  }
  return undefined
}

async function waitUntilComplete(page, deadline) {
  while (Date.now() < deadline) {
    await rememberGroups()
    try {
      const value = await evaluate(page.webSocketDebuggerUrl, 'document.readyState', deadline)
      note(`connected=${page.url} readyState=${String(value)}`)
      if (value === 'complete') {
        try {
          const visibility = await evaluate(page.webSocketDebuggerUrl, 'document.visibilityState', deadline)
          note(`visibilityState=${String(visibility)}`)
        } catch (error) {
          note(`visibility error=${error instanceof Error ? error.message : 'unknown'}`)
        }
        return true
      }
    } catch (error) {
      note(`evaluate error=${error instanceof Error ? error.message : 'unknown'}`)
    }
    await delay(250)
  }
  return false
}

function evaluate(url, expression, deadline, awaitPromise = false) {
  const remaining = Math.max(1, deadline - Date.now())
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const timer = setTimeout(() => {
      socket.close()
      reject(new Error('debugger timeout'))
    }, remaining)
    const id = 1
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression: awaitPromise ? pinnedExpression(expression) : expression, returnByValue: true, awaitPromise },
      }))
    })
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data))
      if (message.id !== id) return
      clearTimeout(timer)
      socket.close()
      if (message.result?.exceptionDetails) {
        reject(new Error(message.result.exceptionDetails.text ?? 'evaluate failed'))
        return
      }
      resolve(message.result?.result?.value)
    })
    socket.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error('debugger connection failed'))
    })
  })
}

async function notePages() {
  try {
    const response = await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })
    if (!response.ok) return
    const targets = await response.json()
    if (!Array.isArray(targets)) return
    const pages = targets.filter((target) => target?.type === 'page' && typeof target.url === 'string')
    note(`pages=${pages.map((target) => target.url).join(' | ')}`)
    const match = pages.find((target) => target.url === 'dsh-app://app/' && typeof target.webSocketDebuggerUrl === 'string')
    if (match === undefined) return
    const visibility = await evaluate(match.webSocketDebuggerUrl, 'document.visibilityState', Date.now() + 3000)
    note(`visibilityState=${String(visibility)}`)
  } catch (error) {
    note(`pages error=${error instanceof Error ? error.message : 'unknown'}`)
  }
}

async function waitForHost(deadline) {
  while (Date.now() < deadline) {
    const pids = await groupPids()
    for (const pid of pids) {
      const command = await commandOf(pid)
      if (!command.includes('desktop-host')) continue
      hostPid = pid
      // berberine-trim: linux-x64 development target; old lines:
      // const listeners = await capture('lsof', ['-a', '-p', pid, '-iTCP', '-sTCP:LISTEN', '-nP'])
      // const ports = listenPorts(listeners.stdout).filter((port) => port !== hostInspectPort)
      const listeners = process.platform === 'linux'
        ? { stdout: '', status: 'linux', ports: linuxListenPorts(Number(pid)) }
        : await capture('lsof', ['-a', '-p', pid, '-iTCP', '-sTCP:LISTEN', '-nP'])
      const ports = (listeners.ports ?? listenPorts(listeners.stdout)).filter((port) => port !== hostInspectPort)
      note(`groups=${[...knownGroups].join(',')} hostPid=${pid} ports=${ports.join(',')} lsofStatus=${String(listeners.status)}`)
      for (const port of ports) {
        try {
          const response = await fetch(`http://127.0.0.1:${String(port)}/`, { signal: AbortSignal.timeout(3000) })
          note(`hostHttp=${String(port)} status=${String(response.status)}`)
          hostHttpPort = port
          await notePages()
          return true
        } catch {
          /* this listener is not the host web server yet */
        }
      }
    }
    await delay(250)
  }
  return false
}

async function checkProbe(page, deadline) {
  let text = ''
  while (Date.now() < deadline) {
    try {
      text = String(await evaluate(page.webSocketDebuggerUrl,
        "document.querySelector('[data-berberine-probe]')?.textContent ?? ''", deadline) ?? '')
    } catch (error) {
      note(`probe evaluate error=${error instanceof Error ? error.message : 'unknown'}`)
    }
    const match = /^probe pid (\d+)$/u.exec(text)
    if (match !== null) {
      note(`probe text=${text} hostPid=${String(hostPid)}`)
      return match[1] === hostPid ? undefined : `probe pid ${match[1]} is not host pid ${String(hostPid)}`
    }
    await delay(250)
  }
  const shown = text === '' ? 'missing' : text
  note(`probe text=${shown} hostPid=${String(hostPid)}`)
  return `probe text: ${shown}`
}

/** Read the widget page: the shown count, and the shell diagnostics `window.__dw`. */
/** With `frameId`, read the page in that iframe of the evaluated page instead. */
function widgetReadExpression(frameId) {
  if (frameId !== undefined) {
    return `((frame) => {
  if (frame === null || frame.contentDocument === null || frame.contentDocument.body === null) throw new Error('no frame page');
  return ((window, document) => ${widgetReadExpression()})(frame.contentWindow, frame.contentDocument)
})(document.getElementById(${JSON.stringify(frameId)}))`
  }
  return `JSON.stringify({ count: document.querySelector('[data-brne=stat-value]')?.textContent ?? null,
  dw: window.__dw ?? null, state: document.querySelector('[data-brne^=state-]')?.getAttribute('data-brne') ?? null,
  text: document.body.innerText, chart: document.querySelectorAll('[data-chart] .recharts-bar-rectangle').length })`
}

/** Run `declaration(widgets, ...args)` in the host, with the service ctx.widgets of the Loader. */
async function hostWidgets(deadline, declaration, args) {
  return withHostLoader(deadline, async (session, loaderId) => {
    const call = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: loaderId,
      awaitPromise: true,
      returnByValue: true,
      arguments: args.map((value) => ({ value })),
      functionDeclaration: pinnedFunction(`async function (...args) {
        if (this.length !== 1) throw new Error("Loader instances " + this.length);
        const widgets = this[0].ctx?.get?.("widgets");
        if (widgets === undefined) throw new Error("no widgets service on Loader ctx");
        return (${declaration})(widgets, ...args);
      }`),
    })
    if (call?.exceptionDetails) {
      throw new Error(String(call.exceptionDetails.exception?.description ?? call.exceptionDetails.text ?? 'host call failed'))
    }
    return call?.result?.value
  })
}

/** The sample program with a new header title. */
function widgetProgram(title) {
  return `root = Card([CardHeader("${title}", "A counter"), Stat("Count", s.count), Button("Add 1", Action([@Run(add), @Run(s)]))])
s = Query("get", {}, {count: 0})
add = Mutation("add", {by: 1})
`
}

/**
 * The window URL of a slug on its widget origin (`agent_library.serving`, `apps/desktop/src/berberine-origin.ts`):
 * `shell` for the shared shell, `page` for the built page of the slug, `failed` for the shell with the notice.
 */
function widgetUrl(slug, mode = 'shell') {
  const origin = `dsh-app://w-${slug}.widget`
  const query = `?slug=${encodeURIComponent(slug)}`
  if (mode === 'page') return `${origin}/widget/${slug}/${query}`
  return `${origin}/widget/${query}${mode === 'failed' ? '&page=failed' : ''}`
}

async function findWidgetPage(slug, deadline, mode = 'shell') {
  const url = widgetUrl(slug, mode)
  while (Date.now() < deadline) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json()
      const match = targets.find((target) => target?.type === 'page' && target.url === url && typeof target.webSocketDebuggerUrl === 'string')
      if (match !== undefined) return match
    } catch { /* the debugger list is not ready */ }
    await delay(250)
  }
  return undefined
}

/** Poll the widget page until `accept` takes the read value. Gives the last value, and whether it was accepted. */
async function pollWidget(widget, until, accept, frameId) {
  let last
  while (Date.now() < until) {
    try {
      last = JSON.parse(String(await evaluate(widget.webSocketDebuggerUrl, widgetReadExpression(frameId), until)))
      if (accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'evaluate failed' }
    }
    await delay(250)
  }
  return { value: last, ok: false }
}

/** Count the renderer pages at one URL. Gives undefined while the debugger list is not ready. */
async function countPages(url) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json()
    return targets.filter((target) => target?.type === 'page' && target.url === url).length
  } catch {
    return undefined
  }
}

/** Turn one host plugin row on or off through pluginManager.setPluginEnabled on the host Loader. */
async function setHostPlugin(moduleName, enabled, deadline) {
  return withHostLoader(deadline, async (session, loaderId) => {
    const call = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: loaderId,
      awaitPromise: true,
      returnByValue: true,
      arguments: [{ value: moduleName }, { value: enabled }],
      functionDeclaration: pinnedFunction(`async function (moduleName, enabled) {
        if (this.length !== 1) throw new Error("Loader instances " + this.length);
        const loader = this[0];
        const manager = loader.ctx?.get?.("pluginManager") ?? loader.ctx?.pluginManager;
        if (manager === undefined || typeof manager.setPluginEnabled !== "function") throw new Error("no pluginManager on Loader ctx");
        const rows = (await manager.listPlugins()).filter((row) => row.moduleName === moduleName);
        if (rows.length !== 1) throw new Error("plugin rows for " + moduleName + ": " + rows.length);
        // The inspector call can inherit the hmr transaction store of host work in flight; leave it, as hmr.watchConfig does.
        const hmr = loader.ctx?.get?.("hmr");
        const change = () => manager.setPluginEnabled(rows[0].entryId, enabled);
        return await (hmr === undefined ? change() : hmr.executing.exit(change));
      }`),
    })
    if (call?.exceptionDetails) {
      throw new Error(String(call.exceptionDetails.exception?.description ?? call.exceptionDetails.text ?? 'setPluginEnabled failed'))
    }
    return call?.result?.value
  })
}

/**
 * Run `declaration` with `this` set to the one DesktopWidgetWindows instance of Electron main, over the main inspector.
 * The check uses the public hostGone and hostReady to cut and reopen the events stream, and counts `hello` frames.
 */
async function withWidgetWindows(deadline, declaration) {
  return withMainInstance('DesktopWidgetWindows', 'hostReady', deadline, declaration)
}

/**
 * Run `declaration` with `this` set to the one DesktopMenuBar instance of Electron main (main_widget.menu_bar):
 * its `tray`, `contextMenu`, `panel`, and `open()`.
 */
async function withMenuBar(deadline, declaration) {
  return withMainInstance('DesktopMenuBar', 'open', deadline, declaration)
}

/**
 * Run `declaration` with `this` set to the one instance of the class `className` of Electron main, over the main
 * inspector. The class must have the prototype method `method`.
 */
async function withMainInstance(className, method, deadline, declaration) {
  const targets = await (await fetch(`http://127.0.0.1:${String(mainInspectPort)}/json/list`, { signal: AbortSignal.timeout(3000) })).json()
  if (!Array.isArray(targets) || typeof targets[0]?.webSocketDebuggerUrl !== 'string') throw new Error('main /json/list: no target')
  const session = await cdpSession(targets[0].webSocketDebuggerUrl, deadline)
  const name = JSON.stringify(className)
  try {
    const proto = await cdpCall(session, 'Runtime.evaluate', { expression: 'Function.prototype' })
    const functions = await cdpCall(session, 'Runtime.queryObjects', { prototypeObjectId: proto?.result?.objectId })
    const classProto = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: functions?.objects?.objectId,
      functionDeclaration: `function () { const found = this.filter((fn) => fn.name === ${name} && typeof fn.prototype?.[${JSON.stringify(method)}] === "function"); if (found.length !== 1) throw new Error(${name} + " classes " + found.length); return found[0].prototype }`,
    })
    if (typeof classProto?.result?.objectId !== 'string') throw new Error(`main: no ${className} prototype`)
    const instances = await cdpCall(session, 'Runtime.queryObjects', { prototypeObjectId: classProto.result.objectId })
    const call = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: instances?.objects?.objectId,
      awaitPromise: true,
      returnByValue: true,
      functionDeclaration: pinnedFunction(`function () { if (this.length !== 1) throw new Error(${name} + " instances " + this.length); return (${declaration}).call(this[0]) }`),
    })
    if (call?.exceptionDetails) throw new Error(String(call.exceptionDetails.exception?.description ?? call.exceptionDetails.text ?? 'main call failed'))
    return call?.result?.value
  } finally {
    session.close()
  }
}

/** Count `hello` frames from now on: wrap the instance method sync, which only `hello` calls. Gives the count. */
function countHellos() {
  return `function () {
  if (this.__smokeHellos === undefined) {
    this.__smokeHellos = 0
    const sync = this.sync
    this.sync = function (slugs) { this.__smokeHellos += 1; return sync.call(this, slugs) }
  }
  return this.__smokeHellos
}`
}
/** Cut the events stream of main with its public hostGone, and keep the target. */
function pauseStream() {
  return 'function () { this.__smokeTarget = this.target; this.hostGone(); return this.__smokeTarget !== undefined }'
}
/** Open the events stream of main again with its public hostReady. */
function resumeStream() {
  return 'function () { this.hostReady(this.__smokeTarget.url, this.__smokeTarget.cookie); return true }'
}

/** Poll until the page count at `url` is `want`. Gives the failure text, or undefined. */
async function waitPages(url, want, until, what) {
  let count
  while (Date.now() < until) {
    count = await countPages(url)
    if (count === want) return undefined
    await delay(250)
  }
  return `windows: ${what}: want ${String(want)} window(s) at ${url}, got ${String(count)}`
}

/** Poll until main has counted more `hello` frames than `before`. */
async function waitHello(before, until) {
  let count
  while (Date.now() < until) {
    count = await withWidgetWindows(until, countHellos())
    if (count > before) return undefined
    await delay(250)
  }
  return `windows: no new hello frame (count ${String(count)})`
}

async function setSample(enabled, deadline) {
  const result = await setHostPlugin('@berberine/widget-sample', enabled, deadline)
  note(`windows sample enabled=${String(enabled)} result=${JSON.stringify({ application: result?.application, changed: result?.changed })}`)
  return result?.application === 'applied' ? undefined : `windows: the sample row did not turn ${enabled ? 'on' : 'off'}: ${JSON.stringify(result)}`
}

/** Call the action Show or Hide of main for `slug` in the host, as the row control of the page does. Gives the result. */
async function mainWindowAction(action, slug, deadline) {
  const out = await hostWidgets(deadline, `async (widgets, action, slug) => widgets.call('main', action, { slug }, { caller: 'smoke-windows' })`, [action, slug])
  note(`windows main ${action} ${slug}=${JSON.stringify(out?.result)}`)
  return out?.result
}

/**
 * The lock switch of the panel for sample: the action setLock of main, an operator choice (window_manager.panel). The
 * header has no lock control (window_manager.header). Gives true when main took the lock.
 */
async function panelLock(locked, deadline) {
  const out = await hostWidgets(deadline, "async (widgets, locked) => widgets.call('main', 'setLock', { slug: 'sample', locked }, { caller: 'smoke-wm' })", [locked])
  note(`wm panel lock ${String(locked)}=${JSON.stringify(out?.result)}`)
  return out?.result?.ok === true
}

/**
 * main_widget.window_state: the action Hide of main hides the window of sample. After a kill of the host, the hello of
 * the new host keeps it hidden: the host stored the choice. Show brings it back.
 */
async function checkWindowState(deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const hidden = await mainWindowAction('hide', 'sample', deadline)
  if (hidden?.ok !== true || hidden.window !== 'hidden') return `windows: the action hide of main did not hide sample: ${JSON.stringify(hidden)}`
  let shown = await waitWindowShown('sample', false, soon())
  if (shown !== false) return `windows: after hide, the window of sample ${shown === null ? 'is gone' : 'still shows'}`
  const hellos = await withWidgetWindows(deadline, countHellos())
  const kill = await killHost('windows')
  const until = Math.min(deadline, Date.now() + 60_000)
  if (!await waitForNewHost(kill.pid, until)) return 'windows: no new host after the kill'
  const failed = await waitHello(hellos, until)
  if (failed !== undefined) return failed
  // The hello of the new host gave the shown state. A host that did not store it says shown, and the window shows.
  shown = await windowShown('sample', deadline)
  await delay(1000)
  const later = await windowShown('sample', deadline)
  note(`windows after the host restart: new host=${String(hostPid)} sample shown=${String(shown)} 1 s later=${String(later)}`)
  if (shown !== false || later !== false) return `windows: after a host restart, the window of sample is not hidden (${String(shown)}, then ${String(later)})`
  // checks_miss_new_hidden_window: Turn off and Turn on give sample a new window. Its `added` frame says hidden, so the
  // new window loads and does not show.
  for (const enabled of [false, true]) {
    const turned = await setSample(enabled, deadline)
    if (turned !== undefined) return turned
  }
  let fresh = null
  for (const until = soon(); Date.now() < until && fresh === null; await delay(200)) fresh = await windowShown('sample', deadline)
  await delay(3000)
  const freshLater = await windowShown('sample', deadline)
  note(`windows after Turn off and Turn on: sample shown=${String(fresh)} 3 s later=${String(freshLater)}`)
  if (fresh !== false || freshLater !== false) return `windows: after Turn off and Turn on, the new window of hidden sample is not hidden (${String(fresh)}, then ${String(freshLater)})`
  const back = await mainWindowAction('show', 'sample', deadline)
  if (back?.ok !== true || back.window !== 'shown') return `windows: the action show of main did not show sample: ${JSON.stringify(back)}`
  shown = await waitWindowShown('sample', true, soon())
  return shown === true ? undefined : `windows: after show, the window of sample does not show (${String(shown)})`
}

async function checkWindows(deadline) {
  const url = widgetUrl('sample')
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  let failed = await waitPages(url, 1, deadline, 'first open')
  if (failed !== undefined) return failed
  // main_widget.widget: Electron main opens no floating window for main. The panel is its only window, at main.html.
  const mainWindow = await withWidgetWindows(deadline, "function () { return this.windows.has('main') }")
  const mainPages = [await countPages(widgetUrl('main')), await countPages(widgetUrl('main', 'page'))]
  note(`windows main: window=${String(mainWindow)} pages=${JSON.stringify(mainPages)}`)
  if (mainWindow !== false || mainPages[0] !== 0 || mainPages[1] !== 0) return `windows: Electron main opened a floating window for main: ${JSON.stringify({ mainWindow, mainPages })}`
  failed = await checkWindowState(deadline)
  if (failed !== undefined) return failed
  // Turn the row off and on again quickly, twice. One window must stay.
  for (const enabled of [false, true, false, true]) {
    failed = await setSample(enabled, deadline)
    if (failed !== undefined) return failed
  }
  failed = await waitPages(url, 1, soon(), 'after off and on twice')
  if (failed !== undefined) return failed
  // A resync while the sample window is open: `hello` lists sample again, and open must not add a second window.
  let hellos = await withWidgetWindows(deadline, countHellos())
  await withWidgetWindows(deadline, pauseStream())
  await withWidgetWindows(deadline, resumeStream())
  failed = await waitHello(hellos, soon())
  if (failed !== undefined) return failed
  // `removed` closes the window. A second window from the resync would stay open here.
  failed = await setSample(false, deadline)
  if (failed !== undefined) return failed
  failed = await waitPages(url, 0, soon(), 'after removed')
  if (failed !== undefined) return failed
  // `added` opens it again.
  failed = await setSample(true, deadline)
  if (failed !== undefined) return failed
  failed = await waitPages(url, 1, soon(), 'after added')
  if (failed !== undefined) return failed
  // The row goes off while main has no stream, so main misses `removed`. The next `hello` must close the extra window.
  hellos = await withWidgetWindows(deadline, countHellos())
  await withWidgetWindows(deadline, pauseStream())
  failed = await setSample(false, deadline)
  if (failed !== undefined) return failed
  failed = await waitPages(url, 1, deadline, 'while the stream is cut')
  if (failed !== undefined) return failed
  await withWidgetWindows(deadline, resumeStream())
  failed = await waitHello(hellos, soon())
  if (failed !== undefined) return failed
  return waitPages(url, 0, soon(), 'after hello without sample')
}

/**
 * Run `body` in Electron main for the window of sample (window_manager.bar, window_manager.header), in one inspector
 * call: each call finds the instance with Runtime.queryObjects, which is slow. The window has two views: the page of
 * sample (`entry.page`, its webContents `pageContents`) under the header (`bar.view`, its webContents `contents`). The
 * body gets these helpers:
 * `read()` gives the window, its page view, and its header; `home` is the default position for the row of the window,
 * for both layers (window_manager.provisional), and `dragging` is true while a drag on the header lasts. `hover` is true
 * while the header shows its controls, `title` is the title that Electron main gave the header, and `pageBounds` are
 * the bounds of the page view. `host` is the window data of sample in the last frame of the Host, with `position: null`
 * for none, and `pending` the choices that wait for the Host.
 * `until(test, ms)` polls `read()` every 50 ms. `hover(point)` is the hover hook: the mouse reader of the bars gives
 * `point`. `input(events)` sends mouse events to the header view with webContents.sendInputEvent. `rect(name)` gives the
 * client rectangle of one element of the header page, from a script in the header view. `header()` gives the title,
 * and for each control and each mark whether it shows inside the view and its tooltip. `click(name)` puts the hook
 * point in the window, waits for the controls, and sends a mouse down and up at the center of the control or the
 * mark. For an item of the more menu (`layer`, `reset`, `minimise`, `close`), it opens the menu with the more
 * button first and waits for the menu. `clicks(name, count, gap)` sends `count` clicks to one control, `gap` ms apart,
 * with the click count of a double click for the second. `drag(delta)` puts the hook point on the drag area of the
 * header, sends a mouse down, moves the hook point by `delta`, and sends a mouse up. `post(change)` sends one change to
 * POST /api/widget-windows/sample with the Host cookie of Electron main, as the header does. `capture()` gives the raw
 * bitmaps of the page view and of the header view with their bounds in the window, for {@link saveWmShot}.
 * `read().chip` is the chip of the window, or null. `chipText()` gives the title and the value that the chip page
 * shows. `pressChip(delta)` puts the hook point at the center of the chip, sends a mouse down to the chip, moves the
 * hook point by `delta`, and sends a mouse up: a drag, or a click for no move. `captureChip()` gives the raw bitmap of
 * the chip. `setPage(width, height)` makes the page of the window that size: the window is the header higher.
 */
function wmMain(deadline, body) {
  return withWidgetWindows(deadline, `async function () {
    const entry = this.windows.get('sample')
    if (entry === undefined || entry.window.isDestroyed()) return { error: 'sample has no window' }
    const { window, bar } = entry
    const contents = bar.view.webContents
    const pageContents = entry.page.webContents
    const HEADER = ${String(WM_HEADER_HEIGHT)}
    const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
    ${capturePageRetry.toString()}
    const barEntry = () => [...this.bars.bars.values()].find((item) => item.view === bar.view)
    const chipOf = () => {
      const chip = barEntry()?.chip
      return chip === undefined || chip.window.isDestroyed() ? undefined : chip
    }
    const readChip = () => {
      const chip = chipOf()
      if (chip === undefined) return null
      const page = chip.window.webContents
      return {
        shown: chip.window.isVisible(), loaded: !page.isLoading(), bounds: chip.window.getBounds(), pressing: chip.press !== undefined,
        top: chip.window.isAlwaysOnTop(), ownRenderer: page.getOSProcessId() !== pageContents.getOSProcessId(),
      }
    }
    const read = () => {
      const data = this.data.get('sample')
      const host = this.host.get('sample')
      const children = window.contentView.children
      return {
        chip: readChip(), minimised: data?.minimised === true,
        visible: window.isVisible(), loaded: entry.loaded === true,
        barView: children.includes(bar.view) && children.at(-1) === bar.view, barShown: bar.view.getVisible(),
        pageView: children.includes(entry.page) && children.indexOf(entry.page) < children.indexOf(bar.view),
        barLoaded: !contents.isLoading() && contents.getURL().startsWith('data:text/html'),
        ownRenderer: contents.getOSProcessId() !== pageContents.getOSProcessId(),
        bounds: window.getBounds(), barBounds: bar.view.getBounds(), pageBounds: entry.page.getBounds(),
        menu: barEntry()?.menu === true,
        hover: barEntry()?.hover === true,
        focused: barEntry()?.focused === true,
        title: barEntry()?.state?.title ?? null,
        // The native menu of a small window while it is open: its items.
        popup: barEntry()?.popup?.items.map((item) => ({ label: item.label, type: item.type, checked: item.checked, enabled: item.enabled, visible: item.visible })) ?? null,
        movable: window.isMovable(), top: window.isAlwaysOnTop(), resizable: window.isResizable(),
        allSpaces: window.isVisibleOnAllWorkspaces(),
        home: this.placeOf({ ...data, position: undefined }, entry.row),
        // The top of the work area of the primary display: the default position of row 0 is 16 points below it.
        areaTop: this.placeOf({ ...data, position: undefined, height: 1 }, 0).y - 16,
        dragging: this.bars.dragging('sample'),
        host: host === undefined ? null : { ...host, position: host.position ?? null, chipPosition: host.chipPosition ?? null },
        pending: this.pending.get('sample') ?? null,
      }
    }
    const post = async (change) => {
      const answer = await fetch(new URL('/api/widget-windows/sample', this.target.url), {
        method: 'POST', headers: { 'content-type': 'application/json', cookie: this.target.cookie }, body: JSON.stringify(change),
      })
      return { status: answer.status, body: await answer.json().catch(() => null) }
    }
    const until = async (test, ms) => {
      const end = Date.now() + ms
      for (;;) {
        const value = read()
        if (test(value)) return { ok: true, value }
        if (Date.now() > end) return { ok: false, value }
        await sleep(50)
      }
    }
    const hover = (point) => {
      if (this.__smokeCursor === undefined) this.__smokeCursor = this.bars.cursorPoint
      this.bars.cursorPoint = () => point
    }
    const input = (events) => { for (const event of events) contents.sendInputEvent(event) }
    const rect = async (name) => JSON.parse(await contents.executeJavaScript('JSON.stringify(document.querySelector(\\'[data-bar="' + name + '"]\\')?.getBoundingClientRect() ?? null)'))
    const hoverWindow = async () => {
      const { bounds } = read()
      hover({ x: bounds.x + Math.round(bounds.width / 2), y: bounds.y + Math.round(bounds.height / 2) })
      return until((wm) => wm.hover, 5000)
    }
    // An element inside the view that shows. After a change of the view bounds or of the state, the page of the header
    // takes the change a little later, and until then a control can be hidden or sit outside the view. A mark that keeps
    // its place with no ink after a click (opacity 0) does not show.
    const shownBox = async (name) => JSON.parse(await contents.executeJavaScript('JSON.stringify((() => { const item = document.querySelector(\\'[data-bar="' + name + '"]\\'); if (item === null) return null; const style = getComputedStyle(item); const box = item.getBoundingClientRect(); return style.visibility === "hidden" || style.display === "none" || style.opacity === "0" ? null : { x: box.x, y: box.y, width: box.width, height: box.height } })())'))
    const inView = async (name) => {
      for (const end = Date.now() + 3000; ; await sleep(50)) {
        const box = await shownBox(name)
        const view = read().barBounds
        if (box !== null && box.width > 0 && box.height > 0 && box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height) return box
        if (Date.now() > end) return null
      }
    }
    const centerOf = (box) => ({ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) })
    const press = async (name, clickCount = 1) => {
      const box = await inView(name)
      if (box === null) return 'the header has no visible ' + name + ' inside its view'
      const point = centerOf(box)
      input([{ type: 'mouseMove', ...point }, { type: 'mouseDown', ...point, button: 'left', clickCount }, { type: 'mouseUp', ...point, button: 'left', clickCount }])
      return undefined
    }
    // The title, and each control and mark of the header: whether it shows inside the view, and its tooltip.
    // lockParts counts the elements of a lock control, a lock mark, or a lock state: the header has none.
    const header = async () => {
      const state = JSON.parse(await contents.executeJavaScript('JSON.stringify({ title: document.querySelector("[data-bar=title]")?.textContent ?? null, lockParts: document.querySelectorAll("[data-bar=lock-mark], [data-bar=lock], [data-locked]").length, tips: Object.fromEntries([...document.querySelectorAll("[data-bar=header] button, [data-bar=menu] button")].map((item) => [item.dataset.bar, item.getAttribute("title")])) })'))
      const shown = {}
      for (const name of ['window-button', 'more', 'layer-mark']) shown[name] = (await shownBox(name)) !== null
      return { ...state, shown }
    }
    // The screen rect of one element of the header: the window is frameless, so its content starts at its bounds.
    const screenRect = async (name) => {
      const box = await inView(name)
      if (box === null) return null
      const { bounds, barBounds } = read()
      return { x: bounds.x + barBounds.x + box.x, y: bounds.y + barBounds.y + box.y, width: box.width, height: box.height }
    }
    // The hook point on the more button, as the mouse of the operator before a click.
    const onMore = async () => {
      if (!(await hoverWindow()).ok) return 'the header does not show its controls with the hook point in the window'
      const more = await screenRect('more')
      if (more === null) return 'the header has no more button inside its view'
      hover(centerOf(more))
      return undefined
    }
    // The hook point on the drag area of the header: the middle of the title, which takes no pointer events.
    const onHeader = async () => {
      const hovered = await hoverWindow()
      if (!hovered.ok) return 'the header does not show its controls with the hook point in the window'
      const area = await screenRect('title')
      if (area === null) return 'the header has no drag area inside its view'
      const start = centerOf(area)
      hover(start)
      await sleep(200)
      const { bounds, barBounds } = read()
      const local = { x: start.x - bounds.x - barBounds.x, y: start.y - bounds.y - barBounds.y }
      return { before: bounds, start, local }
    }
    const openMenu = async () => {
      const onButton = await onMore()
      if (onButton !== undefined) return onButton
      if (read().menu) return undefined
      const failed = await press('more')
      if (failed !== undefined) return failed
      if (!(await until((wm) => wm.menu, 3000)).ok) return 'a click of the more button did not open the menu'
      // The menu shows when the header page gets the state of Electron main, and the view has its new size.
      return (await inView('close')) === null ? 'the menu of the header does not show its items inside the view' : undefined
    }
    const click = async (name) => {
      if (!['layer', 'reset', 'minimise', 'close'].includes(name)) {
        if (!(await hoverWindow()).ok) return 'the header does not show its controls with the hook point in the window'
        return press(name)
      }
      const failed = await openMenu() ?? await press(name)
      if (failed !== undefined) return failed
      // The item reaches Electron main over IPC after the click. Wait for the menu to close, so the next click does not
      // find the menu of this one still open.
      return (await until((wm) => !wm.menu, 3000)).ok ? undefined : 'the menu did not close after a click of ' + name
    }
    const clicks = async (name, count, gap) => {
      if (!(await hoverWindow()).ok) return 'the header does not show its controls with the hook point in the window'
      const box = await inView(name)
      if (box === null) return 'the header has no visible ' + name + ' inside its view'
      const point = centerOf(box)
      input([{ type: 'mouseMove', ...point }])
      for (let at = 1; at <= count; at += 1) {
        input([{ type: 'mouseDown', ...point, button: 'left', clickCount: at }, { type: 'mouseUp', ...point, button: 'left', clickCount: at }])
        if (at < count) await sleep(gap)
      }
      return undefined
    }
    // The check mark of the menu and the marks of the header: open the menu in the window, read aria-checked of its
    // items and whether each mark shows, and close the menu. The header has no lock control: lock is null and lockMark
    // is false, also while the window is locked.
    const marks = async () => {
      const failed = await openMenu()
      if (failed !== undefined) return { failed }
      const value = JSON.parse(await contents.executeJavaScript('JSON.stringify({ layer: document.querySelector("[data-bar=layer]")?.getAttribute("aria-checked") ?? null, lock: document.querySelector("[data-bar=lock]")?.getAttribute("aria-checked") ?? null })'))
      const layerMark = (await shownBox('layer-mark')) !== null
      const lockMark = (await shownBox('lock-mark')) !== null
      hover({ x: -100000, y: -100000 })
      const closed = await until((wm) => !wm.menu, 3000)
      return { ...value, layerMark, lockMark, closed: closed.ok }
    }
    const key = (keyCode) => { contents.sendInputEvent({ type: 'keyDown', keyCode }); contents.sendInputEvent({ type: 'keyUp', keyCode }) }
    const raw = async (source) => {
      const image = await capturePageRetry(source)
      const scale = image.getScaleFactors()[0] ?? 1
      return { data: image.toBitmap({ scaleFactor: scale }).toString('base64'), scale, dip: image.getSize(), size: image.getSize(scale) }
    }
    const capture = async () => {
      const { width, height } = window.getContentBounds()
      return { size: { width, height }, layers: [{ ...(await raw(pageContents)), bounds: entry.page.getBounds() }, { ...(await raw(contents)), bounds: bar.view.getBounds() }] }
    }
    const chipText = async () => {
      const chip = chipOf()
      if (chip === undefined) return null
      return JSON.parse(await chip.window.webContents.executeJavaScript('JSON.stringify({ title: document.querySelector("[data-bar=chip-title]")?.textContent ?? null, value: document.querySelector("[data-bar=chip-value]")?.textContent ?? null })'))
    }
    const pressChip = async (delta) => {
      const first = read().chip
      if (first === null || !first.shown) return 'the chip of sample does not show'
      const chipPage = chipOf().window.webContents
      // A chip that a click closed has no webContents: the later events go nowhere, and the result says so in early.
      let early = false
      const send = (event) => {
        if (chipPage.isDestroyed()) early = true
        else chipPage.sendInputEvent(event)
      }
      const local = { x: Math.round(first.bounds.width / 2), y: Math.round(first.bounds.height / 2) }
      const start = { x: first.bounds.x + local.x, y: first.bounds.y + local.y }
      hover(start)
      send({ type: 'mouseMove', ...local })
      send({ type: 'mouseDown', ...local, button: 'left', clickCount: 1 })
      // Electron main reads the hook point when the press starts. Move the point only after that, or after 1 s.
      const started = await until((wm) => wm.chip?.pressing === true, 1000)
      hover({ x: start.x + delta.x, y: start.y + delta.y })
      send({ type: 'mouseMove', ...local, modifiers: ['leftButtonDown'] })
      await sleep(300)
      send({ type: 'mouseUp', ...local, button: 'left', clickCount: 1 })
      const ended = await until((wm) => wm.chip === null || !wm.chip.pressing, 3000)
      await sleep(200)
      return { before: first.bounds, after: read().chip?.bounds ?? null, started: started.ok, ended: ended.ok, early }
    }
    const captureChip = async () => {
      const chip = chipOf()
      if (chip === undefined) return null
      const { width, height } = chip.window.getContentBounds()
      return { size: { width, height }, layers: [{ ...(await raw(chip.window.webContents)), bounds: { x: 0, y: 0, width, height } }] }
    }
    const drag = async (delta) => {
      const area = await onHeader()
      if (typeof area === 'string') return area
      const { before, start, local } = area
      input([{ type: 'mouseMove', ...local }, { type: 'mouseDown', ...local, button: 'left', clickCount: 1 }])
      // Electron main reads the hook point when the drag starts. Move the point only after that, or after 1 s.
      const started = await until((wm) => wm.dragging, 1000)
      hover({ x: start.x + delta.x, y: start.y + delta.y })
      input([{ type: 'mouseMove', ...local, modifiers: ['leftButtonDown'] }])
      await sleep(300)
      input([{ type: 'mouseUp', ...local, button: 'left', clickCount: 1 }])
      const ended = await until((wm) => !wm.dragging, 3000)
      await sleep(200)
      return { before, after: read().bounds, started: started.ok, ended: ended.ok }
    }
    const setPage = (width, height) => { window.setSize(width, height + HEADER) }
    ${body}
  }`)
}

/** Put the real mouse reader of the bars back. */
function wmUnhover() {
  return 'function () { if (this.__smokeCursor !== undefined) this.bars.cursorPoint = this.__smokeCursor; delete this.__smokeCursor; return true }'
}

/** The checks of DSH_SMOKE_WM (window_manager.bar, window_manager.header, window_manager.move). */
async function checkWm(deadline) {
  try {
    return await checkWmSteps(deadline)
  } finally {
    await withWidgetWindows(deadline, wmUnhover()).catch(() => undefined)
  }
}

async function checkWmSteps(deadline) {
  // The window of sample opens after the hello frame of the host, which can come after the host is ready.
  let ready
  for (const until = Math.min(deadline, Date.now() + 60_000); Date.now() < until; await delay(500)) {
    ready = await wmMain(deadline, 'return until((wm) => wm.visible && wm.loaded && wm.barLoaded, 10000)')
    if (ready?.ok === true) break
  }
  if (ready?.ok !== true) return `wm: the window of sample with its header did not load: ${JSON.stringify(ready)}`
  // The hook point outside each window: the header shows no control. The real mouse can be anywhere.
  const start = await wmMain(deadline, 'hover({ x: -100000, y: -100000 }); await sleep(500); return read()')
  note(`wm start: ${JSON.stringify(start)}`)
  if (start?.barView !== true || start.pageView !== true) return `wm: the window of sample has no header view over its page view: ${JSON.stringify(start)}`
  if (!start.ownRenderer) return 'wm: the header view shares the renderer of the page'
  if (!start.barShown) return 'wm: the header does not show at rest'
  if (start.hover) return 'wm: the header shows its controls with the mouse outside the window'
  if (start.menu) return 'wm: the menu of the header is open at the start'
  if (start.resizable) return 'wm: the window of sample resizes, and its window data says resizable false'
  if (!start.movable || !start.top) return `wm: a new window must be movable and on top: ${JSON.stringify(start)}`
  if (start.bounds.x !== start.home.x || start.bounds.y !== start.home.y) return `wm: the window of sample is not at the default position: ${JSON.stringify(start)}`
  if (!start.allSpaces) return `wm: a new window of the layer top is not on all Spaces: ${JSON.stringify(start)}`
  // window_manager.header: the size in the record is the size of the page, and the window is the header higher. The
  // header is the top 28 points of the window, and the page is under it.
  if (start.host?.width !== start.bounds.width || start.host.height + WM_HEADER_HEIGHT !== start.bounds.height) {
    return `wm: the window of sample is not ${String(WM_HEADER_HEIGHT)} points higher than the size in its record: ${JSON.stringify({ bounds: start.bounds, host: start.host })}`
  }
  const headerRect = { x: 0, y: 0, width: start.bounds.width, height: WM_HEADER_HEIGHT }
  const pageRect = { x: 0, y: WM_HEADER_HEIGHT, width: start.bounds.width, height: start.bounds.height - WM_HEADER_HEIGHT }
  if (!sameRect(start.barBounds, headerRect) || !sameRect(start.pageBounds, pageRect)) {
    return `wm: the header is not the top ${String(WM_HEADER_HEIGHT)} points of the window with the page under it: ${JSON.stringify({ barBounds: start.barBounds, pageBounds: start.pageBounds, window: start.bounds })}`
  }
  const failed = await checkWmHeader(deadline)
    ?? await checkWmAgentRaces(deadline)
    ?? await checkWmSmallWindow(deadline)
    ?? await checkWmWindowButton(deadline)
    ?? await checkWmButtons(deadline)
    ?? await checkWmMarks(deadline)
    ?? await checkWmDrags(deadline)
    ?? await checkWmStoredPlace(deadline)
    ?? await checkWmPageMove(deadline)
    ?? await checkWmPageMoveSettle(deadline)
    ?? await checkWmDisplayMove(deadline)
    ?? await checkWmTurnOn(deadline)
    ?? await checkWmHostDown(deadline)
    ?? await checkWmClose(deadline)
    ?? await checkWmChip(deadline)
  if (failed !== undefined) return failed
  // The page of sample is agent code. It must not reach the header: the header is in another view. It must not reach the
  // window route of the operator either (window_manager.route): its widget origin gives 404. The page starts under the
  // header: it has the width of the window and the height of the window less the header.
  const page = await findWidgetPage('sample', Math.min(deadline, Date.now() + 15_000))
  if (page === undefined) return 'wm: no renderer page for the window of sample'
  const reach = JSON.parse(String(await evaluate(page.webSocketDebuggerUrl, "JSON.stringify({ bar: document.querySelector('[data-berberine-bar], [data-bar]') !== null, frames: window.frames.length, width: innerWidth, height: innerHeight })", deadline)))
  const sized = await wmMain(deadline, 'return read()')
  note(`wm page reach: ${JSON.stringify({ reach, bounds: sized?.bounds, pageBounds: sized?.pageBounds })}`)
  if (reach.bar !== false) return `wm: a script in the page of sample finds a header element or a window button: ${JSON.stringify(reach)}`
  if (reach.width !== sized?.bounds?.width || reach.height !== sized.bounds.height - WM_HEADER_HEIGHT || sized.pageBounds?.y !== WM_HEADER_HEIGHT) {
    return `wm: the page of sample does not start ${String(WM_HEADER_HEIGHT)} points below the top of the window: ${JSON.stringify({ reach, bounds: sized?.bounds, pageBounds: sized?.pageBounds })}`
  }
  const fromPage = JSON.parse(String(await evaluate(page.webSocketDebuggerUrl,
    "fetch('/api/widget-windows/sample', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ layer: 'normal' }) }).then((answer) => JSON.stringify({ status: answer.status }))",
    deadline, true)))
  const afterPage = await wmMain(deadline, 'await sleep(500); return read()')
  note(`wm page route: ${JSON.stringify({ fromPage, host: afterPage?.host })}`)
  if (fromPage.status !== 404 || afterPage?.host?.layer !== 'top') return `wm: a call of /api/widget-windows/sample from the page of sample did not get 404: ${JSON.stringify({ fromPage, host: afterPage?.host })}`
  return checkWmScreenshot(deadline)
}

/** The pixels of one PNG in base64, with sharp of apps/desktop: the format, the size, and RGBA bytes. */
async function decodePng(data) {
  const sharp = createRequire(join(root, 'apps', 'desktop', 'package.json'))('sharp')
  const bytes = Buffer.from(String(data), 'base64')
  const { format } = await sharp(bytes).metadata()
  const { data: pixels, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { format, width: info.width, height: info.height, pixels }
}

/** True when each pixel of a decoded image has the color of the first pixel. */
function oneColor(image) {
  const { pixels } = image
  for (let at = 4; at < pixels.length; at += 1) if (pixels[at] !== pixels[at % 4]) return false
  return true
}

/**
 * The rectangle `rect` of a decoded image, as a decoded image, or null when the rectangle leaves the image.
 * @param image - a result of decodePng.
 * @param rect - x, y, width, and height in pixels.
 */
function cropImage(image, rect) {
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.width > image.width || rect.y + rect.height > image.height) return null
  const pixels = new Uint8Array(rect.width * rect.height * 4)
  for (let row = 0; row < rect.height; row += 1) {
    const from = ((rect.y + row) * image.width + rect.x) * 4
    pixels.set(image.pixels.subarray(from, from + rect.width * 4), row * rect.width * 4)
  }
  return { ...image, width: rect.width, height: rect.height, pixels }
}

/**
 * The part of the pixels in the top `rows` rows (all rows when undefined) that differ between two decoded images of one
 * width by more than 32 in a color channel.
 */
function pixelDiff(a, b, rows) {
  const end = Math.min(a.height, b.height, rows ?? a.height) * a.width
  let differ = 0
  for (let pixel = 0; pixel < end; pixel += 1) {
    const at = pixel * 4
    if (Math.max(Math.abs(a.pixels[at] - b.pixels[at]), Math.abs(a.pixels[at + 1] - b.pixels[at + 1]), Math.abs(a.pixels[at + 2] - b.pixels[at + 2])) > 32) differ += 1
  }
  return end === 0 ? 1 : differ / end
}

/**
 * window_manager.tools: widget_screenshot of sample over MCP. The answer is an MCP image of type image/png. Its size is
 * the size of the page in device pixels (innerWidth and innerHeight times devicePixelRatio of the page), and its pixels
 * are not all one color. The page is the window less the header (window_manager.header). With the controls of the
 * header shown, the image is the same as with them hidden: the image holds only the page. A window that another window
 * covers gives the image of the page too. After the Hide of main, the tool gives window-hidden with a next step that
 * tells the agent to ask for a Show. main gives unknown-widget.
 */
async function checkWmScreenshot(deadline) {
  const call = await mcpClient(deadline)
  const shoot = async (slug) => {
    const result = await call('tools/call', { name: 'widget_screenshot', arguments: { slug } })
    const image = result?.content?.find((item) => item?.type === 'image')
    return { isError: result?.isError === true, image, error: result?.structuredContent?.error ?? null, text: result?.content?.find((item) => item?.type === 'text')?.text }
  }
  const page = await findWidgetPage('sample', Math.min(deadline, Date.now() + 15_000))
  if (page === undefined) return 'wm screenshot: no renderer page for the window of sample'
  const viewOf = async () => JSON.parse(String(await evaluate(page.webSocketDebuggerUrl, 'JSON.stringify({ width: innerWidth, height: innerHeight, scale: devicePixelRatio, visibility: document.visibilityState })', deadline)))
  const view = await viewOf()
  const unhovered = await wmMain(deadline, 'hover({ x: -100000, y: -100000 }); return until((wm) => !wm.hover, 3000)')
  if (unhovered?.ok !== true) return `wm screenshot: the header does not hide its controls with the hook point outside the window: ${JSON.stringify(unhovered)}`
  const plain = await shoot('sample')
  if (plain.isError || plain.image === undefined) return `wm screenshot: widget_screenshot of sample gave no image: ${JSON.stringify(plain.error ?? plain.text)}`
  if (plain.image.mimeType !== 'image/png' || typeof plain.image.data !== 'string') return `wm screenshot: the image is not of type image/png with base64 data: ${JSON.stringify({ mimeType: plain.image.mimeType, data: typeof plain.image.data })}`
  const clean = await decodePng(plain.image.data)
  const bounds = unhovered.value.bounds
  const want = { width: Math.round(view.width * view.scale), height: Math.round(view.height * view.scale) }
  note(`wm screenshot: ${JSON.stringify({ view, bounds, format: clean.format, width: clean.width, height: clean.height, text: plain.text })}`)
  if (clean.format !== 'png') return `wm screenshot: the data of the image is not a PNG: ${String(clean.format)}`
  if (view.width !== bounds.width || view.height !== bounds.height - WM_HEADER_HEIGHT) return `wm screenshot: the page of sample is not the size of its window less the header: ${JSON.stringify({ view, bounds })}`
  if (clean.width !== want.width || clean.height !== want.height) return `wm screenshot: the image is ${String(clean.width)} by ${String(clean.height)} pixels, and the page is ${String(want.width)} by ${String(want.height)} device pixels`
  // text_size_may_be_points_at_scale_2: the text item gives the size of the PNG, not the size of the page in points.
  const told = JSON.parse(String(plain.text ?? 'null'))
  if (told?.slug !== 'sample' || told.width !== clean.width || told.height !== clean.height) return `wm screenshot: the text item ${String(plain.text)} does not give the size of the PNG, ${String(clean.width)} by ${String(clean.height)}`
  if (oneColor(clean)) return 'wm screenshot: the pixels of the image of sample are all one color'
  // The header is a view over the top of the window, outside the page. The image of the page webContents must not
  // change when the header shows its controls.
  const shown = await wmMain(deadline, 'const hovered = await hoverWindow(); await sleep(300); return { ok: hovered.ok }')
  if (shown?.ok !== true) return `wm screenshot: the header does not show its controls with the hook point in the window: ${JSON.stringify(shown)}`
  const withBar = await shoot('sample')
  const still = await wmMain(deadline, 'return read().hover')
  if (withBar.isError || withBar.image === undefined) return `wm screenshot: with the controls of the header shown, widget_screenshot gave no image: ${JSON.stringify(withBar.error ?? withBar.text)}`
  const barred = await decodePng(withBar.image.data)
  const barDiff = barred.width === clean.width && barred.height === clean.height ? pixelDiff(clean, barred) : 1
  note(`wm screenshot header: ${JSON.stringify({ still, barDiff, width: barred.width, height: barred.height })}`)
  if (still !== true) return 'wm screenshot: the header hid its controls during the capture'
  if (barDiff > 0.005) return `wm screenshot: with the controls of the header shown, the image differs from the image with them hidden (${String(barDiff)}): the image holds the header`
  await wmMain(deadline, 'hover({ x: -100000, y: -100000 }); return until((wm) => !wm.hover, 3000)')
  const failed = await checkWmScreenshotBehind(deadline, shoot, clean, viewOf)
  if (failed !== undefined) return failed
  // main_widget.window_state: after the Hide of the operator, the tool gives window-hidden, with the next step to ask for a Show.
  const hide = await mainWindowAction('hide', 'sample', deadline)
  if (hide?.ok !== true) return `wm screenshot: the action hide of main did not hide sample: ${JSON.stringify(hide)}`
  const refused = await shoot('sample')
  const back = await mainWindowAction('show', 'sample', deadline)
  const again = await waitWindowShown('sample', true, Math.min(deadline, Date.now() + 15_000))
  note(`wm screenshot hidden: ${JSON.stringify({ error: refused.error, image: refused.image !== undefined, show: back?.ok, shown: again })}`)
  if (!refused.isError || refused.image !== undefined || refused.error?.code !== 'window-hidden' || !/show the widget/i.test(String(refused.error?.nextStep))) {
    return `wm screenshot: after the Hide of main, widget_screenshot did not give window-hidden with its next step: ${JSON.stringify(refused.error ?? refused.text)}`
  }
  if (back?.ok !== true || again !== true) return `wm screenshot: the action show of main did not show sample again: ${JSON.stringify({ back, again })}`
  const main = await shoot('main')
  note(`wm screenshot main: ${JSON.stringify(main.error)}`)
  if (!main.isError || main.image !== undefined || main.error?.code !== 'unknown-widget') return `wm screenshot: widget_screenshot of main did not give unknown-widget: ${JSON.stringify(main.error ?? main.text)}`
  return await checkWmScreenshotFresh(deadline, call, shoot)
    ?? await checkWmScreenshotLarge(deadline, shoot, view.scale)
    ?? checkWmScreenshotCrash(deadline, shoot)
}

/**
 * check_misses_wrong_slug_and_stale_image: an `add` of sample changes its count, and the next image must differ from
 * the image before it. A second widget, installed from the template with another title, must give its own image: not
 * the image of sample. The check removes the second widget at its end.
 */
async function checkWmScreenshotFresh(deadline, call, shoot) {
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const soon = (ms) => Math.min(deadline, Date.now() + ms)
  const before = await shoot('sample')
  if (before.image === undefined) return `wm screenshot: widget_screenshot of sample gave no image before the add: ${JSON.stringify(before.error ?? before.text)}`
  const old = await decodePng(before.image.data)
  const added = await tool('widget_call', { slug: 'sample', action: 'add', args: { by: 1 }, requestId: `wm-screenshot-${randomBytes(6).toString('hex')}` })
  let changed = 0
  let fresh
  for (const until = soon(10_000); Date.now() < until && changed === 0; await delay(250)) {
    const after = await shoot('sample')
    if (after.image === undefined) continue
    fresh = await decodePng(after.image.data)
    changed = fresh.width === old.width && fresh.height === old.height ? pixelDiff(old, fresh) : 1
  }
  note(`wm screenshot fresh: ${JSON.stringify({ add: added.body?.rev ?? added.body?.error, changed })}`)
  if (added.isError) return `wm screenshot: the add of sample failed: ${JSON.stringify(added.body)}`
  if (changed === 0) return 'wm screenshot: after an add of sample, widget_screenshot gives the same image as before the add: an old image'
  const slug = 'wm-shot-two'
  const template = await tool('widget_template', { slug, title: 'Second window' })
  const dir = join(temp, slug)
  for (const file of template.body?.files ?? []) {
    await mkdir(join(dir, file.path, '..'), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  let installed
  try {
    installed = await tool('widget_install', { dir })
    if (installed.isError || installed.body?.application !== 'applied') return `wm screenshot: the install of ${slug} failed: ${JSON.stringify(installed.body?.error ?? installed.body)}`
    let second
    for (const until = soon(30_000); Date.now() < until; await delay(500)) {
      second = await shoot(slug)
      if (second.image !== undefined) break
    }
    const sample = await shoot('sample')
    if (second?.image === undefined || sample.image === undefined) return `wm screenshot: widget_screenshot gave no image of ${slug} or of sample: ${JSON.stringify({ second: second?.error, sample: sample.error })}`
    const two = await decodePng(second.image.data)
    const one = await decodePng(sample.image.data)
    const differ = two.width === one.width && two.height === one.height ? pixelDiff(one, two) : 1
    const told = JSON.parse(String(second.text ?? 'null'))
    note(`wm screenshot second: ${JSON.stringify({ slug, width: two.width, height: two.height, differ, told })}`)
    if (told?.slug !== slug || told.width !== two.width || told.height !== two.height) return `wm screenshot: the text item of ${slug} is ${String(second.text)}`
    if (differ === 0) return `wm screenshot: widget_screenshot of ${slug} gives the image of sample`
    return undefined
  } finally {
    if (installed !== undefined && !installed.isError) await tool('widget_remove', { slug }).catch(() => undefined)
  }
}

/**
 * screenshot_has_no_size_cap: the window of sample grows to 2400 by 1500 points, so its page is 2400 by 1472 points
 * under the header. The image must have a longest side of 1600 pixels with the aspect ratio of the page, pixels of more
 * than one color, and a text item that gives the size of the page in device pixels in `scaledFrom`. Then the window
 * gets its size back.
 */
async function checkWmScreenshotLarge(deadline, shoot, scale) {
  try {
    const grown = await wmMain(deadline, `
      const before = window.getBounds()
      this.__smokeBounds = before
      window.setBounds({ x: before.x, y: before.y, width: 2400, height: 1500 })
      await sleep(1000)
      return { before, after: window.getBounds(), page: entry.page.getBounds() }
    `)
    const big = await shoot('sample')
    const image = big.image === undefined ? undefined : await decodePng(big.image.data)
    const told = JSON.parse(String(big.text ?? 'null'))
    const page = grown?.after === undefined ? undefined : { width: Math.round(grown.after.width * scale), height: Math.round((grown.after.height - WM_HEADER_HEIGHT) * scale) }
    note(`wm screenshot large: ${JSON.stringify({ grown, error: big.error, width: image?.width, height: image?.height, bytes: big.image?.data?.length, told })}`)
    if (page === undefined || Math.max(page.width, page.height) <= 1600) return `wm screenshot: the window of sample did not grow past 1600 device pixels: ${JSON.stringify(grown)}`
    if (image === undefined) return `wm screenshot: the large window gave no image: ${JSON.stringify(big.error ?? big.text)}`
    const wantHeight = Math.round(page.height * 1600 / page.width)
    if (image.width !== 1600 || Math.abs(image.height - wantHeight) > 1) return `wm screenshot: the image of a page of ${String(page.width)} by ${String(page.height)} pixels is ${String(image.width)} by ${String(image.height)}, not 1600 by ${String(wantHeight)}`
    if (oneColor(image)) return 'wm screenshot: the scaled image of sample has pixels of one color'
    if (told?.width !== image.width || told.height !== image.height || told.scaledFrom?.width !== page.width || told.scaledFrom?.height !== page.height || typeof told.note !== 'string') {
      return `wm screenshot: the text item of the scaled image does not give its size and scaledFrom: ${String(big.text)}`
    }
    return undefined
  } finally {
    await wmMain(deadline, 'if (this.__smokeBounds !== undefined) window.setBounds(this.__smokeBounds); delete this.__smokeBounds; await sleep(500); return window.getBounds()').catch(() => undefined)
  }
}

/**
 * reload_capture_says_host_failed: the renderer of the page of sample ends. widget_screenshot gives window-loading with
 * a next step to call again, not internal-error. After a reload of the page, it gives an image again. This step comes
 * last, because the page gets a new renderer.
 */
async function checkWmScreenshotCrash(deadline, shoot) {
  const crashed = await wmMain(deadline, 'pageContents.forcefullyCrashRenderer(); return until(() => pageContents.isCrashed(), 5000)')
  const gone = await shoot('sample')
  const reloaded = await wmMain(deadline, `
    pageContents.reload()
    for (const end = Date.now() + 15000; Date.now() < end; await sleep(100)) if (!pageContents.isLoading() && !pageContents.isCrashed()) return true
    return false
  `)
  let back
  for (const until = Math.min(deadline, Date.now() + 15_000); Date.now() < until; await delay(500)) {
    back = await shoot('sample')
    if (!back.isError && back.image !== undefined) break
  }
  note(`wm screenshot crash: ${JSON.stringify({ crashed: crashed?.ok, error: gone.error, image: gone.image !== undefined, reloaded, back: back?.error ?? back?.text })}`)
  if (crashed?.ok !== true) return 'wm screenshot: the renderer of the page of sample did not end'
  if (!gone.isError || gone.image !== undefined || gone.error?.code !== 'window-loading' || !/again/i.test(String(gone.error?.nextStep))) {
    return `wm screenshot: with the renderer of the page ended, widget_screenshot did not give window-loading with a next step to call again: ${JSON.stringify(gone.error ?? gone.text)}`
  }
  if (reloaded !== true || back?.isError !== false || back.image === undefined) return `wm screenshot: after a reload of the page, widget_screenshot gave no image: ${JSON.stringify({ reloaded, back: back?.error ?? back?.text })}`
  return undefined
}

/**
 * window_manager.header: at rest, the header shows the title Sample and no control. A new window has the layer top, so
 * the all-desktops mark shows. The header has no pin mark and no other lock part. Each control and the mark have a
 * tooltip that says what a click does. On hover, the window button and the more button show, and the header stays the top 28 points of
 * the window. A click of the more button opens the menu under the header, at the right edge: the view grows down,
 * the full width of the window. The menu has Show on All Desktops with a check mark, Reset Position, Minimise, and
 * Close, and no Lock Position. The hook point outside the window closes the menu and hides the controls. A right
 * click on the drag area of the header opens the same menu, and starts no drag. The check saves rest.png, hover.png,
 * and menu.png of the window of sample.
 */
async function checkWmHeader(deadline) {
  const rest = await wmMain(deadline, 'hover({ x: -100000, y: -100000 }); const resting = await until((wm) => !wm.hover, 3000); await sleep(300); return { value: resting.value, header: await header(), shot: await capture() }')
  note(`wm rest: ${JSON.stringify({ hover: rest?.value?.hover, title: rest?.value?.title, header: rest?.header })}`)
  if (rest?.value?.hover !== false || rest.value.barShown !== true) return `wm: at rest, the header does not show, or it shows its controls with the hook point outside the window: ${JSON.stringify(rest?.value ?? rest)}`
  const shownAtRest = rest.header?.shown
  if (rest.header?.title !== 'Sample' || rest.value.title !== 'Sample') return `wm: at rest, the header does not show the title Sample: ${JSON.stringify({ header: rest.header, title: rest.value.title })}`
  if (shownAtRest?.['window-button'] !== false || shownAtRest.more !== false) return `wm: at rest, the header shows a control: ${JSON.stringify(shownAtRest)}`
  if (shownAtRest['layer-mark'] !== true) return `wm: at rest, the header of a window with the layer top does not show the all-desktops mark: ${JSON.stringify(shownAtRest)}`
  if (rest.header.lockParts !== 0) return `wm: the header has a lock control, a pin mark, or a lock state: ${JSON.stringify(rest.header)}`
  const tips = rest.header.tips ?? {}
  const untipped = ['window-button', 'layer-mark', 'more', 'layer', 'reset', 'minimise', 'close'].filter((name) => typeof tips[name] !== 'string' || tips[name].trim() === '')
  if (tips['window-button'] !== 'Click to minimise. Double-click to close.' || untipped.length > 0 || !['layer-mark', 'more'].every((name) => /click/i.test(tips[name] ?? ''))) {
    return `wm: a control or a mark of the header has no tooltip that says what a click does: ${JSON.stringify({ untipped, tips })}`
  }
  await saveWmShot('rest.png', rest.shot)
  const hovered = await wmMain(deadline, 'const shown = await hoverWindow(); await sleep(300); return { ok: shown.ok, value: read(), header: await header(), shot: await capture() }')
  note(`wm hover: ${JSON.stringify({ ok: hovered?.ok, hover: hovered?.value?.hover, bounds: hovered?.value?.bounds, barBounds: hovered?.value?.barBounds, shown: hovered?.header?.shown })}`)
  if (hovered?.ok !== true || hovered.header?.shown?.['window-button'] !== true || hovered.header.shown.more !== true) {
    return `wm: with the hook point in the window, the header does not show the window button and the more button: ${JSON.stringify({ value: hovered?.value, shown: hovered?.header?.shown })}`
  }
  const { bounds, barBounds } = hovered.value
  const headerRect = { x: 0, y: 0, width: bounds.width, height: WM_HEADER_HEIGHT }
  if (!sameRect(barBounds, headerRect)) return `wm: on hover, the header view is not the top ${String(WM_HEADER_HEIGHT)} points of the window: ${JSON.stringify({ barBounds, window: bounds })}`
  await saveWmShot('hover.png', hovered.shot)
  const menu = await wmMain(deadline, `
    const failed = await openMenu()
    if (failed !== undefined) return { failed }
    await sleep(200)
    const items = JSON.parse(await contents.executeJavaScript('JSON.stringify([...document.querySelectorAll("[data-bar=menu] [role^=menuitem]")].map((item) => ({ name: item.dataset.bar, text: item.textContent.trim(), checked: item.getAttribute("aria-checked"), shown: item.getBoundingClientRect().width > 0 })))'))
    const box = await rect('menu')
    const value = read()
    const shot = await capture()
    hover({ x: -100000, y: -100000 })
    const closed = await until((wm) => !wm.menu && !wm.hover, 3000)
    return { value, items, box, shot, closed: closed.ok, after: closed.value.barBounds }`)
  if (menu?.failed !== undefined) return `wm: ${String(menu.failed)}`
  note(`wm menu: ${JSON.stringify({ menu: menu?.value?.menu, barBounds: menu?.value?.barBounds, box: menu?.box, items: menu?.items, closed: menu?.closed, after: menu?.after })}`)
  const open = menu?.value?.barBounds
  if (menu?.value?.menu !== true || open?.x !== 0 || open.y !== 0 || open.width !== bounds.width || open.height <= WM_HEADER_HEIGHT || open.height > bounds.height) {
    return `wm: the open menu does not grow the view down under the header inside the window: ${JSON.stringify({ open, window: bounds })}`
  }
  const box = menu.box
  if (!isRect(box) || box.y < WM_HEADER_HEIGHT || Math.abs(box.x + box.width - (bounds.width - 4)) > 0.5) return `wm: the menu is not under the header at the right edge of the window: ${JSON.stringify({ box, window: bounds })}`
  const items = JSON.stringify(menu.items.map((item) => [item.name, item.text, item.checked, item.shown]))
  const want = JSON.stringify([['layer', 'Show on All Desktops', 'true', true], ['reset', 'Reset Position', null, true], ['minimise', 'Minimise', null, true], ['close', 'Close', null, true]])
  if (items !== want) return `wm: the menu of the header does not show only Show on All Desktops, Reset Position, Minimise, and Close: ${items}`
  if (menu.closed !== true || !sameRect(menu.after, headerRect)) return `wm: the menu did not close when the hook point left the window: ${JSON.stringify(menu.after)}`
  await saveWmShot('menu.png', menu.shot)
  // A right click on the drag area opens the same menu, as the more button does, and starts no drag.
  const right = await wmMain(deadline, `
    const area = await onHeader()
    if (typeof area === 'string') return { failed: area }
    const { local } = area
    input([{ type: 'mouseMove', ...local }, { type: 'mouseDown', ...local, button: 'right', clickCount: 1 }, { type: 'mouseUp', ...local, button: 'right', clickCount: 1 }])
    const opened = await until((wm) => wm.menu, 3000)
    const dragged = read().dragging
    key('Escape')
    const closed = await until((wm) => !wm.menu, 3000)
    hover({ x: -100000, y: -100000 })
    await sleep(300)
    return { opened: opened.ok, dragged, closed: closed.ok, host: read().host, pending: read().pending }`)
  note(`wm right click: ${JSON.stringify(right)}`)
  if (right?.failed !== undefined) return `wm: ${String(right.failed)}`
  if (right?.opened !== true || right.dragged !== false || right.closed !== true || right.pending !== null || right.host?.position !== null) {
    return `wm: a right click on the header did not open the menu, or it started a drag or stored a choice: ${JSON.stringify(right)}`
  }
  return await checkWmMenuCloses(deadline) ?? await checkWmAgentMarks(deadline)
}

/**
 * window_manager.pill (escape_and_view_press_not_checked), kept for the header: the menu closes on Escape (a key event
 * of webContents.sendInputEvent to the header view), on a press in the clear part of the grown view left of the menu,
 * and on a press on the page (a mouse event to the page view). No choice reaches the Host.
 */
async function checkWmMenuCloses(deadline) {
  const closes = await wmMain(deadline, `
    const before = read().host
    const steps = []
    for (const how of ['escape', 'view', 'page']) {
      const failed = await openMenu()
      if (failed !== undefined) return { failed }
      if (how === 'escape') key('Escape')
      else if (how === 'view') {
        const at = { x: 8, y: HEADER + 20 }
        input([{ type: 'mouseMove', ...at }, { type: 'mouseDown', ...at, button: 'left', clickCount: 1 }, { type: 'mouseUp', ...at, button: 'left', clickCount: 1 }])
      } else {
        const at = { x: 10, y: read().pageBounds.height - 10 }
        pageContents.sendInputEvent({ type: 'mouseDown', ...at, button: 'left', clickCount: 1 })
        pageContents.sendInputEvent({ type: 'mouseUp', ...at, button: 'left', clickCount: 1 })
      }
      const closed = await until((wm) => !wm.menu, 3000)
      steps.push({ how, closed: closed.ok, barBounds: closed.value.barBounds })
    }
    await sleep(300)
    hover({ x: -100000, y: -100000 })
    return { steps, before, after: read().host, pending: read().pending }`)
  note(`wm menu closes: ${JSON.stringify(closes)}`)
  if (closes?.failed !== undefined) return `wm: ${String(closes.failed)}`
  const open = closes?.steps?.find((step) => !step.closed)
  if (closes?.steps?.length !== 3 || open !== undefined) return `wm: the menu of the header did not close on ${String(open?.how ?? 'each way')}: ${JSON.stringify(closes)}`
  if (JSON.stringify(closes.before) !== JSON.stringify(closes.after) || closes.pending !== null) return `wm: a close of the menu with no choice changed the window data: ${JSON.stringify(closes)}`
  return undefined
}

/**
 * window_manager.header (check_marks_not_checked_after_change): the check mark of the menu and the all-desktops mark
 * follow a change of an agent. window_set over MCP sets the layer normal and the lock, and then the menu shows Show on
 * All Desktops with no check mark, and the all-desktops mark hides. The header has no lock control, so the menu has no
 * Lock Position and the header no pin mark, also while the window is locked. A second window_set puts back the layer
 * top and no lock, and the mark follows. The values of an agent are not
 * operator choices, so chosen stays empty for the next steps.
 */
async function checkWmAgentMarks(deadline) {
  const call = await mcpClient(deadline)
  const tool = async (args) => {
    const result = await call('tools/call', { name: 'window_set', arguments: { slug: 'sample', ...args } })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const steps = []
  for (const [args, want] of [[{ layer: 'normal', locked: true }, { layer: 'false' }], [{ layer: 'top', locked: false }, { layer: 'true' }]]) {
    const set = await tool(args)
    if (set.isError) return `wm: window_set ${JSON.stringify(args)} failed: ${JSON.stringify(set.body)}`
    const read = await wmMain(deadline, `
      const framed = await until((wm) => wm.host?.layer === ${JSON.stringify(args.layer)} && wm.host?.locked === ${String(args.locked)} && wm.top === ${String(args.layer === 'top')} && wm.movable === ${String(!args.locked)}, 5000)
      if (!framed.ok) return { failed: 'the frame of window_set did not reach the window', value: framed.value.host }
      return marks()`)
    steps.push({ args, want, read })
    if (read?.failed !== undefined) return `wm: ${String(read.failed)}: ${JSON.stringify(read)}`
    if (read?.layer !== want.layer || read.closed !== true) {
      return `wm: after window_set ${JSON.stringify(args)}, the menu does not show Show on All Desktops ${want.layer === 'true' ? 'with' : 'without'} a check mark: ${JSON.stringify(read)}`
    }
    if (read.lock !== null || read.lockMark !== false) {
      return `wm: after window_set ${JSON.stringify(args)}, the menu shows Lock Position or the header shows a pin mark: ${JSON.stringify(read)}`
    }
    if (read.layerMark !== (want.layer === 'true')) {
      return `wm: after window_set ${JSON.stringify(args)}, the header does not show the all-desktops mark ${want.layer === 'true' ? 'on' : 'off'}: ${JSON.stringify(read)}`
    }
  }
  note(`wm agent marks: ${JSON.stringify(steps)}`)
  return undefined
}

/** True for a rect of a control: an object with x, y, width, and height. */
function isRect(value) {
  return typeof value === 'object' && value !== null
}

/** True when two rects of a control are the same, to half a point. */
function sameRect(a, b) {
  return isRect(a) && isRect(b) && ['x', 'y', 'width', 'height'].every((key) => Math.abs(a[key] - b[key]) < 0.5)
}

/**
 * window_manager.header (small window): a window too small for the menu in the window opens the same items as a
 * native menu, which macOS draws outside the window. The check makes the page of sample 80 by 80, then 200 by 120: the
 * window is the header higher. At each size, the hook point goes on the more button, as the mouse of the operator
 * before a click. A click of the more button then opens the native menu with Show on All Desktops (a check mark), Reset
 * Position, Minimise, and Close, each enabled, and no Lock Position. The view stays the header. A script can not drive
 * the mouse in a native menu, so the check closes it with closePopup and runs each item with its click function, as a
 * choice does: Show on All Desktops makes isAlwaysOnTop() false, then true again. Reset Position moves the window from a stored position to the default position, and
 * the record has no position. Minimise makes the window a chip, and a click on the chip shows the window again. Close
 * hides the window, the record of the host has shown false, and the action show of main shows it again. At 80 by 80,
 * the check saves small-80.png: the window with the header. capturePage holds no native menu, and this Mac gives a
 * script no screen capture. Then the page gets its size of 320 by 300 back.
 */
async function checkWmSmallWindow(deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  for (const size of [{ width: 80, height: 80 }, { width: 200, height: 120 }]) {
    const tall = size.height + WM_HEADER_HEIGHT
    const opened = await wmMain(deadline, `
      setPage(${String(size.width)}, ${String(size.height)})
      const sized = await until((wm) => wm.bounds.width === ${String(size.width)} && wm.bounds.height === ${String(tall)}, 3000)
      if (!sized.ok) return { failed: 'the window did not take the size ${String(size.width)} by ${String(tall)}', value: sized.value.bounds }
      if (!(await hoverWindow()).ok) return { failed: 'the header does not show its controls in the small window' }
      await sleep(300)
      const shot = ${size.width === 80 ? 'await capture()' : 'null'}
      const failed = await onMore() ?? await press('more')
      if (failed !== undefined) return { failed }
      const popped = await until((wm) => wm.popup !== null, 3000)
      // The mouse goes onto the native menu: in the window, under the header.
      const { bounds } = read()
      hover({ x: bounds.x + 20, y: bounds.y + HEADER + 20 })
      await sleep(400)
      const open = read()
      return { ok: popped.ok, popup: open.popup, menu: open.menu, hover: open.hover, barBounds: open.barBounds, bounds: open.bounds, shot }`)
    note(`wm small ${String(size.width)}x${String(size.height)} more: ${JSON.stringify({ ...opened, shot: opened?.shot === null ? null : 'taken' })}`)
    if (opened?.failed !== undefined) return `wm: ${String(opened.failed)}: ${JSON.stringify(opened.value ?? null)}`
    if (opened?.shot) await saveWmShot('small-80.png', opened.shot)
    const headerRect = { x: 0, y: 0, width: size.width, height: WM_HEADER_HEIGHT }
    const items = JSON.stringify((opened?.popup ?? []).map((item) => [item.label || item.type, item.checked, item.enabled, item.visible]))
    const want = JSON.stringify([
      ['Show on All Desktops', true, true, true], ['separator', false, true, true], ['Reset Position', false, true, true], ['separator', false, true, true],
      ['Minimise', false, true, true], ['Close', false, true, true],
    ])
    const closeAndRestore = () => wmMain(deadline, 'for (let i = 0; i < 20 && barEntry()?.popup !== undefined; i += 1) { barEntry().popup.closePopup(window); await sleep(250) } setPage(320, 300); return true').catch(() => undefined)
    if (opened?.ok !== true || items !== want || opened.menu !== false) {
      await closeAndRestore()
      return `wm: at ${String(size.width)} by ${String(size.height)}, the more button did not open the native menu with only Show on All Desktops, Reset Position, Minimise, and Close: ${JSON.stringify({ items, menu: opened?.menu })}`
    }
    if (!sameRect(opened.barBounds, headerRect) || opened.hover !== true) {
      await closeAndRestore()
      return `wm: at ${String(size.width)} by ${String(size.height)}, the header view is not the header with its controls while the native menu is open: ${JSON.stringify({ barBounds: opened.barBounds, hover: opened.hover, headerRect })}`
    }
    const chosen = await wmMain(deadline, `
      const steps = []
      const choose = async (label) => {
        const menu = barEntry()?.popup
        if (menu === undefined) {
          const failed = await onMore() ?? await press('more')
          if (failed !== undefined) return failed
          if (!(await until((wm) => wm.popup !== null, 3000)).ok) return 'the more button did not open the native menu'
        }
        const open = barEntry().popup
        const item = open.items.find((candidate) => candidate.label === label)
        // macOS shows the menu in a later task: a close before it shows does nothing. Close it until it is gone.
        for (const end = Date.now() + 5000; barEntry()?.popup !== undefined && Date.now() < end; await sleep(250)) open.closePopup(window)
        if (barEntry()?.popup !== undefined) return 'the native menu did not close'
        item.click()
        return undefined
      }
      for (const [label, test] of [['Show on All Desktops', (wm) => !wm.top && wm.host?.layer === 'normal'], ['Show on All Desktops', (wm) => wm.top && wm.host?.layer === 'top']]) {
        const failed = await choose(label)
        if (failed !== undefined) return { failed, steps }
        const done = await until((wm) => test(wm) && wm.pending === null, 5000)
        steps.push({ label, ok: done.ok, top: done.value.top, movable: done.value.movable, host: done.value.host })
      }
      // Reset Position: a stored position first, then the item puts the window home.
      const home = read().home
      const placed = await post({ x: home.x + 30, y: home.y + 20 })
      const stored = await until((wm) => wm.host?.position?.x === home.x + 30 && wm.bounds.x === home.x + 30 && wm.pending === null, 5000)
      const reset = await choose('Reset Position')
      if (reset !== undefined) return { failed: reset, steps }
      const homed = await until((wm) => wm.host?.position === null && wm.pending === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
      steps.push({ label: 'Reset Position', ok: placed.status === 200 && stored.ok && homed.ok, bounds: homed.value.bounds, host: homed.value.host?.position })
      const minimise = await choose('Minimise')
      if (minimise !== undefined) return { failed: minimise, steps }
      const chipped = await until((wm) => !wm.visible && wm.chip?.shown === true && wm.host?.minimised === true && wm.pending === null, 5000)
      const opened = chipped.ok ? await pressChip({ x: 0, y: 0 }) : 'no chip'
      const back = await until((wm) => wm.visible && wm.chip === null && wm.host?.minimised === false && wm.pending === null, 5000)
      steps.push({ label: 'Minimise', ok: chipped.ok && back.ok, chip: chipped.value.chip, opened, visible: back.value.visible })
      if (!(await hoverWindow()).ok) return { failed: 'the header does not show its controls in the small window after the chip', steps }
      const failed = await choose('Close')
      if (failed !== undefined) return { failed, steps }
      const hidden = await until((wm) => !wm.visible && wm.pending === null, 5000)
      steps.push({ label: 'Close', ok: hidden.ok, visible: hidden.value.visible })
      hover({ x: -100000, y: -100000 })
      return { steps }`)
    note(`wm small ${String(size.width)}x${String(size.height)} items: ${JSON.stringify(chosen)}`)
    const record = await hostWidgets(deadline, "async (widgets) => (await widgets.call('main', 'widgets', {}, { caller: 'smoke-wm' })).result?.widgets?.find((row) => row.slug === 'sample')?.windowData ?? null", [])
    const back = await mainWindowAction('show', 'sample', deadline)
    const shown = await waitWindowShown('sample', true, soon())
    const restored = await wmMain(deadline, `setPage(320, 300); return until((wm) => wm.bounds.width === 320 && wm.bounds.height === ${String(300 + WM_HEADER_HEIGHT)} && wm.visible, 5000)`)
    if (chosen?.failed !== undefined) return `wm: at ${String(size.width)} by ${String(size.height)}: ${String(chosen.failed)}: ${JSON.stringify(chosen.steps)}`
    const wrong = chosen?.steps?.find((step) => !step.ok)
    if (chosen?.steps?.length !== 5 || wrong !== undefined) return `wm: at ${String(size.width)} by ${String(size.height)}, the item ${String(wrong?.label)} of the native menu did not work: ${JSON.stringify(chosen)}`
    if (record?.shown !== false) return `wm: at ${String(size.width)} by ${String(size.height)}, Close in the native menu did not write shown false: ${JSON.stringify(record)}`
    if (back?.ok !== true || shown !== true || restored?.ok !== true) return `wm: the window of sample did not come back with a page of 320 by 300 after the native menu: ${JSON.stringify({ back, shown, restored: restored?.value?.bounds })}`
  }
  return undefined
}

/**
 * window_manager.header (window button, click wait, double click on the header). The double click comes first: when
 * the window button acts at once on the first click, the double click makes the chip, and this step fails first.
 * - A double click of the window button (two clicks 120 ms apart, inside the click wait) hides the window, and the
 *   record of the host has shown false. The window never becomes a chip: for 1 s after the clicks, Electron main has no
 *   chip and no minimised choice. The action show of main shows the window again.
 * - A single click of the window button does nothing during the click wait of 300 ms: 150 ms after the click, the
 *   window still shows and has no chip. Then the window becomes the chip, and the record has minimised true. A click on
 *   the chip shows the window again.
 * - A double click on the drag area of the header makes the chip, and the record has minimised true. A click on the
 *   chip shows the window again.
 */
async function checkWmWindowButton(deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const recordOf = () => hostWidgets(deadline, "async (widgets) => (await widgets.call('main', 'widgets', {}, { caller: 'smoke-wm' })).result?.widgets?.find((row) => row.slug === 'sample')?.windowData ?? null", [])
  const unchip = () => wmMain(deadline, `
    if (read().chip === null) return { ok: true }
    const pressed = await pressChip({ x: 0, y: 0 })
    if (typeof pressed === 'string') return { failed: pressed }
    hover({ x: -100000, y: -100000 })
    return until((wm) => wm.visible && wm.chip === null && wm.host?.minimised === false && wm.pending === null, 5000)`)

  const double = await wmMain(deadline, `
    const failed = await clicks('window-button', 2, 120)
    if (failed !== undefined) return { failed }
    hover({ x: -100000, y: -100000 })
    let chip = false
    let minimised = false
    for (const end = Date.now() + 1000; Date.now() < end; await sleep(25)) {
      const wm = read()
      if (wm.chip !== null) chip = true
      if (wm.minimised || wm.pending?.minimised === true) minimised = true
    }
    const hidden = await until((wm) => !wm.visible && wm.pending === null, 5000)
    return { chip, minimised, ok: hidden.ok, visible: hidden.value.visible, host: hidden.value.host }`)
  const doubleRecord = await recordOf()
  note(`wm window button double click: ${JSON.stringify({ double, record: doubleRecord })}`)
  if (double?.failed !== undefined) return `wm: ${String(double.failed)}`
  const doubleProblems = []
  if (double?.chip !== false || double.minimised !== false) doubleProblems.push(`the window became a chip: ${JSON.stringify(double)}`)
  if (double?.ok !== true || double.visible !== false || doubleRecord?.shown !== false) doubleProblems.push(`it did not hide the window with shown false in the record: ${JSON.stringify({ double, record: doubleRecord })}`)
  const unchipped = await unchip()
  const back = await mainWindowAction('show', 'sample', deadline)
  const shown = await waitWindowShown('sample', true, soon())
  if (doubleProblems.length > 0) return `wm: a double click of the window button: ${doubleProblems.join('; ')}`
  if (unchipped?.ok !== true || back?.ok !== true || shown !== true) return `wm: the action show of main did not show the window again after the double click: ${JSON.stringify({ unchipped, back, shown })}`

  const single = await wmMain(deadline, `
    const failed = await clicks('window-button', 1, 0)
    if (failed !== undefined) return { failed }
    await sleep(150)
    const early = read()
    hover({ x: -100000, y: -100000 })
    const chipped = await until((wm) => !wm.visible && wm.chip?.shown === true && wm.host?.minimised === true && wm.pending === null, 5000)
    return { early: { visible: early.visible, chip: early.chip !== null, minimised: early.minimised }, ok: chipped.ok, chip: chipped.value.chip }`)
  const singleRecord = await recordOf()
  note(`wm window button single click: ${JSON.stringify({ single, record: singleRecord })}`)
  if (single?.failed !== undefined) return `wm: ${String(single.failed)}`
  const problems = []
  if (single?.early?.visible !== true || single.early.chip !== false || single.early.minimised !== false) problems.push(`a single click of the window button acted before the click wait of 300 ms ended: ${JSON.stringify(single?.early)}`)
  if (single?.ok !== true || singleRecord?.minimised !== true) problems.push(`a single click of the window button did not make the chip with minimised true in the record: ${JSON.stringify({ single, record: singleRecord })}`)
  const reopened = await unchip()
  if (reopened?.ok !== true) return `wm: a click on the chip did not show the window again after a single click of the window button: ${JSON.stringify({ problems, reopened })}`
  if (problems.length > 0) return `wm: ${problems.join('; ')}`

  const area = await wmMain(deadline, `
    const at = await onHeader()
    if (typeof at === 'string') return { failed: at }
    const { local } = at
    input([
      { type: 'mouseMove', ...local },
      { type: 'mouseDown', ...local, button: 'left', clickCount: 1 }, { type: 'mouseUp', ...local, button: 'left', clickCount: 1 },
      { type: 'mouseDown', ...local, button: 'left', clickCount: 2 }, { type: 'mouseUp', ...local, button: 'left', clickCount: 2 },
    ])
    hover({ x: -100000, y: -100000 })
    const chipped = await until((wm) => !wm.visible && wm.chip?.shown === true && wm.host?.minimised === true && wm.pending === null, 5000)
    return { ok: chipped.ok, chip: chipped.value.chip, host: chipped.value.host }`)
  const areaRecord = await recordOf()
  note(`wm header double click: ${JSON.stringify({ area, record: areaRecord })}`)
  const areaOpened = await unchip()
  if (area?.failed !== undefined) return `wm: ${String(area.failed)}`
  if (area?.ok !== true || areaRecord?.minimised !== true) return `wm: a double click on the drag area of the header did not make the chip with minimised true in the record: ${JSON.stringify({ area, record: areaRecord })}`
  if (areaOpened?.ok !== true) return `wm: a click on the chip did not show the window again after a double click on the header: ${JSON.stringify(areaOpened)}`
  return undefined
}

/**
 * window_manager.header (state mark): the header has no lock control. While the lock of the panel (the action setLock of
 * main) is on, the window can not move, the header shows no pin mark, and the menu has no Lock Position. A click on the
 * all-desktops mark makes isAlwaysOnTop() and isVisibleOnAllWorkspaces() false and hides the mark, and Show on All
 * Desktops in the menu makes both true and shows the mark again. The Host gets each choice, and no mark click moves the
 * window.
 */
async function checkWmMarks(deadline) {
  if (!(await panelLock(true, deadline))) return 'wm: the action setLock of main did not lock the window of sample'
  const locked = await wmMain(deadline, `
    const done = await until((wm) => !wm.movable && wm.host?.locked === true && wm.pending === null, 5000)
    if (!(await hoverWindow()).ok) return { failed: 'the header does not show its controls with the hook point in the window' }
    await sleep(300)
    const { shown, lockParts } = await header()
    const menu = await marks()
    hover({ x: -100000, y: -100000 })
    return { ok: done.ok, shown, lockParts, menu }`)
  const unlocked = await panelLock(false, deadline)
  note(`wm panel lock marks: ${JSON.stringify({ locked, unlocked })}`)
  if (locked?.failed !== undefined) return `wm: ${String(locked.failed)}`
  if (locked?.ok !== true) return `wm: the lock of the panel did not make isMovable() false: ${JSON.stringify(locked)}`
  if (locked.lockParts !== 0 || locked.menu?.lock !== null || locked.menu.lockMark !== false || locked.menu.closed !== true) {
    return `wm: the header of a window that the panel locked shows a pin mark or Lock Position: ${JSON.stringify(locked)}`
  }
  if (!unlocked) return 'wm: the action setLock of main did not unlock the window of sample'
  const result = await wmMain(deadline, `
    if (!(await until((wm) => wm.movable && wm.host?.locked === false && wm.pending === null, 5000)).ok) {
      return { failed: 'the unlock of the panel did not make isMovable() true again', steps: [] }
    }
    const steps = []
    const step = async (name, test) => {
      const before = read().bounds
      const failed = await click(name)
      if (failed !== undefined) return failed
      const done = await until((wm) => test(wm) && wm.pending === null && !wm.menu, 5000)
      await sleep(300)
      const shown = (await header()).shown
      const after = read().bounds
      steps.push({
        name, ok: done.ok, top: done.value.top, allSpaces: done.value.allSpaces, host: { layer: done.value.host?.layer },
        layerMark: shown['layer-mark'], kept: after.x === before.x && after.y === before.y,
      })
      return undefined
    }
    const failed = await step('layer-mark', (wm) => !wm.top && !wm.allSpaces && wm.host?.layer === 'normal')
      ?? await step('layer', (wm) => wm.top && wm.allSpaces && wm.host?.layer === 'top')
    hover({ x: -100000, y: -100000 })
    return { failed, steps }`)
  note(`wm marks: ${JSON.stringify(result)}`)
  if (result?.failed !== undefined) return `wm: ${String(result.failed)}: ${JSON.stringify(result.steps)}`
  const want = { 'layer-mark': false, layer: true }
  const wrong = result?.steps?.find((step) => !step.ok || !step.kept || step.layerMark !== want[step.name])
  if (result?.steps?.length !== 2 || wrong !== undefined) {
    return `wm: after a click of ${String(wrong?.name ?? 'the mark and the item')}, the window, the Host, or the mark of the header are wrong: ${JSON.stringify(wrong ?? result)}`
  }
  return undefined
}

/**
 * window_manager.header: Close in the menu hides the window. It is the Hide of the panel (main_widget.window_state): the
 * record of the host has shown false, and after Turn off and Turn on the new window of sample stays hidden. Then the
 * action show of main shows the window again. The check gathers each finding, so a failed run names each one.
 */
async function checkWmClose(deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const closed = await wmMain(deadline, `
    const failed = await click('close')
    if (failed !== undefined) return { failed }
    const hidden = await until((wm) => !wm.visible && !wm.menu && wm.pending === null, 5000)
    return { ok: hidden.ok, visible: hidden.value.visible, menu: hidden.value.menu, pending: hidden.value.pending }`)
  note(`wm close: ${JSON.stringify(closed)}`)
  if (closed?.failed !== undefined) return `wm: ${String(closed.failed)}`
  const problems = []
  if (closed?.visible !== false) problems.push(`Close did not hide the window: ${JSON.stringify(closed)}`)
  const record = await hostWidgets(deadline, "async (widgets) => (await widgets.call('main', 'widgets', {}, { caller: 'smoke-wm' })).result?.widgets?.find((row) => row.slug === 'sample')?.windowData ?? null", [])
  note(`wm record after Close: ${JSON.stringify(record)}`)
  if (record?.shown !== false) problems.push(`the record of the host does not have shown false: ${JSON.stringify(record)}`)
  for (const enabled of [false, true]) {
    const turned = await setSample(enabled, deadline)
    if (turned !== undefined) return `wm: ${turned}`
  }
  let fresh = null
  for (const until = soon(); Date.now() < until && fresh === null; await delay(200)) fresh = await windowShown('sample', deadline)
  await delay(3000)
  const later = await windowShown('sample', deadline)
  note(`wm after Close, Turn off, and Turn on: sample shown=${String(fresh)} 3 s later=${String(later)}`)
  if (fresh !== false || later !== false) problems.push(`after Turn off and Turn on, the new window of sample is not hidden (${String(fresh)}, then ${String(later)})`)
  const back = await mainWindowAction('show', 'sample', deadline)
  const shown = await waitWindowShown('sample', true, soon())
  if (back?.ok !== true || shown !== true) problems.push(`the action show of main did not show the window again: ${JSON.stringify({ back, shown })}`)
  return problems.length === 0 ? undefined : `wm: Close in the menu of the header: ${problems.join('; ')}`
}

/**
 * window_manager.pill: Minimise makes the window of sample a chip, and a click on the chip opens the window again. The
 * check gathers each finding of a step, so a failed run names each one.
 * - Minimise in the menu hides the window. The record of the host has minimised true. The chip shows at the place of the
 *   window, in its own renderer, with the title Sample and the count of sample, the key of its window.chip. The check
 *   saves chip.png. A script in the page of sample finds no chip element.
 * - A state write of sample (an add) changes the value of the chip.
 * - A drag on the chip moves the chip by the move of the hook point. The window stays hidden and keeps its place.
 * - A click on the chip closes it and shows the window at its last size and place, and the record has minimised false.
 * - After Minimise, Turn off, and Turn on, the new window of sample is still a chip with the count. A click opens it.
 */
async function checkWmChip(deadline) {
  const soon = () => Math.min(deadline, Date.now() + 30_000)
  const countOf = async () => (await hostWidgets(deadline, "async (widgets) => widgets.get('sample')", []))?.data?.count
  const recordOf = () => hostWidgets(deadline, "async (widgets) => (await widgets.call('main', 'widgets', {}, { caller: 'smoke-wm' })).result?.widgets?.find((row) => row.slug === 'sample')?.windowData ?? null", [])
  const count = await countOf()
  const minimised = await wmMain(deadline, `
    const before = read()
    if (!before.visible || before.chip !== null || before.minimised) return { failed: 'the window of sample does not show as a window before Minimise', before }
    const failed = await click('minimise')
    if (failed !== undefined) return { failed }
    hover({ x: -100000, y: -100000 })
    const chipped = await until((wm) => !wm.visible && wm.chip?.shown === true && wm.chip.loaded && wm.pending === null && wm.host?.minimised === true, 5000)
    await sleep(300)
    return { before: before.bounds, ok: chipped.ok, value: chipped.value, text: await chipText(), shot: await captureChip() }`)
  note(`wm chip: ${JSON.stringify({ ...minimised, shot: minimised?.shot ? 'taken' : null })}`)
  if (minimised?.failed !== undefined) return `wm chip: ${String(minimised.failed)}: ${JSON.stringify(minimised.before ?? null)}`
  const problems = []
  const chip = minimised?.value?.chip
  if (minimised?.ok !== true) problems.push(`Minimise did not hide the window and show its chip, or the host does not have minimised true: ${JSON.stringify(minimised?.value)}`)
  if (chip?.bounds?.x !== minimised?.before?.x || chip?.bounds?.y !== minimised?.before?.y) problems.push(`the chip is not at the place of the window: ${JSON.stringify({ chip: chip?.bounds, window: minimised?.before })}`)
  if (chip?.ownRenderer !== true) problems.push('the chip shares the renderer of the page')
  if (minimised?.text?.title !== 'Sample' || minimised.text.value !== String(count)) problems.push(`the chip does not show the title Sample and the count ${String(count)}: ${JSON.stringify(minimised?.text)}`)
  if (minimised?.shot) {
    await saveWmShot('chip.png', minimised.shot, WM_CHIP_SHOTS)
  } else problems.push('the check could not capture the chip')
  const record = await recordOf()
  note(`wm chip record: ${JSON.stringify(record)}`)
  if (record?.minimised !== true || !record.chosen?.includes('minimised')) problems.push(`the record of the host does not have minimised true with its choice: ${JSON.stringify(record)}`)
  const page = await findWidgetPage('sample', Math.min(deadline, Date.now() + 15_000))
  const reach = page === undefined ? null : JSON.parse(String(await evaluate(page.webSocketDebuggerUrl, "JSON.stringify({ chip: document.querySelector('[data-berberine-chip], [data-bar]') !== null })", deadline)))
  if (reach?.chip !== false) problems.push(`a script in the page of sample finds a chip element, or the page is gone: ${JSON.stringify(reach)}`)
  // The spec gives no answer of widget_screenshot for a minimised window. The note records the answer, and the check
  // does not judge it.
  const call = await mcpClient(deadline)
  const shot = await call('tools/call', { name: 'widget_screenshot', arguments: { slug: 'sample' } })
  note(`wm chip screenshot while minimised: ${JSON.stringify({ isError: shot?.isError === true, image: shot?.content?.some((item) => item?.type === 'image') === true, error: shot?.structuredContent?.error ?? null })}`)
  if (problems.length > 0) return `wm chip: ${problems.join('; ')}`

  // The live value: a state write of sample changes the chip text.
  const added = await hostWidgets(deadline, "async (widgets) => (await widgets.call('sample', 'add', { by: 1 }, { caller: 'smoke-wm' })).rev", [])
  const live = await wmMain(deadline, `
    let text = null
    for (const end = Date.now() + 5000; Date.now() < end; await sleep(100)) {
      text = await chipText()
      if (text?.value === ${JSON.stringify(String(count + 1))}) return { ok: true, text, chip: read().chip }
    }
    return { ok: false, text, chip: read().chip }`)
  note(`wm chip live: ${JSON.stringify({ added, live })}`)
  if (live?.ok !== true) problems.push(`after an add of sample, the chip does not show ${String(count + 1)}: ${JSON.stringify(live?.text)}`)

  // A drag moves the chip, stores its place as an operator choice, and does not move the window.
  const dragged = await wmMain(deadline, `
    const moved = await pressChip({ x: 70, y: 40 })
    if (typeof moved === 'string') return { failed: moved }
    hover({ x: -100000, y: -100000 })
    const stored = await until((wm) => wm.pending === null && wm.host?.chipPosition?.x === moved.after?.x && wm.host?.chipPosition?.y === moved.after?.y, 5000)
    const after = stored.value
    return { moved, stored: stored.ok, window: after.bounds, visible: after.visible, minimised: after.host?.minimised, chipPosition: after.host?.chipPosition, pending: after.pending }`)
  const draggedRecord = await recordOf()
  note(`wm chip drag: ${JSON.stringify({ dragged, record: draggedRecord })}`)
  if (dragged?.failed !== undefined) return `wm chip: ${String(dragged.failed)}`
  const { moved } = dragged ?? {}
  const draggedPlace = moved?.after === undefined || moved.after === null ? undefined : { x: moved.after.x, y: moved.after.y }
  if (moved?.started !== true || moved.ended !== true || moved.after?.x !== moved.before.x + 70 || moved.after?.y !== moved.before.y + 40) problems.push(`a drag on the chip did not move it by 70, 40: ${JSON.stringify(moved)}`)
  if (dragged?.stored !== true || draggedRecord?.chipX !== draggedPlace?.x || draggedRecord?.chipY !== draggedPlace?.y || !draggedRecord.chosen?.includes('chipX') || !draggedRecord.chosen?.includes('chipY')) {
    problems.push(`a drag on the chip did not store its place as an operator choice: ${JSON.stringify({ dragged, record: draggedRecord })}`)
  }
  if (dragged?.visible !== false || dragged.minimised !== true || dragged.window?.x !== minimised.before.x || dragged.window?.y !== minimised.before.y) problems.push(`a drag on the chip showed or moved the window: ${JSON.stringify(dragged)}`)

  // A click on the chip opens the window at its last size and place.
  const opened = await wmMain(deadline, `
    const pressed = await pressChip({ x: 0, y: 0 })
    if (typeof pressed === 'string') return { failed: pressed }
    hover({ x: -100000, y: -100000 })
    const back = await until((wm) => wm.visible && wm.chip === null && wm.pending === null && wm.host?.minimised === false, 5000)
    await sleep(300)
    return { pressed, ok: back.ok, bounds: read().bounds, chip: read().chip, host: read().host }`)
  note(`wm chip click: ${JSON.stringify(opened)}`)
  if (opened?.failed !== undefined) return `wm chip: ${String(opened.failed)}`
  const before = minimised.before
  if (opened?.ok !== true) problems.push(`a click on the chip did not show the window and close the chip, or the host does not have minimised false: ${JSON.stringify(opened)}`)
  if (opened?.bounds?.width !== before.width || opened.bounds.height !== before.height) problems.push(`a click on the chip opened the window at ${String(opened?.bounds?.width)} by ${String(opened?.bounds?.height)}, not at its last size ${String(before.width)} by ${String(before.height)}`)
  if (opened?.bounds?.x !== before.x || opened.bounds.y !== before.y) problems.push(`a click on the chip opened the window at ${JSON.stringify(opened?.bounds)}, not at its last place ${JSON.stringify(before)}`)
  if (problems.length > 0) return `wm chip: ${problems.join('; ')}`

  // After the next Minimise, and after Turn off and Turn on, the chip opens at its dragged place.
  const again = await wmMain(deadline, `
    const failed = await click('minimise')
    if (failed !== undefined) return { failed }
    hover({ x: -100000, y: -100000 })
    return until((wm) => !wm.visible && wm.chip?.shown === true && wm.pending === null && wm.host?.minimised === true, 5000)`)
  if (again?.failed !== undefined || again?.ok !== true) return `wm chip: Minimise before Turn off did not make a chip: ${JSON.stringify(again)}`
  if (again.value?.chip?.bounds?.x !== draggedPlace?.x || again.value?.chip?.bounds?.y !== draggedPlace?.y) {
    problems.push(`at the next Minimise, the chip did not keep its dragged place ${JSON.stringify(draggedPlace)}: ${JSON.stringify(again.value?.chip?.bounds)}`)
  }
  for (const enabled of [false, true]) {
    const turned = await setSample(enabled, deadline)
    if (turned !== undefined) return `wm chip: ${turned}`
  }
  let fresh
  for (const until = soon(); Date.now() < until; await delay(500)) {
    fresh = await wmMain(deadline, 'const value = await until((wm) => wm.loaded && wm.barLoaded && wm.chip?.shown === true && wm.chip.loaded, 5000); return { ...value, text: await chipText() }')
    if (fresh?.ok === true) break
  }
  await delay(1000)
  const later = await wmMain(deadline, 'return { value: read(), text: await chipText() }')
  note(`wm chip after Turn on: ${JSON.stringify({ fresh: fresh?.value, text: fresh?.text, later: later?.value, laterText: later?.text })}`)
  const countNow = await countOf()
  if (fresh?.ok !== true || later?.value?.visible !== false || later.value.chip?.shown !== true || later.value.host?.minimised !== true || later.text?.value !== String(countNow)) {
    problems.push(`after Minimise, Turn off, and Turn on, the new window of sample is not a chip with the count ${String(countNow)}: ${JSON.stringify({ fresh, later })}`)
  }
  if (later?.value?.chip?.bounds?.x !== draggedPlace?.x || later.value?.chip?.bounds?.y !== draggedPlace?.y) {
    problems.push(`after Turn off and Turn on, the chip did not keep its dragged place ${JSON.stringify(draggedPlace)}: ${JSON.stringify(later?.value?.chip?.bounds)}`)
  }
  const restored = await wmMain(deadline, `
    const pressed = await pressChip({ x: 0, y: 0 })
    if (typeof pressed === 'string') return { failed: pressed }
    hover({ x: -100000, y: -100000 })
    return until((wm) => wm.visible && wm.chip === null && wm.pending === null && wm.host?.minimised === false, 5000)`)
  if (restored?.failed !== undefined || restored?.ok !== true) problems.push(`a click on the chip after Turn on did not show the window: ${JSON.stringify(restored)}`)
  if (problems.length > 0) return `wm chip: ${problems.join('; ')}`
  return checkWmChipLongTitle(deadline)
}

/**
 * chip_width_cuts_title: a chip of a widget with a wide capital title shows the full title without an ellipsis cut, and
 * its window bounds hold the measured width of the chip.
 */
async function checkWmChipLongTitle(deadline) {
  const slug = 'wm-chip-long'
  const title = 'MMMMWWWWMMMMWWWW'
  const call = await mcpClient(deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const template = await tool('widget_template', { slug, title })
  const dir = join(temp, slug)
  for (const file of template.body?.files ?? []) {
    await mkdir(join(dir, file.path, '..'), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  let installed
  try {
    installed = await tool('widget_install', { dir })
    if (installed.isError || installed.body?.application !== 'applied') return `wm chip long title: the install of ${slug} failed: ${JSON.stringify(installed.body?.error ?? installed.body)}`
    const measured = await withWidgetWindows(deadline, `async function () {
      const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
      let entry
      for (const end = Date.now() + 20000; Date.now() < end; await sleep(100)) {
        entry = this.windows.get(${JSON.stringify(slug)})
        if (entry !== undefined && !entry.window.isDestroyed() && entry.window.isVisible() && entry.loaded === true) break
      }
      if (entry === undefined || entry.window.isDestroyed() || !entry.window.isVisible()) return { failed: 'the window of ' + ${JSON.stringify(slug)} + ' did not show' }
      this.minimiseChosen(${JSON.stringify(slug)}, true)
      const barEntry = () => [...this.bars.bars.values()].find((item) => item.view === entry.bar.view)
      let latest = null
      for (const end = Date.now() + 10000; Date.now() < end; await sleep(100)) {
        const chip = barEntry()?.chip
        if (chip === undefined || chip.window.isDestroyed() || !chip.window.isVisible() || chip.window.webContents.isLoading()) continue
        const bounds = chip.window.getBounds()
        const dom = JSON.parse(await chip.window.webContents.executeJavaScript('JSON.stringify((() => { const chipEl = document.querySelector("[data-bar=chip]"); const titleEl = document.querySelector("[data-bar=chip-title]"); const chipRect = chipEl?.getBoundingClientRect() ?? null; const titleRect = titleEl?.getBoundingClientRect() ?? null; return { title: titleEl?.textContent ?? null, chipRect, titleRect, titleClientWidth: titleEl?.clientWidth ?? 0, titleScrollWidth: titleEl?.scrollWidth ?? 0 } })())'))
        latest = { bounds, dom }
        if (dom.title === ${JSON.stringify(title)} && bounds.width > 150 && dom.titleScrollWidth <= dom.titleClientWidth && dom.chipRect !== null && dom.chipRect.x + dom.chipRect.width <= bounds.width + 0.5) {
          return { ok: true, ...latest }
        }
      }
      return { ok: false, ...(latest ?? { bounds: null, dom: null }) }
    }`)
    note(`wm chip long title: ${JSON.stringify(measured)}`)
    if (measured?.failed !== undefined) return `wm chip long title: ${String(measured.failed)}`
    const { bounds, dom } = measured ?? {}
    if (dom?.title !== title) return `wm chip long title: the chip did not show ${title}: ${JSON.stringify(measured)}`
    if (bounds?.height !== 28 || bounds.width <= 150 || bounds.width > 240) {
      return `wm chip long title: the chip bounds ${JSON.stringify(bounds)} do not match the measured width of ${title} (old guessed width was 138)`
    }
    if (dom.titleClientWidth <= 0 || dom.titleScrollWidth > dom.titleClientWidth || dom.chipRect === null || dom.chipRect.x < 0 || dom.chipRect.x + dom.chipRect.width > bounds.width + 0.5) {
      return `wm chip long title: the chip cut or clipped ${title}: ${JSON.stringify(measured)}`
    }
    return undefined
  } finally {
    if (installed !== undefined && !installed.isError) await tool('widget_remove', { slug }).catch(() => undefined)
  }
}

/**
 * Save one PNG of the window of sample for the operator (window_manager.header): the page view under the header view,
 * each at its bounds in the window. capturePage gives each view apart, so the check puts them together here. The
 * bitmaps are BGRA with premultiplied alpha, at the scale of the display.
 * @param name - the file name in `folder`.
 * @param shot - the result of `capture()` or `captureChip()` of {@link wmMain}: the content size and the layers, from
 *   the bottom one up.
 * @param folder - the folder of the file, {@link WM_HEADER_SHOTS} by default.
 */
async function saveWmShot(name, shot, folder = WM_HEADER_SHOTS) {
  const decode = (raw) => {
    const data = Buffer.from(raw.data, 'base64')
    const ratio = raw.dip.height / raw.dip.width
    for (const width of new Set([raw.size.width, Math.round(raw.dip.width * raw.scale), raw.dip.width])) {
      const height = data.length / 4 / width
      if (Number.isInteger(height) && Math.abs(height / width - ratio) < 0.05) return { data, width, height }
    }
    throw new Error(`wm: the capture of ${name} has no size that matches its bitmap: ${JSON.stringify({ bytes: data.length, dip: raw.dip, size: raw.size, scale: raw.scale })}`)
  }
  const scale = shot.layers[0]?.scale ?? 1
  const width = Math.round(shot.size.width * scale)
  const height = Math.round(shot.size.height * scale)
  const out = Buffer.alloc(width * height * 4)
  for (const layer of shot.layers) {
    const image = decode(layer)
    const left = Math.round(layer.bounds.x * scale)
    const top = Math.round(layer.bounds.y * scale)
    for (let y = 0; y < image.height; y += 1) {
      for (let x = 0; x < image.width; x += 1) {
        const tx = left + x
        const ty = top + y
        if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue
        const from = (y * image.width + x) * 4
        const to = (ty * width + tx) * 4
        const rest = 1 - image.data[from + 3] / 255
        for (let channel = 0; channel < 4; channel += 1) out[to + channel] = Math.min(255, Math.round(image.data[from + channel] + out[to + channel] * rest))
      }
    }
  }
  // The PNG rows: RGBA with straight alpha, each row after one filter byte 0 (none).
  const stride = width * 4 + 1
  const rows = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (y * width + x) * 4
      const to = y * stride + 1 + x * 4
      const alpha = out[from + 3]
      const straight = (value) => (alpha === 0 ? 0 : Math.min(255, Math.round(value * 255 / alpha)))
      rows[to] = straight(out[from + 2])
      rows[to + 1] = straight(out[from + 1])
      rows[to + 2] = straight(out[from])
      rows[to + 3] = alpha
    }
  }
  const chunk = (type, body) => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(body.length, 0)
    head.write(type, 4, 'ascii')
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0)
    return Buffer.concat([head, body, sum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
  await mkdir(folder, { recursive: true })
  const path = join(folder, name)
  writeFileSync(path, png)
  note(`wm screenshot=${path} ${String(width)}x${String(height)} layers=${String(shot.layers.length)}`)
  return path
}

/**
 * window_manager.open, a capture of a window behind other windows: a window of the level screen-saver covers the window
 * of sample, and widget_screenshot must give the image of the page, the same as with no cover. The note gives the
 * visibility state of the page under the cover, which tells whether Chromium took the window as covered.
 */
async function checkWmScreenshotBehind(deadline, shoot, clean, viewOf) {
  try {
    const cover = await wmMain(deadline, `
      const Window = window.constructor
      const { x, y, width, height } = window.getBounds()
      const cover = new Window({ x, y, width, height, frame: false, show: false, focusable: false, skipTaskbar: true, hasShadow: false, backgroundColor: '#ff00ff', webPreferences: { sandbox: true, contextIsolation: true } })
      this.__smokeCover = cover
      cover.setAlwaysOnTop(true, 'screen-saver')
      cover.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true })
      await cover.loadURL('data:text/html,<body style="margin:0;background:%23ff00ff"></body>')
      cover.showInactive()
      await sleep(1500)
      return { visible: cover.isVisible(), bounds: cover.getBounds(), sample: window.getBounds(), top: window.isAlwaysOnTop() }
    `)
    const view = await viewOf()
    const behind = await shoot('sample')
    const image = behind.image === undefined ? undefined : await decodePng(behind.image.data)
    const diff = image !== undefined && image.width === clean.width && image.height === clean.height ? pixelDiff(clean, image) : null
    note(`wm screenshot behind: ${JSON.stringify({ cover, visibility: view.visibility, error: behind.error, width: image?.width, height: image?.height, diff })}`)
    if (cover?.visible !== true || JSON.stringify(cover.bounds) !== JSON.stringify(cover.sample)) return `wm screenshot: the cover window does not cover the window of sample: ${JSON.stringify(cover)}`
    if (diff === null || diff > 0.01) return `wm screenshot: a window behind another window gave no image of its page: ${JSON.stringify({ error: behind.error, diff, visibility: view.visibility })}`
    return undefined
  } finally {
    await wmMain(deadline, 'this.__smokeCover?.destroy(); delete this.__smokeCover; return true').catch(() => undefined)
  }
}

/**
 * agent_write_drops_operator_drag: an agent write during a drag of the operator does not lose the drop. It runs first, so
 * no field of sample has an operator choice yet.
 * - A move with a drag area of the page: the check sets the mark of a `will-move`. A `window_set` of x and y over MCP
 *   then must not move the window. The drop of the operator (setPosition, which macOS reports with `moved`) is stored as
 *   an operator choice.
 * - A drag on the header: a `window_set` of the lock over MCP comes during the drag. The window still follows the
 *   drag, and the drop is stored.
 * - stale_move_mark_blocks_frames: a `will-move` with no `moved` does not hold a frame. An agent position moves the
 *   window, and after a second such `will-move`, a reset of the route puts the window home.
 * At the end, the agent unlocks the window and a reset of the route puts it home, so chosen is empty again.
 */
async function checkWmAgentRaces(deadline) {
  const call = await mcpClient(deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const begun = await wmMain(deadline, `
    const home = read().bounds
    // A move with a drag area of the page that a moved event already showed.
    entry.nativeMove = true
    entry.nativeMoving = true
    return { home, host: read().host }`)
  if (begun?.home === undefined || begun.host?.position !== null) return `wm agent race: sample has a stored position before the race: ${JSON.stringify(begun)}`
  const agentAt = { x: begun.home.x + 120, y: begun.home.y + 90 }
  const drop = { x: begun.home.x + 40, y: begun.home.y + 30 }
  const agentMove = await tool('window_set', { slug: 'sample', ...agentAt })
  const page = await wmMain(deadline, `
    const framed = await until((wm) => wm.host?.position?.x === ${String(agentAt.x)} && wm.host?.position?.y === ${String(agentAt.y)}, 5000)
    await sleep(200)
    const during = read().bounds
    window.setPosition(${String(drop.x)}, ${String(drop.y)})
    const stored = await until((wm) => wm.pending === null && wm.host?.position?.x === ${String(drop.x)} && wm.host?.position?.y === ${String(drop.y)}, 5000)
    return { framed: framed.ok, during, bounds: read().bounds, stored: stored.ok, host: stored.value.host?.position ?? null, mark: entry.nativeMove }`)
  const afterPage = await tool('window_get', { slug: 'sample' })
  note(`wm agent race page drag: ${JSON.stringify({ agentMove: agentMove.body?.error ?? agentMove.body?.window, page, record: afterPage.body?.window })}`)
  if (agentMove.isError) return `wm agent race: window_set of x and y failed: ${JSON.stringify(agentMove.body)}`
  if (page?.framed !== true) return `wm agent race: the frame of the agent position did not reach Electron main: ${JSON.stringify(page)}`
  if (page.during.x !== begun.home.x || page.during.y !== begun.home.y) return `wm agent race: an agent position moved the window during a move of the operator with a drag area: ${JSON.stringify({ begun, page })}`
  const record = afterPage.body?.window
  if (page.stored !== true || record?.x !== drop.x || record.y !== drop.y || record.chosen?.includes('x') !== true) {
    return `wm agent race: the drop of the operator after an agent position was not stored as an operator choice: ${JSON.stringify({ page, record })}`
  }
  const reset = await wmMain(deadline, `
    const reset = await post({ reset: true })
    return until((wm) => wm.host?.position === null && wm.pending === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)`)
  if (reset?.ok !== true) return `wm agent race: the reset after the page race did not put the window home: ${JSON.stringify(reset)}`

  const started = await wmMain(deadline, `
    const area = await onHeader()
    if (typeof area === 'string') return { failed: area }
    const { before, start, local } = area
    input([{ type: 'mouseMove', ...local }, { type: 'mouseDown', ...local, button: 'left', clickCount: 1 }])
    const began = await until((wm) => wm.dragging, 1000)
    hover({ x: start.x + 50, y: start.y + 35 })
    input([{ type: 'mouseMove', ...local, modifiers: ['leftButtonDown'] }])
    await sleep(300)
    this.__smokeDragLocal = local
    return { before, began: began.ok, start }`)
  if (started?.failed !== undefined) return `wm agent race: ${String(started.failed)}`
  const agentLock = await tool('window_set', { slug: 'sample', locked: true })
  const bar = await wmMain(deadline, `
    const framed = await until((wm) => wm.host?.locked === true && !wm.movable, 5000)
    hover({ x: ${String(started.start.x + 70)}, y: ${String(started.start.y + 55)} })
    await sleep(300)
    const local = this.__smokeDragLocal
    delete this.__smokeDragLocal
    input([{ type: 'mouseUp', ...local, button: 'left', clickCount: 1 }])
    const ended = await until((wm) => !wm.dragging, 3000)
    const stored = await until((wm) => wm.pending === null && wm.host?.position?.x === wm.bounds.x && wm.host?.position?.y === wm.bounds.y, 5000)
    return { framed: framed.ok, ended: ended.ok, bounds: read().bounds, stored: stored.ok, host: stored.value.host?.position ?? null }`)
  const afterBar = await tool('window_get', { slug: 'sample' })
  note(`wm agent race bar drag: ${JSON.stringify({ started, agentLock: agentLock.body?.error ?? agentLock.body?.window, bar, record: afterBar.body?.window })}`)
  if (started?.began !== true) return `wm agent race: the drag on the header did not start: ${JSON.stringify(started)}`
  if (agentLock.isError) return `wm agent race: window_set of the lock failed: ${JSON.stringify(agentLock.body)}`
  if (bar?.framed !== true || bar.ended !== true) return `wm agent race: the agent lock did not reach Electron main during the drag, or the drag did not end: ${JSON.stringify(bar)}`
  const want = { x: started.before.x + 70, y: started.before.y + 55 }
  const barRecord = afterBar.body?.window
  if (bar.bounds.x !== want.x || bar.bounds.y !== want.y || bar.stored !== true || barRecord?.x !== want.x || barRecord.y !== want.y || barRecord.chosen?.includes('x') !== true) {
    return `wm agent race: an agent lock during a drag on the header lost the drop of the operator: ${JSON.stringify({ want, bar, record: barRecord })}`
  }
  const unlocked = await tool('window_set', { slug: 'sample', locked: false })
  const home = await wmMain(deadline, `
    const reset = await post({ reset: true })
    return until((wm) => wm.movable && wm.host?.locked === false && wm.host?.position === null && wm.pending === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)`)
  const clean = (await tool('window_get', { slug: 'sample' })).body?.window
  if (unlocked.isError || home?.ok !== true || JSON.stringify(clean?.chosen) !== '[]') return `wm agent race: the check could not unlock sample and put it home with no choice: ${JSON.stringify({ unlocked: unlocked.body, home, clean })}`

  // stale_move_mark_blocks_frames: the real will-move listener sets the mark, and no moved comes.
  const stale = await wmMain(deadline, `
    window.emit('will-move', { preventDefault() {} }, window.getBounds())
    return { mark: entry.nativeMove, moving: entry.nativeMoving, home: read().bounds }`)
  const staleAt = { x: (stale?.home?.x ?? 0) + 60, y: (stale?.home?.y ?? 0) + 40 }
  const staleMove = await tool('window_set', { slug: 'sample', ...staleAt })
  const staleEnd = await wmMain(deadline, `
    const moved = await until((wm) => wm.bounds.x === ${String(staleAt.x)} && wm.bounds.y === ${String(staleAt.y)}, 5000)
    const markAfterMove = entry.nativeMove
    window.emit('will-move', { preventDefault() {} }, window.getBounds())
    const reset = await post({ reset: true })
    const back = await until((wm) => wm.host?.position === null && wm.pending === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
    return { moved: moved.ok, markAfterMove, reset: reset.status, back: back.ok, bounds: read().bounds, mark: entry.nativeMove }`)
  note(`wm stale move mark: ${JSON.stringify({ stale, staleMove: staleMove.body?.error ?? staleMove.body?.window, staleEnd })}`)
  if (stale?.mark !== true || stale.moving !== false) return `wm stale move mark: the will-move listener did not set the mark alone: ${JSON.stringify(stale)}`
  if (staleMove.isError || staleEnd?.moved !== true || staleEnd.markAfterMove !== false) return `wm stale move mark: a mark with no moved held the agent position: ${JSON.stringify({ staleMove: staleMove.body, staleEnd })}`
  if (staleEnd.reset !== 200 || staleEnd.back !== true) return `wm stale move mark: a mark with no moved held the reset of the route: ${JSON.stringify(staleEnd)}`
  return undefined
}

/**
 * The items of the more menu (window_manager.header, window_manager.move). Each click goes to the header view as mouse
 * events: first the more button, then the item. Show on All Desktops sets isAlwaysOnTop() and
 * isVisibleOnAllWorkspaces(): the layer normal stays on its one Space. A layer click does not move the window, also when
 * it is locked, and the Host gets the layer. The menu has no lock item, so the check locks the window through the route
 * POST /api/widget-windows/sample, as an operator choice. Each item closes the menu.
 */
async function checkWmButtons(deadline) {
  const buttons = await wmMain(deadline, `
    const steps = []
    for (const locked of [false, true]) {
      if (locked) {
        const set = await post({ locked: true })
        if (set.status !== 200 || !(await until((wm) => !wm.movable && wm.host?.locked === true, 5000)).ok) {
          return { failed: 'the route did not lock the window before the locked layer clicks: ' + JSON.stringify(set) }
        }
      }
      for (const want of [false, true]) {
        const before = read().bounds
        const failed = await click('layer')
        if (failed !== undefined) return { failed }
        const polled = await until((wm) => wm.top === want && wm.allSpaces === want && wm.host?.layer === (want ? 'top' : 'normal') && wm.pending === null && !wm.menu, 5000)
        await sleep(300)
        const after = read().bounds
        const kept = after.x === before.x && after.y === before.y
        steps.push({ control: 'layer', locked, want, top: polled.value.top, allSpaces: polled.value.allSpaces, host: polled.value.host?.layer, before, after, kept, ok: polled.ok && kept })
      }
      if (locked) {
        const set = await post({ locked: false })
        if (set.status !== 200 || !(await until((wm) => wm.movable && wm.host?.locked === false, 5000)).ok) {
          return { failed: 'the route did not unlock the window after the locked layer clicks: ' + JSON.stringify(set) }
        }
      }
    }
    return { steps }`)
  note(`wm buttons: ${JSON.stringify(buttons)}`)
  if (buttons?.failed !== undefined) return `wm: ${String(buttons.failed)}`
  const wrong = buttons?.steps?.find((step) => !step.ok)
  if (buttons?.steps?.length !== 4 || wrong !== undefined) {
    if (wrong?.kept === false) return `wm: a click of Show on All Desktops moved the ${wrong.locked ? 'locked' : 'unlocked'} window: ${JSON.stringify(wrong)}`
    return `wm: after a click of Show on All Desktops, isAlwaysOnTop() or isVisibleOnAllWorkspaces() is not ${String(wrong?.want)}, the Host does not have the layer, or the menu stays open: ${JSON.stringify(buttons)}`
  }
  return undefined
}

/**
 * A drag on the header moves the window by the move of the hook point, and the Host stores the position that the window
 * has. The header has no lock control: after the lock of the panel (the action setLock of main), the same drag does not
 * move the window (window_manager.header).
 */
async function checkWmDrags(deadline) {
  const drags = await wmMain(deadline, `
    const free = await drag({ x: 60, y: 45 })
    if (typeof free === 'string') return { failed: free }
    const stored = await until((wm) => wm.pending === null && wm.host?.position?.x === wm.bounds.x && wm.host?.position?.y === wm.bounds.y, 5000)
    return { free, stored: stored.ok, host: stored.value.host?.position }`)
  note(`wm drags: ${JSON.stringify(drags)}`)
  if (drags?.failed !== undefined) return `wm: ${String(drags.failed)}`
  const { free } = drags ?? {}
  if (free?.started !== true || free.ended !== true) return `wm: the drag on the header did not start and end: ${JSON.stringify(free)}`
  if (free.after.x !== free.before.x + 60 || free.after.y !== free.before.y + 45) return `wm: the drag on the header did not move the window by 60, 45: ${JSON.stringify(free)}`
  if (drags.stored !== true) return `wm: after the drag, the Host does not have the position of the window: ${JSON.stringify(drags)}`
  if (!(await panelLock(true, deadline))) return 'wm: the action setLock of main did not lock the window of sample before the locked drag'
  const locked = await wmMain(deadline, `
    if (!(await until((wm) => !wm.movable && wm.host?.locked === true, 5000)).ok) return { failed: 'the lock of the panel did not lock the window before the locked drag' }
    const held = await drag({ x: 60, y: 45 })
    return typeof held === 'string' ? { failed: held } : { held }`)
  const unlock = await panelLock(false, deadline)
  const unlocked = unlock && await wmMain(deadline, 'return (await until((wm) => wm.movable && wm.host?.locked === false, 5000)).ok')
  note(`wm locked drag: ${JSON.stringify({ locked, unlocked })}`)
  if (locked?.failed !== undefined) return `wm: ${String(locked.failed)}`
  const held = locked?.held
  if (held?.started !== false || held.after.x !== held.before.x || held.after.y !== held.before.y) return `wm: a drag of the window that the panel locked moved it: ${JSON.stringify(held)}`
  if (unlocked !== true) return 'wm: the action setLock of main did not unlock the window after the locked drag'
  return undefined
}

/**
 * window_manager.move: a drag to the top edge of the display asks for a point above the work area. macOS puts the window
 * at another place, and the Host must store that place, the value of getPosition() (stored_position_not_window_position).
 * Then a reset deletes the position, and a press and a release on the header with no move store no position
 * (handle_click_stores_position).
 */
async function checkWmStoredPlace(deadline) {
  const edge = await wmMain(deadline, `
    const before = read()
    const asked = { x: before.bounds.x, y: before.areaTop - 20 }
    const moved = await drag({ x: 0, y: asked.y - before.bounds.y })
    if (typeof moved === 'string') return { failed: moved }
    const stored = await until((wm) => wm.pending === null && wm.host?.position?.x === wm.bounds.x && wm.host?.position?.y === wm.bounds.y, 5000)
    const [x, y] = window.getPosition()
    return { asked, areaTop: before.areaTop, moved, position: { x, y }, host: stored.value.host?.position, ok: stored.ok }`)
  note(`wm top edge: ${JSON.stringify(edge)}`)
  if (edge?.failed !== undefined) return `wm: ${String(edge.failed)}`
  if (edge?.moved?.started !== true || edge.moved.ended !== true) return `wm: the drag to the top edge did not start and end: ${JSON.stringify(edge)}`
  if (edge.position.y === edge.asked.y) return `wm: macOS kept the window at the asked point above the work area, so the check can not tell the stored point from the asked one: ${JSON.stringify(edge)}`
  if (edge.ok !== true) return `wm: a drag to the top edge did not store the position that getPosition() gives: ${JSON.stringify(edge)}`
  const still = await wmMain(deadline, `
    const reset = await post({ reset: true })
    const cleared = await until((wm) => wm.host?.position === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
    const before = read().bounds
    const pressed = await drag({ x: 0, y: 0 })
    if (typeof pressed === 'string') return { failed: pressed }
    await sleep(1000)
    const after = read()
    return { reset, cleared: cleared.ok, before, pressed, after: after.bounds, host: after.host?.position, pending: after.pending, data: this.data.get('sample')?.position ?? null }`)
  note(`wm no-move press: ${JSON.stringify(still)}`)
  if (still?.failed !== undefined) return `wm: ${String(still.failed)}`
  if (still?.reset?.status !== 200 || still.cleared !== true) return `wm: the reset of the route did not move the window to the default position: ${JSON.stringify(still)}`
  if (still.pressed?.started !== true || still.after.x !== still.before.x || still.after.y !== still.before.y) return `wm: the press on the header did not start a drag, or it moved the window: ${JSON.stringify(still)}`
  if (still.host !== null || still.pending !== null || still.data !== null) return `wm: a press and a release on the header with no move stored a position: ${JSON.stringify(still)}`
  return undefined
}

/**
 * window_manager.move (page_move_becomes_operator_choice): only the move that a `will-move` starts is an operator choice.
 * The check sets the mark of a `will-move`, as the review probe did, and moves the window with setPosition, which macOS
 * reports with `moved`. The Host stores that position. Then a script in the page of sample runs window.moveTo: the Host
 * keeps the position of the operator. After a reset, a second page move stores no position and no choice of x and y.
 */
async function checkWmPageMove(deadline) {
  const operator = await wmMain(deadline, `
    const reset = await post({ reset: true })
    const cleared = await until((wm) => wm.host?.position === null && wm.pending === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
    const home = read().bounds
    entry.nativeMove = true
    window.setPosition(home.x + 30, home.y + 20)
    const stored = await until((wm) => wm.pending === null && wm.host?.position?.x === home.x + 30 && wm.host?.position?.y === home.y + 20, 5000)
    await sleep(300)
    return { reset: reset.status, cleared: cleared.ok, home, stored: stored.ok, host: stored.value.host?.position, mark: entry.nativeMove }`)
  note(`wm operator native move: ${JSON.stringify(operator)}`)
  if (operator?.reset !== 200 || operator.cleared !== true || operator.stored !== true) return `wm: the native move of the operator did not reach the Host: ${JSON.stringify(operator)}`
  if (operator.mark !== false) return `wm: the mark of the native move stays after its end: ${JSON.stringify(operator)}`
  const page = await findWidgetPage('sample', Math.min(deadline, Date.now() + 15_000))
  if (page === undefined) return 'wm: no renderer page for the window of sample'
  const pageMove = async (x, y) => {
    await evaluate(page.webSocketDebuggerUrl, `window.moveTo(${String(x)}, ${String(y)}); 'moved'`, deadline)
    return wmMain(deadline, `
      await sleep(1000)
      const answer = await post({ layer: 'top' })
      return { bounds: read().bounds, pending: read().pending, window: answer.body?.window ?? null }`)
  }
  const first = await pageMove(operator.home.x + 70, operator.home.y + 30)
  note(`wm page move after the operator move: ${JSON.stringify(first)}`)
  if (first?.window?.x !== operator.home.x + 30 || first.window.y !== operator.home.y + 20 || first.pending !== null) {
    return `wm: a window.moveTo of the page after a native move of the operator changed the stored position: ${JSON.stringify({ operator, first })}`
  }
  const second = await wmMain(deadline, `
    const reset = await post({ reset: true })
    const cleared = await until((wm) => wm.host?.position === null && wm.pending === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
    return { reset: reset.status, cleared: cleared.ok }`)
  if (second?.reset !== 200 || second.cleared !== true) return `wm: the reset after the page move did not move the window home: ${JSON.stringify(second)}`
  const later = await pageMove(operator.home.x + 70, operator.home.y + 30)
  note(`wm page move with no operator move: ${JSON.stringify(later)}`)
  if (later?.window === null || 'x' in later.window || later.window.chosen.includes('x') || later.pending !== null) {
    return `wm: a window.moveTo of the page stored a position or a choice of x: ${JSON.stringify(later)}`
  }
  const home = await wmMain(deadline, 'this.moveTo(entry, read().home); return until((wm) => wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)')
  if (home?.ok !== true) return `wm: the check could not put the window of sample home after the page moves: ${JSON.stringify(home)}`
  return undefined
}

/**
 * window_manager.move (page_move_in_settle_window): a page move inside the settle time of a native move is not an operator
 * choice. The check sets the mark of a `will-move`, makes one drag step with setPosition, and 50 ms later the page of
 * sample runs window.moveTo. The Host must store no position and no choice of x and y. The page is in a view under the
 * header, so the window may not take the point of the page (window_manager.header): the note gives where it is. Then
 * the window goes home again.
 */
async function checkWmPageMoveSettle(deadline) {
  const settle = await wmMain(deadline, `
    const reset = await post({ reset: true })
    const cleared = await until((wm) => wm.host?.position === null && wm.pending === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
    const home = read().bounds
    const page = { x: home.x + 90, y: home.y + 70 }
    entry.nativeMove = true
    window.setPosition(home.x + 30, home.y + 20)
    await sleep(50)
    await pageContents.executeJavaScript('window.moveTo(' + page.x + ', ' + page.y + '); true')
    await sleep(1000)
    const after = read()
    const answer = await post({ layer: 'top' })
    this.moveTo(entry, after.home)
    const back = await until((wm) => wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
    return { reset: reset.status, cleared: cleared.ok, home, page, bounds: after.bounds, movedToPage: after.bounds.x === page.x && after.bounds.y === page.y, pending: after.pending, mark: entry.nativeMove, window: answer.body?.window ?? null, back: back.ok }`)
  note(`wm page move in the settle time: ${JSON.stringify(settle)}`)
  if (settle?.reset !== 200 || settle.cleared !== true) return `wm: the reset before the page move in the settle time did not move the window home: ${JSON.stringify(settle)}`
  if (settle.window === null || 'x' in settle.window || settle.window.chosen.includes('x') || settle.pending !== null) {
    return `wm: a page move in the settle time of a native move became an operator choice: ${JSON.stringify(settle)}`
  }
  if (settle.back !== true) return `wm: the check could not put the window of sample home after the page move in the settle time: ${JSON.stringify(settle)}`
  return undefined
}

/**
 * window_manager.move (native_move_fix_unchecked): a move that macOS makes at a change of the displays is not an operator
 * choice. The check sets the mark of a `will-move`, runs the display check of Electron main (`displaysChanged`, which
 * the screen events call), and moves the window with setPosition, which macOS reports with `moved`. The Host must store
 * no position. Then the window goes home again.
 */
async function checkWmDisplayMove(deadline) {
  const moved = await wmMain(deadline, `
    const before = read()
    if (before.host?.position !== null || before.pending !== null) return { failed: 'the window of sample has a stored position before the display change', before }
    entry.nativeMove = true
    this.displaysChanged()
    const mark = entry.nativeMove
    window.setPosition(before.bounds.x + 25, before.bounds.y + 15)
    await sleep(1000)
    const after = read()
    this.moveTo(entry, after.home)
    const home = await until((wm) => wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
    return { mark, bounds: after.bounds, host: after.host?.position, pending: after.pending, data: this.data.get('sample')?.position ?? null, home: home.ok }`)
  note(`wm display change: ${JSON.stringify(moved)}`)
  if (moved?.failed !== undefined) return `wm: ${String(moved.failed)}: ${JSON.stringify(moved)}`
  if (moved?.host !== null || moved.pending !== null || moved.data !== null) return `wm: a move after a change of the displays became an operator choice: ${JSON.stringify(moved)}`
  if (moved.home !== true) return `wm: the check could not put the window of sample home after the display change: ${JSON.stringify(moved)}`
  return undefined
}

/**
 * window_manager.data: a position and the layer normal from the header, and the lock of the route, stay in the Host.
 * After Turn off and Turn on, the new window of sample has them. Then the check puts back the layer top, no lock, and no position.
 */
async function checkWmTurnOn(deadline) {
  const set = await wmMain(deadline, `
    const moved = await drag({ x: 40, y: 30 })
    if (typeof moved === 'string') return { failed: moved }
    const failed = await click('layer')
    if (failed !== undefined) return { failed }
    // The header has no lock control: the lock comes through the route, as an operator choice.
    const lock = await post({ locked: true })
    if (lock.status !== 200) return { failed: 'the route did not take the lock: ' + JSON.stringify(lock) }
    const stored = await until((wm) => wm.pending === null && wm.host?.layer === 'normal' && wm.host.locked === true && wm.host.position?.x === wm.bounds.x && wm.host.position?.y === wm.bounds.y, 5000)
    return { ok: stored.ok, value: stored.value }`)
  note(`wm before Turn off: ${JSON.stringify({ ok: set?.ok, host: set?.value?.host, bounds: set?.value?.bounds })}`)
  if (set?.failed !== undefined) return `wm: ${String(set.failed)}`
  if (set?.ok !== true) return `wm: the Host does not have the position and the layer from the header and the lock of the route: ${JSON.stringify(set)}`
  const place = set.value.host.position
  for (const enabled of [false, true]) {
    const turned = await setSample(enabled, deadline)
    if (turned !== undefined) return `wm: ${turned}`
  }
  let fresh
  for (const until = Math.min(deadline, Date.now() + 30_000); Date.now() < until; await delay(500)) {
    fresh = await wmMain(deadline, 'return until((wm) => wm.visible && wm.loaded && wm.barLoaded, 5000)')
    if (fresh?.ok === true) break
  }
  note(`wm after Turn on: ${JSON.stringify(fresh?.value)}`)
  const window = fresh?.value
  if (fresh?.ok !== true || window.bounds.x !== place.x || window.bounds.y !== place.y || window.top !== false || window.allSpaces !== false || window.movable !== false) {
    return `wm: after Turn off and Turn on, the new window of sample does not have the stored position ${JSON.stringify(place)}, the layer normal, and the lock: ${JSON.stringify(fresh)}`
  }
  const restored = await wmMain(deadline, `
    const unlock = await post({ locked: false })
    if (unlock.status !== 200) return { failed: 'the route did not take the unlock: ' + JSON.stringify(unlock) }
    const failed = await click('layer')
    if (failed !== undefined) return { failed }
    const reset = await post({ reset: true })
    const back = await until((wm) => wm.pending === null && wm.host?.layer === 'top' && wm.host.locked === false && wm.host.position === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)
    return { ok: back.ok, reset: reset.status, value: back.value }`)
  note(`wm restored: ${JSON.stringify({ ok: restored?.ok, host: restored?.value?.host })}`)
  if (restored?.ok !== true) return `wm: the check could not put back the layer top, no lock, and no position of sample: ${JSON.stringify(restored)}`
  return undefined
}

/**
 * window_manager.route: a layer click while the Host is down waits in Electron main. It goes to the route when the next
 * Host is ready, and the hello of that Host does not undo it: from that hello on, the window never shows the layer top
 * until the Host has the layer normal. Then the check puts back the layer top.
 */
async function checkWmHostDown(deadline) {
  const hellos = await withWidgetWindows(deadline, countHellos())
  // hello_undo_check_misses_short_flip: a flip back to `top` lasts one round trip to the host, shorter than a poll. So
  // the check records each layer that Electron main sets on the window from the next hello on.
  await withWidgetWindows(deadline, `function () {
    const original = Object.getPrototypeOf(this).setLayer
    this.__smokeLayers = []
    this.setLayer = function (window, layer) { this.__smokeLayers.push({ layer, hellos: this.__smokeHellos }); return original.call(this, window, layer) }
    return true
  }`)
  const kill = await killHost('wm')
  const gap = await wmMain(deadline, `
    let gone = false
    for (const end = Date.now() + 10000; Date.now() < end && !gone; await sleep(50)) gone = this.target === undefined
    const failed = await click('layer')
    if (failed !== undefined) return { failed }
    const changed = await until((wm) => !wm.top && !wm.allSpaces, 5000)
    await sleep(300)
    return { gone, changed: changed.ok, pending: read().pending, host: read().host }`)
  note(`wm host down: ${JSON.stringify(gap)}`)
  if (gap?.failed !== undefined) return `wm: ${String(gap.failed)}`
  if (gap?.gone !== true || gap.changed !== true || gap.pending?.layer !== 'normal') return `wm: a layer click while the Host is down does not wait in Electron main: ${JSON.stringify(gap)}`
  if (!await waitForNewHost(kill.pid, Math.min(deadline, Date.now() + 60_000))) return 'wm: no new host after the kill'
  const kept = await wmMain(deadline, `
    let result = { ok: false, timeout: true }
    for (const end = Date.now() + 45000; Date.now() < end; await sleep(20)) {
      const wm = read()
      if (this.__smokeHellos > ${String(hellos)} && wm.pending === null && wm.host?.layer === 'normal') {
        result = { ok: !wm.top, value: wm }
        break
      }
    }
    const layers = this.__smokeLayers
    delete this.setLayer
    delete this.__smokeLayers
    const flips = layers.filter((item) => item.hellos > ${String(hellos)} && item.layer === 'top').length
    return { ...result, ok: result.ok === true && flips === 0, flips, layers, hellos: this.__smokeHellos }`)
  note(`wm after the host restart: ${JSON.stringify({ ok: kept?.ok, flips: kept?.flips, layers: kept?.layers, timeout: kept?.timeout, host: kept?.value?.host, top: kept?.value?.top })}`)
  if (kept?.ok !== true) return `wm: after the host restart, the layer click of the gap did not reach the Host, or the hello undid it: ${JSON.stringify(kept)}`
  const back = await wmMain(deadline, `
    const failed = await click('layer')
    if (failed !== undefined) return { failed }
    return until((wm) => wm.top && wm.pending === null && wm.host?.layer === 'top', 5000)`)
  if (back?.ok !== true) return `wm: the check could not put back the layer top of sample after the host restart: ${JSON.stringify(back)}`
  return undefined
}

/** The `berberine-supervisor {json}` lines of Electron main in the app log, from the time `since` on. */
function supervisorEvents(since) {
  let text = ''
  try { text = readFileSync(logPath, 'utf8') } catch { return [] }
  const events = []
  for (const match of text.matchAll(/berberine-supervisor (\{.*\})/g)) {
    try {
      const event = JSON.parse(match[1])
      if (typeof event.at === 'number' && event.at >= since) events.push(event)
    } catch { /* a partial line */ }
  }
  return events
}

/** Wait for a supervisor event that `test` takes. Gives undefined at the deadline. */
async function waitForSupervisor(since, test, until) {
  while (Date.now() < until) {
    const found = supervisorEvents(since).find(test)
    if (found !== undefined) return found
    await delay(100)
  }
  return undefined
}

/** Kill the host with SIGKILL. Gives the kill time. */
async function killHost(label) {
  const pid = hostPid
  if (pid === undefined) throw new Error(`${label}: no host pid`)
  const at = Date.now()
  process.kill(Number(pid), 'SIGKILL')
  note(`${label}: killed host ${pid}`)
  return { pid, at }
}

/** Wait for a host web server in a new host process. Sets hostPid. */
async function waitForNewHost(oldPid, until) {
  while (Date.now() < until) {
    if (await waitForHost(Math.min(until, Date.now() + 5000)) && hostPid !== oldPid) return true
    await delay(250)
  }
  return false
}

/** The folder of the screenshot of the section Shortcuts of DSH_SMOKE_KEYS (window_manager.shortcuts). */
const KEYS_SHOTS = join(tmpdir(), 'berberine-shortcuts')

/** Run `declaration` with `this` set to the one DesktopShortcuts instance of Electron main. Its `shortcut` is globalShortcut. */
function withShortcuts(deadline, declaration) {
  return withMainInstance('DesktopShortcuts', 'answer', deadline, declaration)
}

/** The state of each test window of DSH_SMOKE_KEYS in Electron main: shown, minimised, visible, and the record of the Host. */
function keysWindows(deadline, slugs) {
  return withWidgetWindows(deadline, `function () {
    const out = {}
    for (const slug of ${JSON.stringify(slugs)}) {
      const entry = this.windows.get(slug)
      const window = entry?.window
      out[slug] = entry === undefined || window.isDestroyed() ? null : {
        shown: entry.shown, minimised: this.data.get(slug)?.minimised === true, host: this.host.get(slug)?.minimised === true,
        visible: window.isVisible(), bounds: window.getBounds(), layer: this.data.get(slug)?.layer ?? null,
      }
    }
    return { pid: process.pid, windows: out }
  }`)
}

/** Poll keysWindows until `accept` takes the read value. */
async function pollKeysWindows(deadline, slugs, until, accept) {
  let last
  while (Date.now() < until) {
    try {
      last = await keysWindows(deadline, slugs)
      if (accept(last.windows)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : String(error) }
    }
    await delay(150)
  }
  return { value: last, ok: false }
}

/** The front app and the on-screen windows of macOS, front to back, from CGWindowListCopyWindowInfo, read with JXA. */
async function macWindows() {
  const script = `ObjC.import('AppKit'); ObjC.import('CoreGraphics');
const front = $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
const list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, 0)));
JSON.stringify({ front, windows: list.map((w) => ({ pid: w.kCGWindowOwnerPID, layer: w.kCGWindowLayer, bounds: w.kCGWindowBounds })) })`
  const output = await new Promise((resolve, reject) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', script], { timeout: 10_000 }, (error, stdout) => { if (error) reject(error); else resolve(stdout) })
  })
  return JSON.parse(String(output))
}

/** The index of the first window of `pid` with the bounds `bounds` in the list of macWindows, front first, or -1. */
function macIndex(list, pid, bounds) {
  return list.windows.findIndex((w) => w.pid === pid && w.layer === 0 && Math.round(w.bounds.X) === bounds.x && Math.round(w.bounds.Y) === bounds.y
    && Math.round(w.bounds.Width) === bounds.width && Math.round(w.bounds.Height) === bounds.height)
}

/** Start the second app of tools/fixtures/shortcut-holder.mjs. Gives its process and its ready line. */
async function startHolder(deadline, holder) {
  const electron = createRequire(join(root, 'apps', 'desktop', 'package.json'))('electron')
  const env = { ...process.env, BERBERINE_SMOKE_HOLDER: JSON.stringify(holder) }
  delete env.ELECTRON_RUN_AS_NODE
  const process_ = spawn(electron, [join(root, 'tools', 'fixtures', 'shortcut-holder.mjs')], {
    env,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const ready = await new Promise((resolve) => {
    let text = ''
    const timer = setTimeout(() => { resolve({ ready: false, error: 'no ready line' }) }, Math.max(1, Math.min(deadline - Date.now(), 30_000)))
    process_.stdout.on('data', (chunk) => {
      text += String(chunk)
      const line = text.split('\n').find((item) => item.startsWith('{'))
      if (line === undefined) return
      clearTimeout(timer)
      try { resolve(JSON.parse(line)) } catch { resolve({ ready: false, error: line }) }
    })
    process_.once('exit', (code) => { clearTimeout(timer); resolve({ ready: false, error: `exit ${String(code)}` }) })
  })
  return { process: process_, ready }
}

/** Read the section Shortcuts of the Settings tab. */
function shortcutsReadExpression() {
  return `JSON.stringify((() => {
  const section = document.querySelector('[data-brne=settings-shortcuts]')
  return {
    active: document.querySelector('[data-brne=tab][data-state=active]')?.textContent ?? null,
    done: Number(section?.dataset.done ?? 'NaN'), busy: section?.dataset.busy ?? null, recording: section?.dataset.recording ?? null,
    rows: [...document.querySelectorAll('[data-brne=shortcut]')].map((row) => ({
      id: row.dataset.id, status: row.dataset.status, accelerator: row.dataset.accelerator,
      keys: row.querySelector('[data-brne=shortcut-keys]')?.textContent ?? null,
      change: row.querySelector('[data-brne=shortcut-change]') !== null,
      error: row.querySelector('[data-brne=control-error]')?.textContent ?? null,
    })),
    error: section?.querySelector('[data-brne=control-error]')?.textContent ?? null,
    note: section?.querySelector('[data-brne=shortcuts-note]')?.textContent ?? null,
  }
})())`
}

/** Poll the section Shortcuts until `accept` takes the read value. */
async function pollShortcuts(target, until, accept) {
  let last
  while (Date.now() < until) {
    try {
      last = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, shortcutsReadExpression(), until)))
      if (accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'evaluate failed' }
    }
    await delay(200)
  }
  return { value: last, ok: false }
}

/** Send one key press to the page of main as real input (CDP Input.dispatchKeyEvent): Alt 1, Control 2, Meta 4, Shift 8. */
async function pressMainKey(target, deadline, { key, code, keyCode, modifiers }) {
  const session = await cdpSession(target.webSocketDebuggerUrl, deadline)
  try {
    for (const type of ['keyDown', 'keyUp']) {
      await cdpCall(session, 'Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers })
    }
  } finally {
    session.close()
  }
}

/** The shortcut file of the run, parsed, or the reason that it could not be read. */
function shortcutsFileValue() {
  try {
    return JSON.parse(readFileSync(join(home, 'berberine', 'shortcuts.json'), 'utf8'))
  } catch (error) {
    return { unreadable: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * window_manager.shortcuts with DSH_SMOKE_KEYS=1. At the start, both default keys are registered. Three windows: sample
 * shown, keys-closed hidden by Hide of main, and keys-chip minimised. A hook runs the function of the key of Minimise all:
 * sample becomes a chip with minimised true in its record, keys-closed stays hidden with minimised false, and keys-chip
 * stays a chip. After a click on the chip of sample, a second app (tools/fixtures/shortcut-holder.mjs) shows a window over
 * sample, of the layer normal, and is the front app. The hook runs Bring all to front: the macOS window list has sample
 * above the window of the second app, and the second app is still the front app. Then the section Shortcuts of the
 * Settings tab: Change makes isSuspended() true and Escape false, a recorded ⌃⌥⌘K moves Minimise all to K in the file, a
 * key that the second app holds gives in-use and K stays, ⌥⇧K gives needs-modifier, Turn off unregisters the key, and
 * Reset registers ⌃⌥⌘M again with no field minimise in the file. It saves shortcuts.png in $TMPDIR/berberine-shortcuts/.
 */
async function checkKeys(deadline) {
  const soon = (ms = 15_000) => Math.min(deadline, Date.now() + ms)
  const registered = (accelerator) => withShortcuts(deadline, `function () { return this.shortcut.isRegistered(${JSON.stringify(accelerator)}) }`)
  const mainRecording = () => withShortcuts(deadline, 'function () { return { suspended: this.shortcut.isSuspended(), recording: this.recording?.id ?? null } }')
  const recordingEnds = async () => {
    let value
    const until = soon()
    while (Date.now() < until) {
      value = await mainRecording()
      if (value?.suspended === false && value.recording === null) return { ok: true, value }
      await delay(100)
    }
    return { ok: false, value }
  }
  const start = await withShortcuts(deadline, `function () {
    return { front: this.shortcut.isRegistered('Control+Alt+Command+B'), minimise: this.shortcut.isRegistered('Control+Alt+Command+M'), suspended: this.shortcut.isSuspended(),
      rows: this.state().rows.map((row) => row.id + ':' + row.status) }
  }`)
  note(`keys start=${JSON.stringify(start)}`)
  // An installed berberine holds the same default keys. Then this app gets in-use, and the check can not run.
  if (start?.rows?.some((row) => row.endsWith(':in-use'))) return `keys: another app holds a default key. Quit each other berberine, then run the check again: ${JSON.stringify(start)}`
  if (start?.front !== true || start.minimise !== true || start.suspended !== false) return `keys: the default keys are not registered at the start: ${JSON.stringify(start)}`

  const slugs = ['sample', 'keys-closed', 'keys-chip']
  await hostWidgets(deadline, `(widgets) => {
    globalThis.__berberineSmokeKeys = ['keys-closed', 'keys-chip'].map((slug) => widgets.register({ slug, title: slug, initialState: {},
      program: 'root = Card([CardHeader("' + slug + '")])', actions: [] }))
    return true
  }`, [])
  let holder
  let target
  let hideOnBlur
  let layerChanged = false
  try {
    const opened = await pollKeysWindows(deadline, slugs, soon(30_000), (w) => slugs.every((slug) => w[slug]?.visible === true))
    if (!opened.ok) return `keys: the three windows do not show: ${JSON.stringify(opened.value)}`
    // keys-closed: Hide of main (main_widget.window_state). keys-chip: Minimise of its header.
    await withWidgetWindows(deadline, `function () { this.closeChosen('keys-closed'); this.minimiseChosen('keys-chip', true); return true }`)
    const set = await pollKeysWindows(deadline, slugs, soon(), (w) => w['keys-closed']?.visible === false && w['keys-chip']?.host === true)
    if (!set.ok) return `keys: keys-closed did not hide, or keys-chip did not become a chip: ${JSON.stringify(set.value)}`

    // Minimise all.
    await withShortcuts(deadline, `function () { this.trigger('minimise'); return true }`)
    const minimised = await pollKeysWindows(deadline, slugs, soon(), (w) => w.sample?.host === true && w.sample.visible === false)
    note(`keys after Minimise all=${JSON.stringify(minimised.value)}`)
    if (!minimised.ok) return `keys: Minimise all did not make sample a chip with minimised true in its record: ${JSON.stringify(minimised.value)}`
    const closed = minimised.value.windows['keys-closed']
    if (closed.shown !== false || closed.minimised !== false || closed.host !== false || closed.visible !== false) return `keys: Minimise all changed the hidden window: ${JSON.stringify(closed)}`
    if (minimised.value.windows['keys-chip'].minimised !== true) return `keys: Minimise all changed the chip of keys-chip: ${JSON.stringify(minimised.value.windows['keys-chip'])}`

    // A click on the chip of sample opens it again. Then sample takes the layer normal, so the window of another app can cover it.
    await withWidgetWindows(deadline, `function () { this.minimiseChosen('sample', false); this.toggleLayer('sample'); return true }`)
    layerChanged = true
    const back = await pollKeysWindows(deadline, slugs, soon(), (w) => w.sample?.visible === true && w.sample.host === false && w.sample.layer === 'normal')
    if (!back.ok) return `keys: the chip of sample did not open, or sample did not take the layer normal: ${JSON.stringify(back.value)}`
    const sampleBounds = back.value.windows.sample.bounds
    const mainPid = back.value.pid
    holder = await startHolder(deadline, { key: 'Control+Alt+Command+J', ...sampleBounds })
    note(`keys holder=${JSON.stringify(holder.ready)}`)
    if (holder.ready.ready !== true || holder.ready.held !== true) return `keys: the second app did not start or did not hold its key: ${JSON.stringify(holder.ready)}`
    await delay(1000)
    const before = await macWindows()
    const coverBefore = macIndex(before, holder.ready.pid, holder.ready.bounds)
    const sampleBefore = macIndex(before, mainPid, sampleBounds)
    note(`keys before front=${JSON.stringify({ front: before.front, cover: coverBefore, sample: sampleBefore })}`)
    if (before.front !== holder.ready.pid || coverBefore < 0 || sampleBefore < 0 || coverBefore > sampleBefore) {
      return `keys: the second app is not the front app with its window over sample: ${JSON.stringify({ front: before.front, holder: holder.ready.pid, cover: coverBefore, sample: sampleBefore })}`
    }

    // Bring all to front.
    await withShortcuts(deadline, `function () { this.trigger('front'); return true }`)
    await delay(800)
    const after = await macWindows()
    const coverAfter = macIndex(after, holder.ready.pid, holder.ready.bounds)
    const sampleAfter = macIndex(after, mainPid, sampleBounds)
    note(`keys after front=${JSON.stringify({ front: after.front, cover: coverAfter, sample: sampleAfter })}`)
    if (after.front !== holder.ready.pid) return `keys: Bring all to front changed the front app from ${String(holder.ready.pid)} to ${String(after.front)}`
    if (sampleAfter < 0 || coverAfter < 0 || sampleAfter > coverAfter) return `keys: Bring all to front did not put sample over the window of the front app: ${JSON.stringify({ cover: coverAfter, sample: sampleAfter })}`
    const stay = await keysWindows(deadline, slugs)
    if (stay.windows['keys-closed'].visible !== false || stay.windows['keys-chip'].visible !== false || stay.windows['keys-chip'].minimised !== true) {
      return `keys: Bring all to front showed a hidden window or opened a chip: ${JSON.stringify(stay.windows)}`
    }

    // The section Shortcuts of the Settings tab.
    hideOnBlur = await holdPanelOpen(soon())
    await withMenuBar(deadline, 'function () { this.open(); return true }')
    const pageUntil = soon()
    while (target === undefined && Date.now() < pageUntil) {
      const targets = await (await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json().catch(() => [])
      target = targets.find((item) => item?.type === 'page' && item.url === MAIN_PAGE_URL && typeof item.webSocketDebuggerUrl === 'string')
      if (target === undefined) await delay(250)
    }
    if (target === undefined) return `keys: no page at ${MAIN_PAGE_URL}`
    await pressMainTab(target, 2, deadline)
    const first = await pollShortcuts(target, soon(), (v) => v.active === 'Settings' && v.rows?.length === 2)
    note(`keys section=${JSON.stringify(first.value)}`)
    if (!first.ok) return `keys: the Settings tab has no section Shortcuts with two rows: ${JSON.stringify(first.value)}`
    const row = (value, id) => value.rows.find((item) => item.id === id)
    if (row(first.value, 'front')?.accelerator !== 'Control+Alt+Command+B' || row(first.value, 'minimise')?.accelerator !== 'Control+Alt+Command+M'
      || first.value.rows.some((item) => item.status !== 'on')) return `keys: the rows do not show the default keys as on: ${JSON.stringify(first.value.rows)}`
    const change = async () => {
      const done = (await pollShortcuts(target, soon(), () => true)).value.done
      await clickMain(target, '[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]', deadline)
      return pollShortcuts(target, soon(), (v) => v.done > done && v.recording === 'minimise')
    }
    const settle = (done) => pollShortcuts(target, soon(), (v) => v.done > done && v.busy === 'false' && v.recording === '')

    // Change, then Escape.
    let recording = await change()
    if (!recording.ok) return `keys: Change did not start a recording: ${JSON.stringify(recording.value)}`
    if (await withShortcuts(deadline, 'function () { return this.shortcut.isSuspended() }') !== true) return 'keys: a recording did not suspend the shortcuts'
    await pressMainKey(target, deadline, { key: 'Escape', code: 'Escape', keyCode: 27, modifiers: 0 })
    const escaped = await settle(recording.value.done)
    if (!escaped.ok || await withShortcuts(deadline, 'function () { return this.shortcut.isSuspended() }') !== false) return `keys: Escape did not end the recording: ${JSON.stringify(escaped.value)}`

    // Change, then the panel closes: the recording ends in Electron main and in the page.
    recording = await change()
    if (!recording.ok) return `keys: Change before the close of the panel did not start a recording: ${JSON.stringify(recording.value)}`
    await withMenuBar(deadline, 'function () { this.menubar.hideWindow(); return true }')
    const panelEnded = await recordingEnds()
    note(`keys after panel close=${JSON.stringify(panelEnded.value)}`)
    if (!panelEnded.ok) return `keys: the close of the panel did not end the recording: ${JSON.stringify(panelEnded.value)}`
    await withMenuBar(deadline, 'function () { this.open(); return true }')
    const reopened = await pollShortcuts(target, soon(), (v) => v.active === 'Settings' && v.busy === 'false' && v.recording === '')
    if (!reopened.ok) return `keys: after the close of the panel, the page still records: ${JSON.stringify(reopened.value)}`

    // Change, then a blur of the panel window in Electron main only. The page gets no blur event, so only the handler
    // of browser-window-blur in main.ts can end the recording of Electron main. Then Escape ends the recording of the page.
    recording = await change()
    if (!recording.ok) return `keys: Change before the blur of the panel did not start a recording: ${JSON.stringify(recording.value)}`
    await withMenuBar(deadline, "function () { this.panel.emit('blur', { preventDefault () {} }); return true }")
    const blurEnded = await recordingEnds()
    note(`keys after panel blur=${JSON.stringify(blurEnded.value)}`)
    if (!blurEnded.ok) return `keys: a blur of the panel did not end the recording of Electron main: ${JSON.stringify(blurEnded.value)}`
    await pressMainKey(target, deadline, { key: 'Escape', code: 'Escape', keyCode: 27, modifiers: 0 })
    // A refresh of the page can end its recording first, with no call. So the check waits only for the end.
    const blurSettled = await pollShortcuts(target, soon(), (v) => v.busy === 'false' && v.recording === '')
    if (!blurSettled.ok) return `keys: after the blur of the panel, Escape did not end the recording of the page: ${JSON.stringify(blurSettled.value)}`

    // Change, then ⌃⌥⌘K.
    recording = await change()
    if (!recording.ok) return `keys: the second Change did not start a recording: ${JSON.stringify(recording.value)}`
    await pressMainKey(target, deadline, { key: 'k', code: 'KeyK', keyCode: 75, modifiers: 1 | 2 | 4 })
    const moved = await pollShortcuts(target, soon(), (v) => row(v, 'minimise')?.accelerator === 'Control+Alt+Command+K' && v.busy === 'false')
    const file = shortcutsFileValue()
    note(`keys after K=${JSON.stringify({ row: moved.value?.rows, file })}`)
    if (!moved.ok || await registered('Control+Alt+Command+K') !== true || await registered('Control+Alt+Command+M') !== false) {
      return `keys: a recorded ⌃⌥⌘K did not move Minimise all to K: ${JSON.stringify(moved.value)}`
    }
    if (file.minimise !== 'Control+Alt+Command+K') return `keys: the shortcut file does not have the new key: ${JSON.stringify(file)}`

    // A key that the second app holds.
    recording = await change()
    if (!recording.ok) return `keys: the third Change did not start a recording: ${JSON.stringify(recording.value)}`
    await pressMainKey(target, deadline, { key: 'j', code: 'KeyJ', keyCode: 74, modifiers: 1 | 2 | 4 })
    const inUse = await pollShortcuts(target, soon(), (v) => v.busy === 'false' && v.recording === '' && row(v, 'minimise')?.error?.includes('another app') === true)
    note(`keys in use=${JSON.stringify(inUse.value)}`)
    if (!inUse.ok || row(inUse.value, 'minimise')?.accelerator !== 'Control+Alt+Command+K' || await registered('Control+Alt+Command+K') !== true) {
      return `keys: a key of another app did not give in-use with the old key kept: ${JSON.stringify(inUse.value)}`
    }

    // ⌥⇧K.
    recording = await change()
    if (!recording.ok) return `keys: the fourth Change did not start a recording: ${JSON.stringify(recording.value)}`
    await pressMainKey(target, deadline, { key: 'K', code: 'KeyK', keyCode: 75, modifiers: 1 | 8 })
    const modifier = await pollShortcuts(target, soon(), (v) => v.busy === 'false' && v.recording === '' && row(v, 'minimise')?.error?.includes('⌘ or ⌃') === true)
    note(`keys needs modifier=${JSON.stringify(modifier.value)}`)
    if (!modifier.ok || row(modifier.value, 'minimise')?.accelerator !== 'Control+Alt+Command+K') return `keys: ⌥⇧K did not give needs-modifier: ${JSON.stringify(modifier.value)}`
    if (await withShortcuts(deadline, 'function () { return this.shortcut.isSuspended() }') !== false) return 'keys: a refused key left the shortcuts suspended'
    await shootMain('shortcuts.png', deadline, KEYS_SHOTS)

    // Turn off, then Reset.
    let done = (await pollShortcuts(target, soon(), () => true)).value.done
    await clickMain(target, '[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-off]', deadline)
    const off = await pollShortcuts(target, soon(), (v) => v.done > done && row(v, 'minimise')?.status === 'off')
    if (!off.ok || await registered('Control+Alt+Command+K') !== false || shortcutsFileValue().minimise !== null) return `keys: Turn off did not remove the key: ${JSON.stringify({ section: off.value, file: shortcutsFileValue() })}`
    done = off.value.done
    await clickMain(target, '[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-reset]', deadline)
    const reset = await pollShortcuts(target, soon(), (v) => v.done > done && row(v, 'minimise')?.accelerator === 'Control+Alt+Command+M' && row(v, 'minimise')?.status === 'on')
    const resetFile = shortcutsFileValue()
    if (!reset.ok || await registered('Control+Alt+Command+M') !== true || 'minimise' in resetFile) return `keys: Reset did not register the default key: ${JSON.stringify({ section: reset.value, file: resetFile })}`

    // Change, then the renderer of the panel ends. The page can send nothing, so Electron main must end the recording itself.
    recording = await change()
    if (!recording.ok) return `keys: Change before the end of the renderer did not start a recording: ${JSON.stringify(recording.value)}`
    await withMenuBar(deadline, 'function () { this.panel.webContents.forcefullyCrashRenderer(); return true }')
    const goneEnded = await recordingEnds()
    note(`keys after renderer end=${JSON.stringify(goneEnded.value)}`)
    if (!goneEnded.ok) return `keys: the end of the renderer of the panel did not end the recording: ${JSON.stringify(goneEnded.value)}`
    // The panel loads its page again (berberine-menu-bar.ts). Wait for it, so a later check finds the page.
    let loaded = false
    const loadUntil = soon()
    while (!loaded && Date.now() < loadUntil) {
      loaded = await withMenuBar(deadline, 'function () { const contents = this.panel.webContents; return !contents.isCrashed() && !contents.isLoading() }')
      if (!loaded) await delay(250)
    }
    if (!loaded) return 'keys: the panel did not load its page again after the end of its renderer'
    return undefined
  } finally {
    holder?.process.kill()
    // A later check, such as DSH_SMOKE_MAIN, needs sample on its default layer.
    if (layerChanged) await withWidgetWindows(deadline, "function () { this.toggleLayer('sample'); return true }").catch(() => undefined)
    if (target !== undefined) {
      await withMenuBar(deadline, `function () { this.menubar.setOption('hideOnBlur', ${JSON.stringify(hideOnBlur ?? null)} ?? undefined); this.menubar.hideWindow(); return true }`).catch(() => undefined)
    }
    await hostWidgets(deadline, 'async () => { for (const remove of globalThis.__berberineSmokeKeys ?? []) await remove(); delete globalThis.__berberineSmokeKeys; return true }', []).catch(() => undefined)
  }
}

/** Read the main window: a mark set before the restart, the probe text, and readyState. */
async function readMainWindow(until) {
  const main = await waitForRenderer(until)
  if (main === undefined) return undefined
  try {
    return JSON.parse(String(await evaluate(main.webSocketDebuggerUrl, `JSON.stringify({ mark: window.__smokeRestartMark === true,
  ready: document.readyState, probe: document.querySelector('[data-berberine-probe]')?.textContent ?? '' })`, until)))
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'evaluate failed' }
  }
}

/** Quit Electron main through its inspector: app.quit() runs the normal quit path. */
async function quitApp(until) {
  const targets = await (await fetch(`http://127.0.0.1:${String(mainInspectPort)}/json/list`, { signal: AbortSignal.timeout(3000) })).json()
  const url = targets[0]?.webSocketDebuggerUrl
  if (typeof url !== 'string') throw new Error('main inspector: no target')
  const session = await cdpSession(url, until)
  try {
    await cdpCall(session, 'Runtime.evaluate', { expression: "require('electron').app.quit()", includeCommandLineAPI: true })
  } finally {
    session.close()
  }
}

async function checkHostRestart(page, deadline) {
  const url = widgetUrl('sample')
  const widget = await findWidgetPage('sample', deadline)
  if (widget === undefined) return 'restart: no sample widget page'
  const first = await pollWidget(widget, deadline, (value) => value.count !== null && value.dw?.stream === 'open')
  note(`restart first=${JSON.stringify(first.value)}`)
  if (!first.ok) return `restart: no count in the page: ${JSON.stringify(first.value)}`
  const opensBefore = first.value.dw.streamOpens
  const eventsBefore = first.value.dw.events.length
  await evaluate(page.webSocketDebuggerUrl, 'window.__smokeRestartMark = true', deadline)

  const kill = await killHost('restart')
  const until = Math.min(deadline, Date.now() + 60_000)
  const failedEvent = await waitForSupervisor(kill.at, (event) => event.event === 'host-failed', until)
  note(`restart host-failed=${JSON.stringify(failedEvent)}`)
  if (failedEvent === undefined) return 'restart: Electron main did not log host-failed'
  if (!await waitForNewHost(kill.pid, until)) return 'restart: no new host'
  note(`restart new host=${String(hostPid)} after ${String(Date.now() - kill.at)} ms`)

  // The same window, so the same renderer target: the window stayed open across the restart.
  const back = await pollWidget(widget, until, (value) => value.count !== null && value.dw?.stream === 'open' && value.dw.streamOpens > opensBefore)
  note(`restart widget back=${JSON.stringify(back.value)} after ${String(Date.now() - kill.at)} ms`)
  if (!back.ok) return `restart: the widget page did not come back: ${JSON.stringify(back.value)}`

  let mainState
  while (Date.now() < until) {
    mainState = await readMainWindow(until)
    if (mainState !== undefined && mainState.mark === false && mainState.ready === 'complete' && mainState.probe === `probe pid ${String(hostPid)}`) break
    await delay(250)
  }
  note(`restart main=${JSON.stringify(mainState)}`)
  if (mainState?.mark !== false || mainState.probe !== `probe pid ${String(hostPid)}`) return `restart: the main window did not come back: ${JSON.stringify(mainState)}`

  const main = await waitForRenderer(until)
  const posted = await evaluate(main.webSocketDebuggerUrl, `fetch('/api/widgets/sample/call', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'add', args: { by: 1 } }),
  }).then(async (response) => JSON.stringify({ status: response.status, body: await response.json() }))`, until, true)
  note(`restart add=${String(posted)}`)
  const expected = JSON.parse(String(posted)).body?.result?.count
  if (typeof expected !== 'number') return `restart: add failed: ${String(posted)}`
  const shown = await pollWidget(widget, Math.min(until, Date.now() + 10_000), (value) => value.count === String(expected))
  note(`restart after-add=${JSON.stringify(shown.value)}`)
  if (!shown.ok) return `restart: the page did not show count ${String(expected)}: ${JSON.stringify(shown.value)}`
  // A 503 in the gap closes the EventSource; a network error keeps it retrying (widget.shell_url).
  const gapEvents = shown.value.dw.events.slice(eventsBefore)
  if (gapEvents.includes('closed')) return `restart: the page stream closed in the gap: ${gapEvents.join(',')}`
  const windows = await countPages(url)
  if (windows !== 1) return `restart: want one sample window, got ${String(windows)}`

  // Quit while a restart waits: the app must exit by itself.
  const second = await killHost('quit')
  const waiting = await waitForSupervisor(second.at, (event) => event.event === 'host-failed', until)
  if (waiting === undefined) return 'restart: no host-failed before the quit'
  const quitAt = Date.now()
  await quitApp(until)
  const quitUntil = quitAt + 30_000
  let alive = await groupPids()
  let electron = []
  while (Date.now() < quitUntil) {
    alive = await groupPids()
    electron = []
    for (const pid of alive) if (/Electron|desktop-host/u.test(await commandOf(pid))) electron.push(pid)
    if (electron.length === 0) break
    await delay(250)
  }
  note(`restart quit: ${String(Date.now() - quitAt)} ms, left=${electron.join(',')} restarts=${JSON.stringify(supervisorEvents(second.at).map((event) => event.event))}`)
  if (electron.length > 0) return `restart: the app did not quit in 30 s: ${electron.join(',')}`
  if (supervisorEvents(second.at).some((event) => event.event === 'restart')) return 'restart: a restart ran after the quit'
  return undefined
}

async function checkHostGiveUp(deadline) {
  const url = widgetUrl('sample')
  const widget = await findWidgetPage('sample', deadline)
  if (widget === undefined) return 'give-up: no sample widget page'
  const until = Math.min(deadline, Date.now() + 120_000)
  const installed = await installBundle(join(root, 'berberine', 'widgets', 'fixtures', 'safe-mode-widget'), deadline)
  note(`give-up install=${JSON.stringify(installed)}`)
  if (installed?.application !== 'applied') return `give-up: the test widget did not install: ${JSON.stringify(installed)}`
  const before = await pollList(widget, until, (list) => list.some((item) => item.slug === TEST_WIDGET && item.off === undefined))
  note(`give-up normal list=${JSON.stringify(before.value)}`)
  if (!before.ok) return `give-up: the test widget is not live before safe mode: ${JSON.stringify(before.value)}`
  const start = Date.now()
  for (let crash = 1; crash <= 3; crash += 1) {
    const kill = await killHost(`give-up ${String(crash)}`)
    const failedEvent = await waitForSupervisor(kill.at, (event) => event.event === 'host-failed', until)
    note(`give-up ${String(crash)} host-failed=${JSON.stringify(failedEvent)}`)
    if (failedEvent?.crashes !== crash) return `give-up: crash ${String(crash)}: ${JSON.stringify(failedEvent)}`
    const ready = await waitForSupervisor(kill.at, (event) => event.event === 'ready', until)
    if (ready === undefined) return `give-up: crash ${String(crash)}: the host did not come back`
    if (ready.safeMode !== (crash >= 2)) return `give-up: crash ${String(crash)}: safeMode ${String(ready.safeMode)}`
    if (!await waitForNewHost(kill.pid, until)) return `give-up: crash ${String(crash)}: no new host`
    if (crash === 2) {
      const reason = await checkSafeMode(widget, url, until)
      if (reason !== undefined) return `give-up: safe mode: ${reason}`
      // The plugin manager applies a bundle that replaces a workspace package at the next Host start (package-moved).
      const named = await installBundle(join(root, 'berberine', 'widgets', 'fixtures', 'built-in-name-widget'), deadline)
      note(`give-up built-in name install=${JSON.stringify(named)}`)
      if (named?.application !== 'restart-required') return `give-up: the built-in name bundle did not install: ${JSON.stringify(named)}`
    }
    if (crash === 3) {
      // Safe mode decides built-in by the module file of the row, not by its name.
      const main = await waitForRenderer(until)
      if (main === undefined) return 'give-up: crash 3: no main window'
      const named = await pollList(main, Math.min(until, Date.now() + 30_000), (list) => list.some((item) => item.slug === NAME_WIDGET && item.off?.reason === 'safe-mode'))
      note(`give-up built-in name list=${JSON.stringify(named.value)}`)
      if (!named.ok) return `give-up: safe mode let a bundle with a built-in name register: ${JSON.stringify(named.value)}`
    }
  }
  const last = await killHost('give-up 4')
  const gaveUp = await waitForSupervisor(last.at, (event) => event.event === 'give-up', until)
  note(`give-up event=${JSON.stringify(gaveUp)} ${String(last.at - start)} ms after the first kill`)
  if (gaveUp?.crashes !== 4) return `give-up: no give-up after 4 crashes: ${JSON.stringify(gaveUp)}`
  // No restart follows the give-up; the DSH fatal dialog owns the next step. 10 s is longer than the longest backoff.
  await delay(10_000)
  const after = supervisorEvents(last.at).map((event) => event.event)
  note(`give-up events after the fourth kill=${after.join(',')}`)
  if (after.includes('restart') || after.includes('ready')) return `give-up: the host restarted after the give-up: ${after.join(',')}`
  // DesktopFatalRecovery writes the crash report, then shows the dialog. Its show() logs `berberine-fatal-dialog`.
  const text = readFileSync(logPath, 'utf8')
  const dialog = /berberine-fatal-dialog (\{.*\})/u.exec(text.slice(text.indexOf('berberine-supervisor {"at":' + String(gaveUp.at))))
  note(`give-up dialog=${dialog?.[1] ?? 'none'}`)
  if (dialog === null) return 'give-up: the fatal dialog did not open after the give-up'
  let reports = []
  try { reports = readdirSync(join(appLogs, 'logs')).filter((file) => /^crash-.*-host\.log$/u.test(file)) } catch { /* no folder */ }
  note(`give-up crash reports=${reports.join(',')}`)
  if (reports.length !== 1) return `give-up: want one host crash report in the temp logs folder, got ${reports.join(',') || 'none'}`
  return undefined
}

/** Install a local bundle through pluginManager.installBundle on the host Loader. */
async function installBundle(folder, deadline) {
  return withHostLoader(deadline, async (session, loaderId) => {
    const call = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: loaderId,
      awaitPromise: true,
      returnByValue: true,
      arguments: [{ value: `file:${folder}` }],
      functionDeclaration: pinnedFunction(`async function (spec) {
        if (this.length !== 1) throw new Error("Loader instances " + this.length);
        const manager = this[0].ctx?.get?.("pluginManager") ?? this[0].ctx?.pluginManager;
        if (manager === undefined || typeof manager.installBundle !== "function") throw new Error("no pluginManager on Loader ctx");
        // The inspector call can inherit the hmr transaction store of host work in flight; leave it, as hmr.watchConfig does.
        const hmr = this[0].ctx?.get?.("hmr");
        return await (hmr === undefined ? manager.installBundle(spec) : hmr.executing.exit(() => manager.installBundle(spec)));
      }`),
    })
    if (call?.exceptionDetails) throw new Error(String(call.exceptionDetails.exception?.description ?? call.exceptionDetails.text ?? 'install failed'))
    return call?.result?.value
  })
}

/**
 * GET /api/widgets until `accept` takes the list. The request goes from the main window: a widget page has the origin
 * of its slug, and that origin answers only the API of its slug (agent_library.serving.routes).
 */
async function pollList(_widget, until, accept) {
  let last
  while (Date.now() < until) {
    try {
      const main = await waitForRenderer(until)
      if (main === undefined) throw new Error('no main window')
      const answer = JSON.parse(String(await evaluate(main.webSocketDebuggerUrl,
        "fetch('/api/widgets').then(async (response) => JSON.stringify({ status: response.status, body: await response.json() }))", until, true)))
      last = answer.body?.widgets ?? answer
      if (Array.isArray(last) && accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'evaluate failed' }
    }
    await delay(250)
  }
  return { value: last, ok: false }
}

/**
 * Safe mode: sample (built in) stays live in its window, the test widget is off with reason safe-mode,
 * and turning its row off and on through the plugin manager does not bring it back.
 */
async function checkSafeMode(widget, url, until) {
  const offIn = (list) => list.find((item) => item.slug === TEST_WIDGET)?.off?.reason === 'safe-mode'
  const sampleLive = (list) => list.some((item) => item.slug === 'sample' && item.off === undefined)
  const first = await pollList(widget, until, (list) => offIn(list) && sampleLive(list))
  note(`give-up safe mode list=${JSON.stringify(first.value)}`)
  if (!first.ok) return `the test widget is not off, or sample is not live: ${JSON.stringify(first.value)}`
  const page = await pollWidget(widget, until, (value) => value.count !== null && value.dw?.stream === 'open')
  const windows = await countPages(url)
  note(`give-up safe mode sample page=${JSON.stringify(page.value)} windows=${String(windows)}`)
  if (!page.ok || windows !== 1) return `sample is not live in its window: ${JSON.stringify(page.value)} windows=${String(windows)}`
  const offResult = await setHostPlugin(TEST_WIDGET_MODULE, false, until)
  const onResult = await setHostPlugin(TEST_WIDGET_MODULE, true, until)
  note(`give-up safe mode toggle off=${JSON.stringify(offResult)} on=${JSON.stringify(onResult)}`)
  const after = await pollList(widget, until, (list) => offIn(list))
  // From the main window: the sample page may not read the program of another slug (agent_library.serving.routes).
  const main = await waitForRenderer(until)
  if (main === undefined) return 'no main window'
  const program = JSON.parse(String(await evaluate(main.webSocketDebuggerUrl,
    `fetch('/api/widgets/${TEST_WIDGET}/program').then((response) => JSON.stringify({ status: response.status }))`, until, true)))
  note(`give-up safe mode after enable list=${JSON.stringify(after.value)} program=${JSON.stringify(program)}`)
  if (!after.ok) return `a plugin-manager enable turned the test widget on: ${JSON.stringify(after.value)}`
  if (program.status !== 404) return `the test widget answers its program route after an enable: ${String(program.status)}`
  return undefined
}

/** Kill the host as soon as it is first ready, while the main window boots. The main window must come back. */
async function checkHostBootKill(deadline) {
  let pid
  let ready
  while (Date.now() < deadline) {
    if (pid === undefined) {
      for (const candidate of await groupPids()) {
        if ((await commandOf(candidate)).includes('desktop-host')) { pid = candidate; break }
      }
    }
    ready = supervisorEvents(0).find((event) => event.event === 'ready')
    if (ready !== undefined && pid !== undefined) break
    await delay(20)
  }
  if (ready === undefined || pid === undefined) return 'boot: the host was not ready'
  hostPid = pid
  const kill = await killHost('boot')
  note(`boot: killed ${String(kill.at - ready.at)} ms after ready`)
  const until = Math.min(deadline, Date.now() + 90_000)
  const restarted = await waitForSupervisor(ready.at, (event) => event.event === 'restarted', until)
  if (restarted === undefined) return 'boot: the host did not restart'
  if (!await waitForNewHost(kill.pid, until)) return 'boot: no new host'
  const page = await waitForRenderer(until)
  if (page === undefined) return 'boot: no main window'
  const probe = await checkProbe(page, until)
  if (probe !== undefined) return `boot: the main window did not come back: ${probe}`
  const text = readFileSync(logPath, 'utf8')
  const gated = text.includes('berberine-supervisor: the main window boot failed during a Host restart')
  const dialog = text.includes('berberine-fatal-dialog')
  note(`boot: gate line=${String(gated)} fatal dialog=${String(dialog)}`)
  if (dialog) return 'boot: the fatal dialog opened'
  if (!gated) return 'boot: the kill did not meet the main window boot (no gate line), so the check did not test the boot path'
  return undefined
}

/** Gives the failure text when a supervisor event after `since` is a crash, else undefined. */
function noCrashSince(since, what) {
  const crashes = supervisorEvents(since).filter((event) => event.event === 'host-failed' || event.event === 'give-up')
  return crashes.length === 0 ? undefined : `blame: ${what}: another crash: ${JSON.stringify(crashes)}`
}

async function checkHostBlame(deadline) {
  const row = 'berberine-widget-blame-timer'
  const sample = await findWidgetPage('sample', deadline)
  if (sample === undefined) return 'blame: no sample widget page'
  const first = await pollWidget(sample, deadline, (value) => value.count !== null && value.dw?.stream === 'open')
  if (!first.ok) return `blame: no count in the sample page: ${JSON.stringify(first.value)}`
  const until = Math.min(deadline, Date.now() + 120_000)

  // The fixture is a copy, so the change below does not touch the repository.
  const fixture = join(temp, 'blame-timer')
  cpSync(join(root, 'berberine/widgets/fixtures/blame-timer'), fixture, { recursive: true })
  const start = Date.now()
  // The timer throws 1 s after the plugin loads; the install answer can be lost with the host.
  const install = await installBundle(fixture, until).catch((error) => ({ error: error instanceof Error ? error.message : 'install failed' }))
  note(`blame install=${JSON.stringify({ application: install?.application, error: install?.error })}`)
  const crash = await waitForSupervisor(start, (event) => event.event === 'host-failed', until)
  note(`blame host-failed=${JSON.stringify(crash)}`)
  if (crash === undefined) return 'blame: the timer throw did not end the host'
  const oldPid = hostPid
  if (!await waitForNewHost(oldPid, until)) return 'blame: no new host'
  const ready = await waitForSupervisor(crash.at, (event) => event.event === 'ready', until)
  note(`blame ready=${JSON.stringify(ready)}`)

  // The blamed widget shows failed with its reason; sample stays live.
  const blamed = await findWidgetPage('blame-timer', until)
  if (blamed === undefined) return 'blame: no blame-timer widget page'
  const shown = await pollWidget(blamed, until, (value) => value.state === 'state-error' && value.text.includes('the timer threw'))
  note(`blame failed page=${JSON.stringify(shown.value)}`)
  if (!shown.ok) return `blame: the blame-timer page does not show failed: ${JSON.stringify(shown.value)}`
  const live = await pollWidget(sample, until, (value) => value.count !== null && value.dw?.stream === 'open' && value.dw.streamOpens > first.value.dw.streamOpens)
  note(`blame sample=${JSON.stringify(live.value)}`)
  if (!live.ok) return `blame: the sample page is not live after the restart: ${JSON.stringify(live.value)}`
  // A blamed widget that ran again would throw within 1 s of the start.
  await delay(5_000)
  let failed = noCrashSince(crash.at + 1, 'after the restart')
  if (failed !== undefined) return failed
  if (await countPages(widgetUrl('sample')) !== 1) return 'blame: the sample window closed'
  if (ready?.safeMode !== false) return `blame: the restart is in safe mode: ${JSON.stringify(ready)}`
  if (!(crash.blamed === row || String(crash.blamed).endsWith(`:${row}`)) || crash.crashes !== 0) return `blame: the supervisor did not see a blamed crash: ${JSON.stringify(crash)}`

  // A changed file of the widget lifts the quarantine at the next start. THROW false keeps the widget alive.
  let quarantine
  try { quarantine = JSON.parse(readFileSync(join(home, 'berberine', 'quarantine.json'), 'utf8')) } catch { quarantine = undefined }
  const item = Array.isArray(quarantine) ? quarantine.find((entry) => (entry.row === row || String(entry.row).endsWith(`:${row}`))) : undefined
  note(`blame quarantine=${JSON.stringify(item)}`)
  if (typeof item?.root !== 'string') return `blame: no quarantine entry: ${JSON.stringify(quarantine)}`
  const file = join(item.root, 'index.js')
  const text = readFileSync(file, 'utf8')
  if (!text.includes('const THROW = true')) return 'blame: the installed fixture has no THROW line'
  // A rename, so a hard link into a package store stays unchanged.
  writeFileSync(`${file}.tmp`, text.replace('const THROW = true', 'const THROW = false'))
  renameSync(`${file}.tmp`, file)
  const kill = await killHost('blame lift')
  const second = await waitForSupervisor(kill.at, (event) => event.event === 'host-failed', until)
  note(`blame lift host-failed=${JSON.stringify(second)}`)
  if (second?.blamed !== null || second.crashes !== 1 || second.safeMode !== false) return `blame: the kill is not one unblamed crash: ${JSON.stringify(second)}`
  if (!await waitForNewHost(kill.pid, until)) return 'blame: no host after the change'
  const back = await pollWidget(blamed, until, (value) => value.state === null && value.text.includes('Blame timer') && value.dw?.stream === 'open')
  note(`blame lifted page=${JSON.stringify(back.value)}`)
  if (!back.ok) return `blame: the changed widget did not come back: ${JSON.stringify(back.value)}`
  const sampleBack = await pollWidget(sample, until, (value) => value.count !== null && value.dw?.stream === 'open')
  if (!sampleBack.ok) return `blame: the sample page is not live after the lift: ${JSON.stringify(sampleBack.value)}`
  await delay(3_000)
  failed = noCrashSince(second.at + 1, 'after the lift')
  if (failed !== undefined) return failed
  return undefined
}

/**
 * A minimal MCP client over plain fetch: the token handshake of mcp_readme.handshake, then JSON-RPC
 * requests to the stateless /mcp route. Gives `call(method, params)` with the JSON-RPC result.
 */
/** POST JSON from a renderer page to the host. Gives the status and the body. */
async function postFrom(page, path, body, until) {
  return JSON.parse(String(await evaluate(page.webSocketDebuggerUrl,
    `fetch(${JSON.stringify(path)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} })
      .then(async (response) => JSON.stringify({ status: response.status, body: await response.json().catch(() => null) }))`, until, true)))
}

async function checkHostWatchdog(deadline) {
  const row = 'berberine-widget-watchdog'
  const sample = await findWidgetPage('sample', deadline)
  if (sample === undefined) return 'watchdog: no sample widget page'
  const first = await pollWidget(sample, deadline, (value) => value.count !== null && value.dw?.stream === 'open')
  if (!first.ok) return `watchdog: no count in the sample page: ${JSON.stringify(first.value)}`
  const until = Math.min(deadline, Date.now() + 150_000)
  for (const name of ['watchdog-host', 'watchdog-widget']) {
    const fixture = join(temp, name)
    cpSync(join(root, 'berberine/widgets/fixtures', name), fixture, { recursive: true })
    const install = await installBundle(fixture, until)
    note(`watchdog install ${name}=${JSON.stringify({ application: install?.application })}`)
    if (install?.application !== 'applied') return `watchdog: the install of ${name} did not apply: ${JSON.stringify(install)}`
  }
  const widget = await findWidgetPage('watchdog', until)
  if (widget === undefined) return 'watchdog: no watchdog widget page'
  const ready = await pollWidget(widget, until, (value) => value.state === null && value.text.includes('Watchdog') && value.dw?.stream === 'open')
  if (!ready.ok) return `watchdog: the watchdog page is not live: ${JSON.stringify(ready.value)}`

  // parse: a long synchronous step of healthy host code. The host must live.
  const parseFrom = Date.now()
  const pid = hostPid
  // The host routes of the fixture are not widget routes, so the main window (origin app) posts them (agent_library.serving.routes).
  const main = await waitForRenderer(until)
  if (main === undefined) return 'watchdog: no main window'
  const prepared = await postFrom(main, '/api/watchdoghost/prepare', { mb: 150 }, until)
  const parsed = await postFrom(main, '/api/watchdoghost/parse', {}, until)
  await delay(3_000)
  note(`watchdog parse=${JSON.stringify({ prepared, parsed })}`)
  if (parsed.status !== 200 || prepared.body?.mb < 150) return `watchdog: the parse did not run: ${JSON.stringify({ prepared, parsed })}`
  let failed = noCrashSince(parseFrom, 'the 150 MB parse')
  if (failed !== undefined) return `watchdog: ${failed}`
  if (!await waitForHost(Math.min(until, Date.now() + 5_000)) || hostPid !== pid) return 'watchdog: the host changed during the parse'

  // spin: a loop in an action. The host must die within 2.5 s and come back.
  const sent = Date.now()
  void evaluate(widget.webSocketDebuggerUrl,
    `void fetch('/api/widgets/watchdog/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'spin' }) }).catch(() => {}); 'sent'`, until).catch(() => undefined)
  const crash = await waitForSupervisor(sent, (event) => event.event === 'host-failed', until)
  note(`watchdog host-failed=${JSON.stringify(crash)} after=${crash === undefined ? 'none' : String(crash.at - sent)} ms`)
  if (crash === undefined) return 'watchdog: the loop did not end the host'
  if (crash.at - sent > 2_500) return `watchdog: the host died ${String(crash.at - sent)} ms after the call, more than 2500 ms`
  if (!(crash.blamed === row || String(crash.blamed).endsWith(`:${row}`)) || crash.crashes !== 0) return `watchdog: the supervisor did not see a blamed crash: ${JSON.stringify(crash)}`
  if (!await waitForNewHost(pid, until)) return 'watchdog: no new host'
  const restarted = await waitForSupervisor(crash.at, (event) => event.event === 'ready', until)
  note(`watchdog ready=${JSON.stringify(restarted)}`)
  if (restarted?.safeMode !== false) return `watchdog: the restart is in safe mode: ${JSON.stringify(restarted)}`
  const shown = await pollWidget(widget, until, (value) => value.state === 'state-error' && value.text.includes('stall'))
  note(`watchdog failed page=${JSON.stringify(shown.value)}`)
  if (!shown.ok) return `watchdog: the watchdog page does not show failed: ${JSON.stringify(shown.value)}`
  const live = await pollWidget(sample, until, (value) => value.count !== null && value.dw?.stream === 'open' && value.dw.streamOpens > first.value.dw.streamOpens)
  note(`watchdog sample=${JSON.stringify(live.value)}`)
  if (!live.ok) return `watchdog: the sample page is not live after the restart: ${JSON.stringify(live.value)}`
  await delay(5_000)
  failed = noCrashSince(crash.at + 1, 'after the restart')
  if (failed !== undefined) return `watchdog: ${failed}`
  if (await countPages(widgetUrl('sample')) !== 1) return 'watchdog: the sample window closed'
  return undefined
}

async function mcpClient(deadline) {
  const portFile = join(home, 'berberine', 'mcp.json')
  while (Date.now() < deadline) {
    let info
    try { info = JSON.parse(readFileSync(portFile, 'utf8')) } catch { info = undefined }
    if (typeof info?.port === 'number' && typeof info?.nonce === 'string') {
      const base = `http://127.0.0.1:${String(info.port)}`
      const challenge = randomBytes(16).toString('base64url')
      const answer = await fetch(`${base}/mcp/token`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'smoke create', challenge }),
      }).catch(() => undefined)
      if (answer?.status === 200) {
        const issued = await answer.json()
        if (createHmac('sha256', info.nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('create: the MCP server did not prove the nonce')
        let id = 0
        const call = async (method, params) => {
          id += 1
          const response = await fetch(`${base}/mcp`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${String(issued.token)}`, 'mcp-protocol-version': '2025-06-18' },
            body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
            signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
          })
          const text = await response.text()
          const messages = (response.headers.get('content-type') ?? '').includes('text/event-stream')
            ? text.split('\n').filter((line) => line.startsWith('data:')).map((line) => JSON.parse(line.slice(5)))
            : [JSON.parse(text)]
          const reply = messages.find((message) => message?.id === id)
          if (reply === undefined) throw new Error(`create: ${method}: no reply (${String(response.status)} ${text.slice(0, 200)})`)
          if (reply.error !== undefined) throw new Error(`create: ${method}: ${JSON.stringify(reply.error)}`)
          return reply.result
        }
        await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke-create', version: '0' } })
        return call
      }
    }
    await delay(250)
  }
  throw new Error('create: no MCP token before the deadline')
}

/** One HTTP request with any headers (fetch cannot set Host) on a new connection. Gives status, headers, and text. */
function rawRequest(port, path, { method = 'POST', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method, agent: false, timeout: 10_000, headers: { connection: 'close', ...headers } }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { text += chunk })
      res.on('end', () => { resolve({ status: res.statusCode, headers: res.headers, text }) })
    })
    req.once('timeout', () => { req.destroy(new Error(`${method} ${path} timed out`)) })
    req.once('error', reject)
    req.end(body)
  })
}

function tokenBody(agent) {
  return JSON.stringify({ agent, challenge: randomBytes(16).toString('base64url') })
}

/**
 * A stdio bridge as an agent runs it: each handshake reads mcp.json again and checks the nonce proof. After a 401
 * or a connection error it does a new handshake and one retry. After a 503 it waits for Retry-After and retries.
 */
function mcpBridge(portFile, until) {
  let session
  let id = 0
  const nonces = []
  const statuses = []
  const handshake = async () => {
    const { port, nonce } = JSON.parse(readFileSync(portFile, 'utf8'))
    const challenge = randomBytes(16).toString('base64url')
    const answer = await rawRequest(port, '/mcp/token', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'smoke bridge', challenge }) })
    if (answer.status !== 200) throw new Error(`bridge: POST /mcp/token gave ${String(answer.status)}`)
    const { token, proof } = JSON.parse(answer.text)
    if (createHmac('sha256', nonce).update(challenge).digest('hex') !== proof) throw new Error('bridge: proof mismatch')
    nonces.push(nonce)
    return { port, token }
  }
  const post = async (body) => {
    session ??= await handshake()
    const answer = await rawRequest(session.port, '/mcp', {
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${session.token}`, 'mcp-protocol-version': '2025-06-18' },
      body,
    })
    statuses.push(answer.status)
    return answer
  }
  const rpc = async (method, params) => {
    id += 1
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params })
    let answer
    while (Date.now() < until) {
      try {
        answer = await post(body)
        if (answer.status === 401) throw new Error('401')
      } catch {
        session = undefined
        answer = await post(body)
      }
      if (answer.status !== 503) break
      await delay(Number(answer.headers['retry-after'] ?? '1') * 1000)
    }
    const messages = String(answer?.headers['content-type'] ?? '').includes('text/event-stream')
      ? answer.text.split('\n').filter((line) => line.startsWith('data:')).map((line) => JSON.parse(line.slice(5)))
      : [JSON.parse(answer?.text ?? 'null')]
    const reply = messages.find((message) => message?.id === id)
    if (reply?.result === undefined) throw new Error(`bridge: ${method}: ${String(answer?.status)} ${String(answer?.text).slice(0, 200)}`)
    return { result: reply.result, answer }
  }
  return {
    nonces,
    statuses,
    async tools() {
      await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke-bridge', version: '0' } })
      const listed = await rpc('tools/list', {})
      return { names: listed.result.tools.map((tool) => tool.name), answer: listed.answer }
    },
  }
}

async function checkMcpPortOwner(deadline) {
  const portFile = join(home, 'berberine', 'mcp.json')
  const want = Number(process.env.BERBERINE_MCP_PORT ?? '0')
  const until = Math.min(deadline, Date.now() + 120_000)
  const readFile = () => { try { return JSON.parse(readFileSync(portFile, 'utf8')) } catch { return undefined } }
  let file
  while (Date.now() < until && typeof (file = readFile())?.port !== 'number') await delay(250)
  note(`mcp-port file=${JSON.stringify(file === undefined ? null : { ...file, nonce: '<set>' })} hostPid=${String(hostPid)} hostHttp=${String(hostHttpPort)}`)
  if (file === undefined) return 'mcp-port: no mcp.json'
  if (want !== 0 && file.port !== want) return `mcp-port: mcp.json names port ${String(file.port)}, not BERBERINE_MCP_PORT ${String(want)}`
  if (file.port === hostHttpPort) return `mcp-port: the host listens on the port of mcp.json ${String(file.port)}`
  if (String(file.pid) === String(hostPid)) return 'mcp-port: mcp.json names the host pid, not Electron main'
  const owner = await commandOf(String(file.pid))
  if (!/Electron/u.test(owner)) return `mcp-port: the pid of mcp.json is not Electron main: ${owner.slice(0, 120)}`
  const mode = statSync(portFile).mode & 0o777
  note(`mcp-port mode=${mode.toString(8)}`)
  if (mode !== 0o600) return `mcp-port: Electron main wrote mcp.json with mode ${mode.toString(8)}, not 600`

  const bridge = mcpBridge(portFile, until)
  const first = await bridge.tools()
  note(`mcp-port tools=${first.names.join(',')}`)
  if (!first.names.includes('widget_list')) return `mcp-port: tools/list through Electron main has no widget_list: ${first.names.join(',')}`
  if (first.answer.headers['x-berberine-answer'] !== undefined) return 'mcp-port: the tools/list answer did not come from the host'

  const refused = [
    ['Origin', { origin: 'http://example.com' }],
    ['Sec-Fetch-Site', { 'sec-fetch-site': 'cross-site' }],
    ['a Host that is not loopback', { host: 'example.com' }],
  ]
  for (const [label, headers] of refused) {
    const answer = await rawRequest(file.port, '/mcp/token', { headers: { 'content-type': 'application/json', ...headers }, body: tokenBody('smoke fence') })
    note(`mcp-port fence ${label}: ${String(answer.status)} ${String(answer.headers['x-berberine-answer'])}`)
    if (answer.status !== 403 || answer.headers['x-berberine-answer'] !== 'electron-main') return `mcp-port: a request with ${label} got ${String(answer.status)}, not 403 from Electron main`
  }
  const direct = await rawRequest(hostHttpPort, '/mcp/token', { headers: { 'content-type': 'application/json' }, body: tokenBody('smoke direct') })
  note(`mcp-port direct: ${String(direct.status)} ${direct.text.slice(0, 120)}`)
  if (direct.status !== 403 || direct.headers['x-berberine-answer'] !== undefined) return `mcp-port: a request straight to the host port got ${String(direct.status)}, not 403 from the host`

  const kill = await killHost('mcp-port')
  const gap = { unavailable: 0, other: [], badRetry: 0, fileChanged: false, mayHaveRun: [] }
  let back
  while (Date.now() < until) {
    let answer
    const sent = Date.now()
    try {
      answer = await rawRequest(file.port, '/mcp/token', { headers: { 'content-type': 'application/json' }, body: tokenBody('smoke gap') })
    } catch (error) {
      gap.other.push(error instanceof Error ? error.message : 'request failed')
      await delay(100)
      continue
    }
    if (answer.status === 200) { back = Date.now(); break }
    if (answer.status === 503) {
      gap.unavailable += 1
      if (answer.headers['retry-after'] !== '1' || answer.headers['x-berberine-answer'] !== 'electron-main') gap.badRetry += 1
      const now = readFile()
      if (now?.port !== file.port || now?.pid !== file.pid) gap.fileChanged = true
    } else if (answer.status === 502 && answer.headers['retry-after'] === undefined) {
      gap.mayHaveRun.push(sent)
    } else {
      gap.other.push(String(answer.status))
    }
    await delay(50)
  }
  let gone
  for (const match of readFileSync(logPath, 'utf8').matchAll(/berberine-mcp-port (\{.*\})/g)) {
    try {
      const event = JSON.parse(match[1])
      if (event.event === 'host-gone' && event.at >= kill.at) { gone = event.at; break }
    } catch { /* a partial line */ }
  }
  note(`mcp-port gap=${JSON.stringify(gap)} host-gone after ${String(gone === undefined ? 'never' : gone - kill.at)} ms, back after ${String(back === undefined ? 'never' : back - kill.at)} ms`)
  const late = gap.mayHaveRun.filter((at) => gone === undefined || at > gone)
  if (late.length > 0) return `mcp-port: ${String(late.length)} requests got 502 after Electron main saw the host exit`
  if (back === undefined) return 'mcp-port: no 200 after the host restart'
  if (gap.unavailable === 0) return 'mcp-port: no 503 in the gap'
  if (gap.badRetry > 0) return `mcp-port: ${String(gap.badRetry)} gap answers had no Retry-After: 1 from Electron main`
  if (gap.other.length > 0) return `mcp-port: the gap gave other answers: ${gap.other.slice(0, 5).join(', ')}`
  if (gap.fileChanged) return 'mcp-port: mcp.json changed its port or pid in the gap'
  if (!await waitForNewHost(kill.pid, until)) return 'mcp-port: no new host'

  const after = readFile()
  note(`mcp-port after=${JSON.stringify(after === undefined ? null : { port: after.port, pid: after.pid, newNonce: after.nonce !== file.nonce })} hostPid=${String(hostPid)} hostHttp=${String(hostHttpPort)}`)
  if (after?.port !== file.port || after?.pid !== file.pid) return `mcp-port: mcp.json changed across the restart: port ${String(after?.port)}, pid ${String(after?.pid)}`
  if (after.nonce === file.nonce) return 'mcp-port: the nonce did not change at the new host start'
  const again = await bridge.tools()
  note(`mcp-port bridge statuses=${bridge.statuses.join(',')} handshakes=${String(bridge.nonces.length)}`)
  if (!again.names.includes('widget_list')) return 'mcp-port: the bridge did not list the tools after the restart'
  if (bridge.nonces.length !== 2 || bridge.nonces[1] !== after.nonce) return `mcp-port: the bridge did not reconnect with the new nonce (${String(bridge.nonces.length)} handshakes)`
  return undefined
}

async function checkCreate(deadline) {
  const dir = process.env.DSH_SMOKE_CREATE ?? ''
  if (!existsSync(join(dir, 'src', 'index.ts'))) return `create: no src/index.ts in ${dir}`
  const call = await mcpClient(deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const casesFile = process.env.DSH_SMOKE_CREATE_CASES ?? ''
  for (const item of casesFile === '' ? [] : JSON.parse(readFileSync(casesFile, 'utf8'))) {
    const at = Date.now()
    const answer = await tool('widget_install', { dir: item.dir })
    const error = answer.body?.error
    note(`create case ${item.dir} ms=${String(Date.now() - at)} error=${JSON.stringify(error)} warnings=${JSON.stringify(answer.body?.warnings)}`)
    if (typeof item.refuse === 'string') {
      if (!answer.isError || error?.code !== 'gate-failed' || error?.gate !== 'page-render' || !error?.diagnostics?.some((line) => line.startsWith(item.refuse))) {
        return `create: the render check did not refuse ${item.dir} with ${item.refuse}: ${JSON.stringify(answer.body)}`
      }
      if (typeof item.nextStep === 'string' && error?.nextStep?.includes(item.nextStep) !== true) return `create: the next step of ${item.dir} has no ${JSON.stringify(item.nextStep)}: ${JSON.stringify(error?.nextStep)}`
    } else {
      if (answer.isError) return `create: the case ${item.dir} did not install: ${JSON.stringify(answer.body)}`
      const missing = (item.warnings ?? []).filter((text) => !answer.body?.warnings?.some((line) => line.includes(text)))
      if (missing.length > 0) return `create: the case ${item.dir} has no warning ${JSON.stringify(missing)}: ${JSON.stringify(answer.body?.warnings)}`
      if (typeof item.shows === 'string') {
        const slug = answer.body?.slug
        const read = await pollOrigin(slug, Math.min(deadline, Date.now() + 20_000), (value) => value.url === widgetUrl(slug, 'page') && value.note === item.shows && value.notice === null)
        note(`create case ${item.dir} shows=${JSON.stringify(read.value)}`)
        if (!read.ok) return `create: the window of the case ${item.dir} does not show ${JSON.stringify(item.shows)}: ${JSON.stringify(read.value)}`
      }
      await tool('widget_remove', { slug: answer.body?.slug })
    }
  }
  const started = Date.now()
  const installed = await tool('widget_install', { dir })
  note(`create install ms=${String(Date.now() - started)} result=${JSON.stringify({ isError: installed.isError, slug: installed.body?.slug, application: installed.body?.application, error: installed.body?.error })}`)
  const slug = installed.body?.slug
  if (installed.isError || typeof slug !== 'string') return `create: widget_install failed: ${JSON.stringify(installed.body)}`
  if (existsSync(join(dir, 'page'))) {
    const render = installed.body?.gates?.find((gate) => gate.gate === 'page-render')
    note(`create page=${JSON.stringify(installed.body?.page)} render=${JSON.stringify(render)} warnings=${JSON.stringify(installed.body?.warnings)}`)
    if (render?.ok !== true) return `create: no passed render check: ${JSON.stringify(installed.body?.gates)}`
    if (installed.body?.warnings?.some((line) => line.includes('skipped'))) return `create: the render check was skipped: ${JSON.stringify(installed.body?.warnings)}`
    const page = installed.body?.page
    if (typeof page !== 'string' || !existsSync(join(page, 'index.html'))) return `create: the built page is not in the profile: ${JSON.stringify(page)}`
  }
  const hasPage = existsSync(join(dir, 'page'))
  const url = widgetUrl(slug, hasPage ? 'page' : 'shell')
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  let failed = await waitPages(url, 1, soon(), 'after widget_install')
  if (failed !== undefined) return `create: ${failed}`
  if (hasPage) {
    failed = await checkServing(slug, dir, tool, deadline)
    if (failed !== undefined) return `create: serving: ${failed}`
  }
  const added = await tool('widget_call', { slug, action: 'add', args: { by: 1 }, requestId: 'smoke-create-1' })
  if (added.isError || typeof added.body?.result?.count !== 'number') return `create: widget_call failed: ${JSON.stringify(added.body)}`
  const removed = await tool('widget_remove', { slug })
  note(`create remove result=${JSON.stringify(removed.body)}`)
  if (removed.isError) return `create: widget_remove failed: ${JSON.stringify(removed.body)}`
  failed = await waitPages(url, 0, soon(), 'after widget_remove')
  return failed === undefined ? undefined : `create: ${failed}`
}

/**
 * canvas.board: install the seed folder of the canvas over MCP, and check each call while the window is hidden, the
 * view after the Show, an edit of the operator by input events, an image drop, and the watermark.
 */
async function checkCanvas(deadline) {
  const hiddenCalls = [
    ['add', { elements: [{ type: 'rectangle', id: 'a', x: 80, y: 80, width: 160, height: 80, label: 'Start', fill: '#4263eb' }] }],
    ['add', { elements: [{ type: 'ellipse', id: 'b', x: 460, y: 80, width: 120, height: 120 }] }],
    ['add', { elements: [{ type: 'arrow', id: 'ab', from: 'a', to: 'b', label: 'next' }] }],
    ['update', { changes: [{ id: 'a', x: 80, y: 260 }] }],
    ['add', { elements: [{ type: 'text', id: 't', x: 80, y: 420, text: 'Drawn while hidden' }] }],
    ['update', { changes: [{ id: 't', text: 'Drawn while the window was hidden' }] }],
  ]
  const limitMs = 500
  const slug = 'canvas'
  const seed = join(root, 'berberine/mcp/widget/seed/canvas')
  const call = await mcpClient(deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const soon = (ms = 15_000) => Math.min(deadline, Date.now() + ms)
  const profile = join(home, 'profiles', 'desktop')
  const recordFile = join(profile, 'berberine-seed-widgets.json')
  const seedLines = () => { try { return readFileSync(logPath, 'utf8').split('\n').filter((line) => line.includes('mcp: seed: installed')) } catch { return [] } }
  const recorded = () => { try { return JSON.parse(readFileSync(recordFile, 'utf8')).seeded ?? [] } catch { return [] } }

  // canvas.ship: the app installs the canvas at its first start, with no install call, no npm registry, and the modes
  // create and library off.
  if (await waitWindowShown(slug, true, soon(120_000)) !== true) return `canvas: seed: the window of canvas did not show at the first start: ${JSON.stringify(seedLines())}`
  // The seed writes its log line after the install applies, so a moment after the window shows.
  for (const until = soon(30_000); Date.now() < until && !seedLines().some((line) => line.includes('installed canvas')); await delay(250));
  note(`canvas seed lines=${JSON.stringify(seedLines())} record=${JSON.stringify(recorded())}`)
  if (!existsSync(join(profile, 'berberine-widgets', slug, 'page', 'index.html'))) return 'canvas: seed: the profile has no built page of canvas'
  if (!recorded().includes(slug)) return `canvas: seed: the seed record does not name canvas: ${JSON.stringify(recorded())}`
  if (!seedLines().some((line) => line.includes('installed canvas'))) return `canvas: seed: the host log has no seed install of canvas: ${JSON.stringify(seedLines())}`
  const modeOff = await tool('widget_install', { dir: seed })
  if (modeOff.body?.error?.code !== 'mode-off') return `canvas: seed: with create off, widget_install of an agent did not give mode-off: ${JSON.stringify(modeOff.body)}`
  writeFileSync(join(home, 'berberine', 'settings.json'), `${JSON.stringify({ modes: { create: true, library: true } })}\n`)

  const installed = await tool('widget_install', { dir: seed })
  const render = installed.body?.gates?.find((gate) => gate.gate === 'page-render')
  note(`canvas install=${JSON.stringify({ isError: installed.isError, application: installed.body?.application, render, warnings: installed.body?.warnings, error: installed.body?.error })}`)
  if (installed.isError || installed.body?.slug !== slug) return `canvas: widget_install failed: ${JSON.stringify(installed.body)}`
  if (render?.ok !== true) return `canvas: no passed render check: ${JSON.stringify(installed.body?.gates)}`
  // The test gate notes each action whose args schema refuses {}; each other warning fails the check.
  const warnings = (installed.body?.warnings ?? []).filter((line) => !/its args schema refuses \{\}/.test(line))
  if (warnings.length > 0) return `canvas: the install gave warnings: ${JSON.stringify(warnings)}`
  if (await waitWindowShown(slug, true, soon()) !== true) return 'canvas: the window of canvas does not show after the install'
  const page = await findWidgetPage(slug, soon(), 'page')
  if (page === undefined) return `canvas: no page at ${widgetUrl(slug, 'page')}`
  const shapes = () => evaluate(page.webSocketDebuggerUrl, 'window.__dwCanvas === undefined ? null : window.__dwCanvas.shapes()', soon(5_000))
  const waitShapes = async (want, until) => {
    let count
    while (Date.now() < until) {
      count = await shapes().catch(() => null)
      if (count === want) return count
      await delay(100)
    }
    return count
  }
  if (await waitShapes(0, soon()) !== 0) return 'canvas: the board did not start empty'
  const shootPage = async () => {
    const shot = await cdpSession(page.webSocketDebuggerUrl, soon(10_000))
    try { return await decodePng((await cdpCall(shot, 'Page.captureScreenshot', { format: 'png' })).data) } finally { shot.close() }
  }
  const emptyShot = await shootPage()
  const records = async (args = {}) => (await tool('widget_call', { slug, action: 'get', args })).body?.result?.records ?? []

  const start = await tool('widget_changes', {})
  if (await mainWindowAction('hide', slug, deadline) === undefined) return 'canvas: the Hide of main gave no result'
  if (await waitWindowShown(slug, false, soon()) !== false) return 'canvas: the window of canvas did not hide'
  const timings = []
  for (const [action, args] of hiddenCalls) {
    const at = Date.now()
    const answer = await tool('widget_call', { slug, action, args })
    timings.push(Date.now() - at)
    if (answer.isError) return `canvas: ${action} failed while hidden: ${JSON.stringify(answer.body)}`
  }
  note(`canvas hidden call ms=${JSON.stringify(timings)}`)
  if (timings.some((ms) => ms > limitMs)) return `canvas: a call took more than ${String(limitMs)} ms while hidden: ${JSON.stringify(timings)}`
  const hidden = await records()
  const ids = hidden.map((record) => record.id).sort()
  if (JSON.stringify(ids) !== JSON.stringify(['a', 'ab', 'ab.label', 'b', 't'])) return `canvas: get does not hold the records of the hidden calls: ${JSON.stringify(ids)}`
  if (await windowShown(slug, deadline) !== false) return 'canvas: the window showed during the hidden calls'

  if (await mainWindowAction('show', slug, deadline) === undefined) return 'canvas: the Show of main gave no result'
  if (await waitWindowShown(slug, true, soon()) !== true) return 'canvas: the window of canvas did not show again'
  const shown = await waitShapes(hidden.length, Math.min(deadline, Date.now() + 2_000))
  note(`canvas after show shapes=${String(shown)} records=${String(hidden.length)}`)
  if (shown !== hidden.length) return `canvas: the board shows ${String(shown)} shapes 2 s after the Show, not ${String(hidden.length)}`
  // The store can hold the records while a bad record stops each frame, so the pixels must change too.
  await delay(500)
  const shownShot = await shootPage()
  let changed = 0
  if (shownShot.width === emptyShot.width && shownShot.height === emptyShot.height) {
    for (let at = 0; at < shownShot.pixels.length; at += 4) if (shownShot.pixels[at] !== emptyShot.pixels[at] || shownShot.pixels[at + 1] !== emptyShot.pixels[at + 1] || shownShot.pixels[at + 2] !== emptyShot.pixels[at + 2]) changed += 1
  }
  const share = changed / Math.max(1, shownShot.width * shownShot.height)
  note(`canvas after show pixels changed=${share.toFixed(4)} size=${String(shownShot.width)}x${String(shownShot.height)}`)
  if (share < 0.01) return `canvas: the board did not draw the shapes after the Show: ${(share * 100).toFixed(2)}% of the pixels changed`

  const session = await cdpSession(page.webSocketDebuggerUrl, soon())
  try {
    const mouse = (type, x, y, extra = {}) => cdpCall(session, 'Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra })
    await mouse('mouseMoved', 300, 480)
    await mouse('mousePressed', 300, 480, { button: 'left', buttons: 1, clickCount: 1 })
    for (let step = 1; step <= 12; step += 1) {
      await mouse('mouseMoved', 300 + step * 20, 480 + step * 4, { button: 'left', buttons: 1 })
      await delay(16)
    }
    await mouse('mouseReleased', 540, 528, { button: 'left', buttons: 0, clickCount: 1 })
  } finally {
    session.close()
  }
  let drawn = []
  for (const until = soon(5_000); Date.now() < until && drawn.length === 0; await delay(200)) drawn = (await records()).filter((record) => record.type === 'draw')
  if (drawn.length !== 1) return `canvas: the drag of the operator did not come back through get: ${JSON.stringify(drawn.map((record) => record.id))}`
  const feed = await tool('widget_changes', { since: start.body?.cursor })
  const own = (feed.body?.changes ?? []).filter((change) => change.slug === slug && change.kind === 'state')
  note(`canvas changes=${JSON.stringify(own.map((change) => [change.action, change.by]))}`)
  const byPage = own.filter((change) => change.by === 'page')
  if (byPage.length === 0 || byPage.some((change) => change.action !== 'sync')) return `canvas: widget_changes does not name the page for the sync only: ${JSON.stringify(own)}`
  if (own.filter((change) => change.action !== 'sync').some((change) => change.by === 'page')) return `canvas: an agent call is named as the page: ${JSON.stringify(own)}`

  const dropped = JSON.parse(String(await evaluate(page.webSocketDebuggerUrl, `(async () => {
    const violations = []
    document.addEventListener('securitypolicyviolation', (event) => { violations.push({ uri: event.blockedURI, directive: event.effectiveDirective }) })
    const canvas = document.createElement('canvas')
    canvas.width = 120
    canvas.height = 80
    const g = canvas.getContext('2d')
    g.fillStyle = '#e8590c'
    g.fillRect(0, 0, 120, 80)
    const blob = await new Promise((done) => { canvas.toBlob(done, 'image/png') })
    const data = new DataTransfer()
    data.items.add(new File([blob], 'smoke.png', { type: 'image/png' }))
    const target = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2, dataTransfer: data }))
    await new Promise((done) => { setTimeout(done, 1500) })
    return JSON.stringify({ target: target?.tagName ?? null, violations, watermark: document.querySelector('.qd-watermark') !== null })
  })()`, soon(), true)))
  note(`canvas drop=${JSON.stringify(dropped)}`)
  // zod probes eval at its start (allowsEval); that refusal is not of the board.
  const refused = dropped.violations.filter((item) => item.uri !== 'eval')
  if (refused.length > 0) return `canvas: the image drop gave policy errors: ${JSON.stringify(refused)}`
  if (dropped.watermark) return 'canvas: the board shows the watermark of Quickdraw'
  let image
  for (const until = soon(5_000); Date.now() < until && image === undefined; await delay(200)) {
    const all = await records({ assets: true })
    const asset = all.find((record) => record.typeName === 'asset' && String(record.src).startsWith('data:image/'))
    image = asset === undefined ? undefined : all.find((record) => record.type === 'image' && record.props?.assetId === asset.id)
  }
  if (image === undefined) return 'canvas: the dropped image did not reach the host as a data: asset and an image shape'

  // canvas.ship: after the Remove of the operator in main, a new host start does not install the canvas again.
  const removed = await hostWidgets(deadline, `async (widgets, slug) => widgets.call('main', 'remove', { slug }, { caller: 'smoke-canvas' })`, [slug])
  note(`canvas main remove=${JSON.stringify(removed)}`)
  const gone = await waitPages(widgetUrl(slug, 'page'), 0, soon(), 'after the Remove of main')
  if (gone !== undefined) return `canvas: ${gone}`
  const before = seedLines().length
  const killed = await killHost('canvas seed')
  if (!await waitForNewHost(killed.pid, soon(90_000))) return 'canvas: seed: no new host after the kill'
  for (const until = soon(90_000); Date.now() < until && seedLines().length === before; await delay(500));
  const last = seedLines().at(-1) ?? ''
  note(`canvas seed after remove=${JSON.stringify(last)}`)
  if (seedLines().length === before) return 'canvas: seed: the new host did not run the seed'
  if (!last.includes('installed none') || !last.includes('in the record before: canvas')) return `canvas: seed: the new host did not keep the canvas removed: ${last}`
  const listed = await (await mcpClient(deadline))('tools/call', { name: 'widget_list', arguments: {} })
  const slugs = (listed?.structuredContent?.widgets ?? JSON.parse(listed?.content?.[0]?.text ?? '{}').widgets ?? []).map((widget) => widget.slug)
  if (slugs.includes(slug)) return `canvas: seed: the canvas came back after the Remove of main: ${JSON.stringify(slugs)}`
  return undefined
}

/**
 * Read the one page on the widget origin of `slug`: its URL, origin, the note of the page fixture, and the notice.
 * A load gives the window a new renderer target, so the read finds the page by its origin.
 */
async function readOrigin(slug, until) {
  try {
    const prefix = `dsh-app://w-${slug}.widget/`
    const targets = (await (await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json())
      .filter((item) => item?.type === 'page' && String(item.url).startsWith(prefix) && typeof item.webSocketDebuggerUrl === 'string')
    if (targets.length !== 1) return { error: `${String(targets.length)} pages on ${prefix}` }
    const target = targets[0]
    return JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, `JSON.stringify({ url: location.href, origin: location.origin,
  note: document.querySelector('[data-brne=note]')?.textContent ?? null, notice: document.querySelector('[data-brne=page-failed]')?.textContent ?? null,
  catalog: window.__dw?.catalog ?? null, state: window.__dw?.state ?? null })`, Math.min(until, Date.now() + 3000))))
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'evaluate failed' }
  }
}

/** Poll the page on the widget origin of `slug` until `accept` takes its read. Gives the last read, and whether it was accepted. */
async function pollOrigin(slug, until, accept) {
  let last
  while (Date.now() < until) {
    last = await readOrigin(slug, until)
    if (last.error === undefined && accept(last)) return { value: last, ok: true }
    await delay(250)
  }
  return { value: last, ok: false }
}

/**
 * agent_library.serving: the window of a bundle with a page, after its install. DSH_SMOKE_CREATE_NEXT is the same
 * bundle with new page sources (its Note starts with `next: `), and DSH_SMOKE_CREATE_PLAIN is the same bundle with no
 * page/. Each step reads the one page on the widget origin of the slug.
 * - The page shows its component at the widget origin of the slug.
 * - From the page, its own program gives 200, and the program of sample gives 403.
 * - An install with new page sources shows the new page; an install with no page/ shows the shared shell.
 * - A renderer that ends two times in 60 s leaves the shared shell with the notice. A new page link ends it.
 * The window ends on the page of `dir`.
 */
/**
 * agent_library.serving: each response of a widget origin, and of the /widget/ route of the origin app, has the CSP
 * header with `frame-ancestors 'none'`: the page document, a page file, the shell document, a shell file, and the
 * emitted `frame.html` of the page fixture (DSH_SMOKE_CREATE has `page/frame.html`). Then a hidden window loads that
 * `frame.html`, which has no `<meta>` CSP and frames the page of sample: the frame must be refused.
 */
async function checkCsp(slug, ws, deadline) {
  const read = (expression, url = ws) => evaluate(url, expression, deadline, true).then((text) => JSON.parse(String(text)))
  const heads = await read(`(async () => {
    const head = async (path) => path === null ? null : (await fetch(path)).headers.get('content-security-policy')
    const frame = document.documentElement.dataset.frame ?? null
    const shellText = await (await fetch('/widget/')).text()
    const shellFile = new DOMParser().parseFromString(shellText, 'text/html').querySelector('script[src]')?.getAttribute('src') ?? null
    const pageFile = document.querySelector('script[src]')?.getAttribute('src') ?? null
    return JSON.stringify({ frame, shellFile, pageFile, page: await head(location.pathname), pageAsset: await head(pageFile),
      shell: await head('/widget/'), shellAsset: await head(shellFile), html: await head(frame) })
  })()`)
  const main = await waitForRenderer(deadline)
  const app = main === undefined ? null : await read(`fetch('/widget/').then((answer) => JSON.stringify(answer.headers.get('content-security-policy')))`, main.webSocketDebuggerUrl)
  note(`serving csp=${JSON.stringify({ ...heads, app })}`)
  const strict = (value) => typeof value === 'string' && value.includes("frame-ancestors 'none'") && value.includes("default-src 'self'")
  if (typeof heads.frame !== 'string' || !heads.frame.startsWith(`dsh-app://w-${slug}.widget/widget/${slug}/`) || !heads.frame.endsWith('.html')) return `csp: the page emitted no frame.html: ${JSON.stringify(heads.frame)}`
  for (const name of ['page', 'pageAsset', 'shell', 'shellAsset', 'html']) {
    if (!strict(heads[name])) return `csp: the ${name} response has no CSP header with frame-ancestors 'none': ${JSON.stringify(heads)}`
  }
  if (!strict(app)) return `csp: the /widget/ route of the origin app has no CSP header: ${JSON.stringify(app)}`
  const framed = JSON.parse(String(await withWidgetWindows(deadline, `async function () {
    const BrowserWindow = this.windows.get(${JSON.stringify(slug)}).window.constructor
    const window = new BrowserWindow({ show: false, width: 320, height: 300, webPreferences: { sandbox: true, contextIsolation: true } })
    const logs = []
    window.webContents.on('console-message', (event) => { logs.push(String(event.message).slice(0, 160)) })
    try {
      await window.loadURL(${JSON.stringify(heads.frame)})
      await new Promise((done) => { setTimeout(done, 2000) })
      // A refused frame keeps the URL it asked for, so each frame reports what its document is.
      const frames = []
      for (const frame of window.webContents.mainFrame.framesInSubtree) {
        const inside = await frame.executeJavaScript('JSON.stringify({ href: location.href, widget: window.__dw !== undefined })').catch((error) => JSON.stringify({ error: String(error) }))
        frames.push({ url: frame.url, ...JSON.parse(inside) })
      }
      return JSON.stringify({ frames, logs: logs.slice(0, 3) })
    } finally {
      window.destroy()
    }
  }`)))
  note(`serving frame=${JSON.stringify(framed)}`)
  if (framed.frames[0]?.href !== heads.frame) return `csp: frame.html did not load: ${JSON.stringify(framed)}`
  if (framed.frames.length < 2) return `csp: frame.html made no frame: ${JSON.stringify(framed)}`
  if (framed.frames.some((frame) => frame.widget === true || String(frame.href).startsWith('dsh-app://w-sample.widget/'))) return `csp: frame.html framed the page of sample: ${JSON.stringify(framed)}`
  return undefined
}

async function checkServing(slug, dir, tool, deadline) {
  const next = process.env.DSH_SMOKE_CREATE_NEXT ?? ''
  const plain = process.env.DSH_SMOKE_CREATE_PLAIN ?? ''
  if (next === '' || plain === '') return 'DSH_SMOKE_CREATE_NEXT and DSH_SMOKE_CREATE_PLAIN must be set for a bundle with page/'
  const soon = () => Math.min(deadline, Date.now() + 20_000)
  const pageUrl = widgetUrl(slug, 'page')
  const origin = `dsh-app://w-${slug}.widget`
  const target = await findWidgetPage(slug, deadline, 'page')
  if (target === undefined) return `no window at ${pageUrl}`
  const onPage = (prefix) => (value) => value.url === pageUrl && value.origin === origin && typeof value.note === 'string'
    && (prefix === undefined ? !value.note.startsWith('next: ') : value.note.startsWith(prefix)) && value.notice === null
  // A replace ends the old entry and promotes the new one, so the runtime sends removed and added, and Electron main
  // opens a new window (widget_fv.replace). The note logs the BrowserWindow id of each step.
  const windowId = `function () { return this.windows.get(${JSON.stringify(slug)})?.window?.id ?? null }`
  const step = async (label, accept) => {
    const read = await pollOrigin(slug, soon(), accept)
    note(`serving ${label}=${JSON.stringify(read.value)} window=${String(await withWidgetWindows(deadline, windowId))}`)
    return read.ok ? undefined : `${label}: ${JSON.stringify(read.value)}`
  }
  const install = async (label, from) => {
    const answer = await tool('widget_install', { dir: from })
    note(`serving install ${label} error=${JSON.stringify(answer.body?.error)} page=${JSON.stringify(answer.body?.page)}`)
    return answer.isError ? `install ${label}: ${JSON.stringify(answer.body?.error)}` : undefined
  }
  let failed = await step('page', onPage())
  if (failed !== undefined) return failed

  const ws = (await findWidgetPage(slug, deadline, 'page'))?.webSocketDebuggerUrl
  const statuses = ws === undefined ? undefined : JSON.parse(String(await evaluate(ws, `Promise.all([
    fetch('/api/widgets/${slug}/program'), fetch('/api/widgets/sample/program'),
  ]).then((answers) => JSON.stringify(answers.map((answer) => answer.status)))`, deadline, true)))
  note(`serving scope own,other=${JSON.stringify(statuses)}`)
  if (statuses?.[0] !== 200 || statuses?.[1] !== 403) return `scope: the program of ${slug} and of sample gave ${JSON.stringify(statuses)}, want [200,403]`

  failed = await checkCsp(slug, ws, deadline)
  if (failed !== undefined) return failed

  failed = await install('next', next) ?? await step('next page', onPage('next: '))
  if (failed !== undefined) return failed
  const shellUrl = widgetUrl(slug, 'shell')
  failed = await install('plain', plain) ?? await step('shared shell', (value) => value.url === shellUrl && value.origin === origin && value.catalog === 'shadcn-widgets@1' && value.notice === null)
  if (failed !== undefined) return failed
  failed = await install('page again', dir) ?? await step('page again', onPage())
  if (failed !== undefined) return failed

  const crash = `function () { const entry = this.windows.get(${JSON.stringify(slug)}); entry.page.webContents.forcefullyCrashRenderer(); return true }`
  const failures = `function () { return this.windows.get(${JSON.stringify(slug)})?.failures?.length ?? -1 }`
  await withWidgetWindows(deadline, crash)
  // The count comes first: once it is 1, the dead renderer is gone and the window loads the page one more time.
  let count
  const counted = soon()
  while (Date.now() < counted && (count = await withWidgetWindows(deadline, failures)) !== 1) await delay(100)
  note(`serving failures after one crash=${String(count)}`)
  if (count !== 1) return `after one crash, Electron main counts ${String(count)} failures, want 1`
  failed = await step('after one crash', onPage())
  if (failed !== undefined) return failed
  await withWidgetWindows(deadline, crash)
  const failedUrl = widgetUrl(slug, 'failed')
  failed = await step('after two crashes', (value) => value.url === failedUrl && value.origin === origin && value.catalog === 'shadcn-widgets@1'
    && typeof value.notice === 'string' && value.notice.includes('failed'))
  if (failed !== undefined) return failed
  // The window keeps the notice until the page state changes. A new stamp of the slug, with no replace, must load the
  // page again in the same window. Main gets the stamp the way the IPC message gives it, with only the stamp changed.
  const before = await withWidgetWindows(deadline, windowId)
  await withWidgetWindows(deadline, `function () {
    const pages = new Map(this.pages.pages)
    pages.set(${JSON.stringify(slug)}, pages.get(${JSON.stringify(slug)}) + '-smoke')
    this.setPages({ root: this.pages.root, pages })
    return true
  }`)
  failed = await step('page in the same window after the notice', onPage())
  if (failed !== undefined) return failed
  const after = await withWidgetWindows(deadline, windowId)
  if (typeof before !== 'number' || after !== before) return `the page change after the notice used window ${String(after)}, not the window ${String(before)} that showed the notice`
  // A new link from an install (a replace opens a new window) also shows the page.
  failed = await install('next after the notice', next) ?? await step('next page after the notice', onPage('next: '))
  if (failed !== undefined) return failed
  return await install('page at the end', dir) ?? await step('page at the end', onPage())
}

async function checkLog(deadline) {
  const folder = join(home, 'berberine')
  const tokenRequest = (port) => rawRequest(port, '/mcp/token', { headers: { 'content-type': 'application/json' }, body: tokenBody('smoke log') })
  let port
  while (port === undefined && Date.now() < deadline) {
    let named
    try { named = JSON.parse(readFileSync(join(folder, 'mcp.json'), 'utf8')).port } catch { named = undefined }
    const ready = typeof named === 'number' ? await tokenRequest(named).catch(() => undefined) : undefined
    if (ready?.status === 200) port = named
    else await delay(500)
  }
  if (port === undefined) return 'log: the MCP port gave no token'
  chmodSync(folder, 0o500)
  let refused
  try {
    refused = await tokenRequest(port)
  } finally {
    chmodSync(folder, 0o700)
  }
  if (refused.status !== 500) return `log: the token request with a read-only folder gave ${String(refused.status)}, not 500`
  const until = Math.min(deadline, Date.now() + 5_000)
  while (Date.now() < until) {
    const line = readFileSync(logPath, 'utf8').split('\n').find((text) => TOKEN_LOG_LINE.test(text))
    if (line !== undefined) {
      note(`log found=${JSON.stringify(line)}`)
      return undefined
    }
    await delay(100)
  }
  return 'log: the output of the app has no ctx.logger line of @berberine/mcp'
}

async function checkWidget(page, deadline) {
  const slug = process.env.DSH_SMOKE_WIDGET
  const widget = await findWidgetPage(slug, deadline)
  if (widget === undefined) return `widget: no page for ${slug}`
  const first = await pollWidget(widget, deadline, (value) => value.count !== null && value.dw?.stream === 'open')
  note(`widget first=${JSON.stringify(first.value)}`)
  if (!first.ok) return `widget: no count in the page: ${JSON.stringify(first.value)}`
  // The main window posts add, so the widget page learns of it only from its stream.
  const posted = await evaluate(page.webSocketDebuggerUrl, `fetch('/api/widgets/${encodeURIComponent(slug)}/call', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'add', args: { by: 1 } }),
  }).then(async (response) => JSON.stringify({ status: response.status, body: await response.json() }))`, deadline, true)
  note(`widget add=${String(posted)}`)
  const answer = JSON.parse(String(posted))
  const expected = answer.body?.result?.count
  if (answer.status !== 200 || typeof expected !== 'number') return `widget: add failed: ${String(posted)}`
  const shown = await pollWidget(widget, Math.min(deadline, Date.now() + 10_000), (value) => value.count === String(expected))
  note(`widget after-add=${JSON.stringify(shown.value)}`)
  if (!shown.ok) return `widget: the page did not show count ${String(expected)}: ${JSON.stringify(shown.value)}`
  // A new program: the page must load it again on the `program` frame.
  const title = `smoke program ${Date.now().toString(36)}`
  const written = await hostWidgets(deadline, '(widgets, slug, text) => widgets.setProgram(slug, text, { by: "smoke" })', [slug, widgetProgram(title)])
  note(`widget setProgram=${JSON.stringify(written)}`)
  const reloaded = await pollWidget(widget, Math.min(deadline, Date.now() + 10_000), (value) => value.text.includes(title) && value.count === String(expected))
  note(`widget after-program=${JSON.stringify({ ...reloaded.value, text: reloaded.value?.text?.slice(0, 120) })}`)
  if (!reloaded.ok) return `widget: the page did not show the new program "${title}": ${JSON.stringify(reloaded.value?.dw ?? reloaded.value)}`
  return checkWidgetRemoved(page, deadline)
}

/**
 * Register a second widget, find the window that Electron main opens for it (with a bar chart of two bars),
 * end the registration, and check the removed state. Electron main closes the widget window on `removed`, so the
 * check cuts the events stream of main first: the window stays, and its page gets `removed` from its own stream.
 * (The page can not be read in an iframe of the main window: the widget routes answer with `frame-ancestors 'none'`.)
 * Then the stream of main opens again, and its `hello` closes the window.
 */
async function checkWidgetRemoved(_main, deadline) {
  const slug = `smoke-removed-${Date.now().toString(36)}`
  const title = `removable ${slug}`
  await hostWidgets(deadline, `(widgets, slug, title) => {
    globalThis.__berberineSmokeRemove = widgets.register({ slug, title, initialState: {},
      program: 'root = Card([CardHeader("' + title + '"), BarChart(["a", "b"], [Series("n", [1, 2])])])', actions: [] })
    return true
  }`, [slug, title])
  const page = await findWidgetPage(slug, deadline)
  if (page === undefined) return `widget removed: no window for ${slug}`
  const ready = await pollWidget(page, Math.min(deadline, Date.now() + 15_000), (value) => value.text.includes(title) && value.dw?.stream === 'open' && value.chart === 2)
  note(`widget second=${JSON.stringify({ ...ready.value, text: ready.value?.text?.slice(0, 120) })}`)
  if (!ready.ok) return `widget removed: the page of ${slug} did not load with its bar chart: ${JSON.stringify({ ...ready.value, text: undefined })}`
  const hellos = await withWidgetWindows(deadline, countHellos())
  await withWidgetWindows(deadline, pauseStream())
  try {
    await hostWidgets(deadline, 'async () => { await globalThis.__berberineSmokeRemove(); delete globalThis.__berberineSmokeRemove; return true }', [])
    const removed = await pollWidget(page, Math.min(deadline, Date.now() + 10_000), (value) => value.state === 'state-removed')
    if (!removed.ok) return `widget removed: no removed state: ${JSON.stringify(removed.value?.dw ?? removed.value)}`
    // A page that opens the stream again would log connect and closed after removed within this wait (backoff 250 ms).
    await delay(3000)
    const after = await pollWidget(page, Math.min(deadline, Date.now() + 5000), () => true)
    const events = after.value?.dw?.events ?? []
    const tail = events.slice(events.lastIndexOf('removed') + 1)
    note(`widget removed events=${JSON.stringify(events)} state=${String(after.value?.state)}`)
    if (after.value?.state !== 'state-removed') return `widget removed: the removed state did not stay: ${String(after.value?.state)}`
    if (tail.length > 0) return `widget removed: the page kept using the stream after removed: ${JSON.stringify(tail)}`
  } finally {
    await withWidgetWindows(deadline, resumeStream())
  }
  const hello = await waitHello(hellos, Math.min(deadline, Date.now() + 15_000))
  if (hello !== undefined) return `widget removed: ${hello}`
  const closed = await waitPages(widgetUrl(slug), 0, Math.min(deadline, Date.now() + 10_000), 'the window of the removed widget')
  return closed ?? checkSlugOrigins(deadline)
}

/**
 * agent_library.serving.origins: a slug that starts with `xn--`, a slug that ends with `-`, and a slug of 63 characters
 * each get a window that loads at the widget origin of the slug. The check registers each widget over the Loader,
 * finds its window, reads its program and its stream, and ends the registration.
 */
async function checkSlugOrigins(deadline) {
  for (const slug of ['xn--abc', 'a-', 'o'.repeat(63)]) {
    const title = `origin ${slug.slice(0, 12)}`
    await hostWidgets(deadline, `(widgets, slug, title) => {
      globalThis.__berberineSmokeOrigin = widgets.register({ slug, title, initialState: {}, program: 'root = Card([CardHeader("' + title + '")])', actions: [] })
      return true
    }`, [slug, title])
    const page = await findWidgetPage(slug, Math.min(deadline, Date.now() + 15_000))
    const read = page === undefined ? undefined : await pollWidget(page, Math.min(deadline, Date.now() + 15_000), (value) => value.text.includes(title) && value.dw?.stream === 'open')
    let origin
    if (page !== undefined) origin = await evaluate(page.webSocketDebuggerUrl, 'location.origin', deadline)
    note(`origins ${slug} page=${String(page?.url)} origin=${String(origin)} ok=${String(read?.ok)}`)
    await hostWidgets(deadline, 'async () => { await globalThis.__berberineSmokeOrigin(); delete globalThis.__berberineSmokeOrigin; return true }', [])
    if (page === undefined) return `origins: no window at ${widgetUrl(slug)}`
    if (read?.ok !== true) return `origins: the window of ${slug} did not load: ${JSON.stringify({ ...read?.value, text: read?.value?.text?.slice(0, 80) })}`
    if (origin !== `dsh-app://w-${slug}.widget`) return `origins: the page of ${slug} has the origin ${String(origin)}`
    const closed = await waitPages(widgetUrl(slug), 0, Math.min(deadline, Date.now() + 10_000), `the window of ${slug}`)
    if (closed !== undefined) return closed
  }
  return undefined
}

/** Read the page of main: the core diagnostics, the problems that it shows, and each widget row. */
function mainReadExpression() {
  return `JSON.stringify({
  dw: window.__dw === undefined ? null : { catalog: window.__dw.catalog, state: window.__dw.state, stream: window.__dw.stream, streamOpens: window.__dw.streamOpens, refreshes: window.__dw.refreshes, errors: window.__dw.errors },
  problems: [...document.querySelectorAll('[data-brne=state-error], [data-brne=query-error], [data-brne=main-problem], [data-brne=control-error]')].map((node) => node.textContent),
  tabs: [...document.querySelectorAll('[data-brne=tab]')].map((node) => node.textContent),
  rows: [...document.querySelectorAll('[data-brne=widget-row]')].map((row) => ({
    slug: row.dataset.slug,
    open: row.dataset.open,
    rev: row.querySelector('[data-brne=state-rev]')?.dataset.rev ?? null,
    status: row.querySelector('[data-brne=status]')?.dataset.kind ?? null,
    viewer: row.querySelector('[data-brne=state-viewer]') !== null,
    turnOff: row.querySelector('[data-brne=turn-off]') !== null,
    turnOn: row.querySelector('[data-brne=turn-on]') !== null,
    remove: row.querySelector('[data-brne=remove]') !== null,
    window: row.querySelector('[data-brne=window]')?.dataset.window ?? null,
    windowText: row.querySelector('[data-brne=window]')?.textContent ?? null,
    show: row.querySelector('[data-brne=show]') !== null,
    hide: row.querySelector('[data-brne=hide]') !== null,
    layer: row.querySelector('[data-brne=layer]')?.dataset.layer ?? null,
    layerSwitch: row.querySelector('[data-brne=layer-switch]')?.getAttribute('aria-checked') ?? null,
    locked: row.querySelector('[data-brne=lock]')?.dataset.locked ?? null,
    lockSwitch: row.querySelector('[data-brne=lock-switch]')?.getAttribute('aria-checked') ?? null,
    position: row.querySelector('[data-brne=position]')?.dataset.position ?? null,
    resetDisabled: row.querySelector('[data-brne=reset-position]')?.disabled ?? null,
    busy: row.querySelector('[data-brne=row-busy]') !== null,
  })),
})`
}

/**
 * main_widget.smoke_main_flaky: the state of the panel page for the failure text of a step that waits on the row of
 * sample. The page drops each change frame while it is hidden (main_widget.refresh.open), and gets no frame while its
 * stream is down. Gives the visibility of the page, the state of its stream, its last 20 events, and the shown state of
 * the panel window.
 */
async function mainPanelState(target, deadline) {
  const page = await evaluate(target.webSocketDebuggerUrl, `JSON.stringify({
    visibility: document.visibilityState,
    stream: window.__dw?.stream ?? null,
    streamOpens: window.__dw?.streamOpens ?? null,
    events: window.__dw?.events.slice(-20) ?? null,
  })`, deadline).then((text) => JSON.parse(String(text))).catch((error) => ({ pageError: error instanceof Error ? error.message : String(error) }))
  const bar = await withMenuBar(deadline, menuBarReadDeclaration()).catch((error) => ({ error: error instanceof Error ? error.message : String(error) }))
  const panel = bar.panel === undefined ? { error: bar.error ?? 'no menu bar read' } : bar.panel === null ? null : { visible: bar.panel.visible, focused: bar.panel.focused }
  return { ...page, panel }
}

/** Whether the floating window of `slug` shows in Electron main, or null when it has no window. */
function windowShown(slug, deadline) {
  return withWidgetWindows(deadline, `function () {
    const entry = this.windows.get(${JSON.stringify(slug)})
    return entry === undefined || entry.window.isDestroyed() ? null : entry.window.isVisible()
  }`)
}

/** Poll until the floating window of `slug` shows (`want` true) or is hidden (false). Gives the last value. */
async function waitWindowShown(slug, want, until) {
  let shown
  while (Date.now() < until) {
    shown = await windowShown(slug, until)
    if (shown === want) return shown
    await delay(200)
  }
  return shown
}

/** Poll the page of main until `accept` takes the read value. */
async function pollMain(target, until, accept) {
  let last
  while (Date.now() < until) {
    try {
      last = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, mainReadExpression(), until)))
      if (accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'evaluate failed' }
    }
    await delay(250)
  }
  return { value: last, ok: false }
}

/** Click the first element at `selector` in the page of main. Gives false when there is none. */
async function clickMain(target, selector, deadline) {
  return evaluate(target.webSocketDebuggerUrl, `(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (node === null) return false; node.click(); return true })()`, deadline)
}

/**
 * main_widget.refresh: a wrapper of fetch in the page of main that counts each call of an action of main by its name, in
 * window.__dwSmokeCalls. A second run of it keeps the wrapper and sets the counts to zero.
 */
function countCallsSource() {
  return `(() => {
  if (window.__dwSmokeCalls === undefined) {
    const native = window.fetch
    window.fetch = (input, init) => {
      if (String(input).includes('/call')) {
        let action = '?'
        try { action = JSON.parse(String(init?.body ?? '{}')).action ?? '?' } catch {}
        window.__dwSmokeCalls[action] = (window.__dwSmokeCalls[action] ?? 0) + 1
      }
      return native(input, init)
    }
  }
  window.__dwSmokeCalls = {}
  return true
})()`
}

/** The counts of countCallsSource() in the page of main. */
async function countedCalls(target, deadline) {
  return JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, 'JSON.stringify(window.__dwSmokeCalls ?? null)', deadline)))
}

/**
 * main_widget.refresh.prefetch: a pointer on the head of the row of `slug` reads the query widget before a click opens
 * the row. React makes onPointerEnter from a pointerover that comes from outside the row. Then a click opens the row,
 * and the open row shows its state rev. Gives the failure text, or undefined.
 */
async function openRowWithPrefetch(target, slug, deadline) {
  const head = `[data-brne=widget-row][data-slug=${slug}] [data-brne=row-toggle]`
  await evaluate(target.webSocketDebuggerUrl, countCallsSource(), deadline)
  const entered = await evaluate(target.webSocketDebuggerUrl, `(() => {
    const node = document.querySelector(${JSON.stringify(head)})
    if (node === null) return false
    node.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, relatedTarget: document.body, pointerType: 'mouse' }))
    return true
  })()`, deadline)
  if (entered !== true) return `main: no head of the row of ${slug}`
  let calls
  for (const until = Math.min(deadline, Date.now() + 5000); Date.now() < until; await delay(100)) {
    calls = await countedCalls(target, deadline)
    if ((calls?.widget ?? 0) > 0) break
  }
  const closedRow = (await pollMain(target, Date.now() + 1000, () => true)).value?.rows?.find((row) => row.slug === slug)
  note(`main prefetch ${slug} calls=${JSON.stringify(calls)} row=${JSON.stringify(closedRow)}`)
  if ((calls?.widget ?? 0) === 0) return `main: a pointer on the row of ${slug} did not read the query widget: ${JSON.stringify(calls)}`
  if (closedRow?.open !== 'false') return `main: the row of ${slug} opened before the click: ${JSON.stringify(closedRow)}`
  if (await clickMain(target, head, deadline) !== true) return `main: no toggle in the row of ${slug}`
  const opened = await pollMain(target, Math.min(deadline, Date.now() + 10_000), (value) => value.rows?.find((row) => row.slug === slug)?.open === 'true' && /^\d+$/u.test(value.rows.find((row) => row.slug === slug).rev ?? ''))
  if (!opened.ok) return `main: the open row of ${slug} shows no state rev: ${JSON.stringify(opened.value?.rows?.find((row) => row.slug === slug) ?? opened.value)}`
  return undefined
}

/**
 * main_widget.refresh.open: with the panel closed, ten state writes of sample, 300 ms apart so that each one gets its own
 * frame, give the page of main no query call. Gives the failure text and the rev of the last write.
 */
async function checkClosedPanelReads(target, deadline) {
  await delay(500)
  await evaluate(target.webSocketDebuggerUrl, countCallsSource(), deadline)
  const visibility = await evaluate(target.webSocketDebuggerUrl, 'document.visibilityState', deadline)
  let written
  for (let i = 0; i < 10; i += 1) {
    written = await hostWidgets(deadline, `async (widgets) => {
      await widgets.update('sample', (state) => ({ count: state.count + 1 }), { by: 'smoke-main-closed' })
      return widgets.get('sample').rev
    }`, [])
    await delay(300)
  }
  await delay(1000)
  const calls = await countedCalls(target, deadline)
  const dropped = await evaluate(target.webSocketDebuggerUrl, "(window.__dw?.events ?? []).filter((event) => event === 'drop:data').length", deadline)
  note(`main closed panel visibility=${String(visibility)} written=${String(written)} calls=${JSON.stringify(calls)} dropped=${String(dropped)}`)
  if (visibility !== 'hidden') return { failed: `main: the page of the closed panel has document.visibilityState ${String(visibility)}` }
  if (calls === null || Object.keys(calls).length > 0) return { failed: `main: while the panel was closed, the page called ${JSON.stringify(calls)}` }
  if (!(dropped > 0)) return { failed: 'main: while the panel was closed, the page got no change frame to drop, so the check proves nothing' }
  return { written }
}

/** Save a PNG of the open panel with webContents.capturePage(), through capturePageRetry. Gives the path. */
async function shootMain(name, deadline, folder = MAIN_SHOTS) {
  const data = await withMenuBar(deadline, `async function () {
    ${capturePageRetry.toString()}
    const image = await capturePageRetry(this.panel.webContents)
    return image.isEmpty() ? null : image.toPNG().toString('base64')
  }`)
  if (typeof data !== 'string') throw new Error(`main: the capture of ${name} is empty`)
  await mkdir(folder, { recursive: true })
  const path = join(folder, name)
  writeFileSync(path, Buffer.from(data, 'base64'))
  note(`main screenshot=${path} bytes=${String(Math.round(data.length * 3 / 4))}`)
  return path
}

/**
 * fanout_query_blocks_writes: 100 state writes of sample in a row, then a burst of 100 parallel writes, timed in the host.
 * Gives the time of the writes in a row, the failures of the burst, and the first failure text.
 */
function sampleWrites(deadline) {
  return hostWidgets(deadline, `async (widgets) => {
    const add = (by) => widgets.update('sample', (state) => ({ count: state.count + 1 }), { by })
    const started = Date.now()
    for (let i = 0; i < 100; i += 1) await add('smoke-main-row')
    const sequentialMs = Date.now() - started
    const burst = await Promise.allSettled(Array.from({ length: 100 }, () => add('smoke-main-burst')))
    const failed = burst.filter((result) => result.status === 'rejected').map((result) => String(result.reason?.message ?? result.reason))
    return { sequentialMs, burstMs: Date.now() - started - sequentialMs, failures: failed.length, first: failed[0] ?? null }
  }`, [])
}

/**
 * With the page of main open, the writes must stay fast: the writes in a row take at most 3 times the time with the page
 * closed (a floor of 200 ms keeps a tiny baseline from failing on noise), and the burst gives no failure. The frames to
 * main are merged (one in 250 ms), so the page refreshes at most once for each 250 ms of writes, plus the trailing frame.
 */
async function checkMainWrites(target, closed, deadline) {
  const refreshes = async () => JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, mainReadExpression(), deadline))).dw?.refreshes ?? 0
  const before = await refreshes()
  const open = await sampleWrites(deadline)
  await delay(800)
  const counted = await refreshes() - before
  const limitMs = 3 * Math.max(closed.sequentialMs, 200)
  const maxRefreshes = Math.floor((open.sequentialMs + open.burstMs) / 250) + 3
  note(`main writes closed=${JSON.stringify(closed)} open=${JSON.stringify(open)} refreshes=${String(counted)} limitMs=${String(limitMs)} maxRefreshes=${String(maxRefreshes)}`)
  if (closed.failures > 0) return `main: with the page closed, ${String(closed.failures)} of 100 parallel writes failed: ${String(closed.first)}`
  if (open.failures > 0) return `main: with the page open, ${String(open.failures)} of 100 parallel writes failed: ${String(open.first)}`
  if (open.sequentialMs > limitMs) return `main: with the page open, 100 writes in a row took ${String(open.sequentialMs)} ms, more than ${String(limitMs)} ms (3 times ${String(closed.sequentialMs)} ms closed)`
  if (counted > maxRefreshes) return `main: the page refreshed ${String(counted)} times for 200 writes, more than ${String(maxRefreshes)}: the frames to main are not merged`
  return undefined
}

/**
 * A wrapper of EventSource for the page of main: `cut()` closes each stream as a drop of the connection does, and
 * `blocked` sends each new stream to a path that has no stream, so it fails and the page backs off and retries.
 */
function streamCutSource() {
  return `(() => {
  const Native = window.EventSource
  const control = { blocked: false, live: new Set() }
  control.cut = () => { for (const source of [...control.live]) { source.close(); source.dispatchEvent(new Event('error')) } }
  window.__dwSmokeStream = control
  window.EventSource = class extends Native {
    constructor(url, init) {
      const text = String(url)
      super(control.blocked ? text.replace(/\\/stream(?=$|\\?)/, '/smoke-blocked') : text, init)
      control.live.add(this)
    }
    close() { control.live.delete(this); super.close() }
  }
})()`
}

/**
 * hello_catchup_unchecked: the page of main loads again with streamCutSource(). The check cuts the stream of main and
 * keeps it down, writes sample, and checks that the row keeps the old rev: the frame of that write reached no stream.
 * Then the stream opens again. Its `hello` names only the rev of main, so only the `data` frame after the `hello` can
 * bring the new rev of sample into the row.
 */
async function checkMainCatchUp(target, deadline) {
  const soon = () => Math.min(deadline, Date.now() + 20_000)
  const sampleRow = (value) => value.rows?.find((row) => row.slug === 'sample')
  const session = await cdpSession(target.webSocketDebuggerUrl, deadline)
  let ready
  try {
    await cdpCall(session, 'Page.enable', {})
    await cdpCall(session, 'Page.addScriptToEvaluateOnNewDocument', { source: streamCutSource() })
    await cdpCall(session, 'Page.reload', {})
    // The session stays open until the new document runs the script.
    ready = await pollMain(target, soon(), (value) => value.dw?.stream === 'open' && sampleRow(value) !== undefined)
  } finally {
    session.close()
  }
  // The new page has the row closed: the open row reads the query widget, and shows the rev.
  if (ready.ok) {
    if (await clickMain(target, '[data-brne=widget-row][data-slug=sample] [data-brne=row-toggle]', deadline) !== true) return 'main catch-up: no toggle in the row of sample'
    ready = await pollMain(target, soon(), (value) => sampleRow(value)?.open === 'true' && /^\d+$/u.test(sampleRow(value)?.rev ?? ''))
  }
  const wrapped = await evaluate(target.webSocketDebuggerUrl, "typeof window.__dwSmokeStream?.cut === 'function'", deadline)
  note(`main catch-up ready=${JSON.stringify(sampleRow(ready.value ?? {}))} wrapped=${String(wrapped)}`)
  if (!ready.ok || wrapped !== true) return `main catch-up: the page did not load again with the stream wrapper: ${JSON.stringify(ready.value)}`
  const opensBefore = ready.value.dw.streamOpens ?? 0
  const revBefore = sampleRow(ready.value).rev
  await evaluate(target.webSocketDebuggerUrl, 'window.__dwSmokeStream.blocked = true; window.__dwSmokeStream.cut(); true', deadline)
  await delay(300)
  const written = await hostWidgets(deadline, `async (widgets) => {
    await widgets.update('sample', (state) => ({ count: state.count + 1 }), { by: 'smoke-main-catch-up' })
    return widgets.get('sample').rev
  }`, [])
  // The frame to main trails a change by 250 ms. With the stream down, it reaches no page.
  await delay(1000)
  const down = await pollMain(target, soon(), () => true)
  note(`main catch-up down=${JSON.stringify({ row: sampleRow(down.value), stream: down.value?.dw?.stream, written })}`)
  if (sampleRow(down.value)?.rev !== revBefore) return `main catch-up: the row changed while the stream was down, so the check proves nothing: ${JSON.stringify(sampleRow(down.value))}`
  await evaluate(target.webSocketDebuggerUrl, 'window.__dwSmokeStream.blocked = false; true', deadline)
  const back = await pollMain(target, soon(), (value) => sampleRow(value)?.rev === String(written))
  note(`main catch-up back=${JSON.stringify({ row: sampleRow(back.value), dw: back.value?.dw })}`)
  if (!back.ok) return `main catch-up: after the stream came back, the row of sample did not show rev ${String(written)}: ${JSON.stringify(sampleRow(back.value) ?? back.value)}`
  if ((back.value.dw?.streamOpens ?? 0) <= opensBefore) return `main catch-up: the row changed, but the stream did not open again: ${JSON.stringify(back.value.dw)}`
  return undefined
}

/** Read the menu bar of Electron main: its pid, the Dock state, the icon, the menu, and the panel. */
function menuBarReadDeclaration() {
  return `function () {
    const panel = this.panel
    return {
      pid: process.pid,
      execPath: process.execPath,
      dock: this.menubar.app.dock?.isVisible() ?? null,
      tray: { destroyed: this.tray.isDestroyed(), bounds: this.tray.getBounds() },
      items: this.contextMenu.items.filter((item) => item.type !== 'separator').map((item) => item.label),
      panel: panel === undefined || panel.isDestroyed() ? null : {
        visible: panel.isVisible(), focused: panel.isFocused(), bounds: panel.getBounds(), url: panel.webContents.getURL(),
        loading: panel.webContents.isLoading(), origin: panel.webContents.mainFrame.origin,
        allSpaces: panel.isVisibleOnAllWorkspaces(), resizable: panel.isResizable(),
      },
    }
  }`
}

/** Poll the menu bar until `accept` takes the read value. */
async function pollMenuBar(until, accept) {
  let last
  while (Date.now() < until) {
    try {
      last = await withMenuBar(until, menuBarReadDeclaration())
      if (accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'menu bar read failed' }
    }
    await delay(150)
  }
  return { value: last, ok: false }
}

/**
 * The Dock has no icon: macOS lists Electron main as a UIElement app (`lsappinfo`), and app.dock.isVisible() is false.
 * Gives the failure text, or undefined.
 */
async function checkNoDock(state, when) {
  const info = await capture('lsappinfo', ['info', String(state.pid)])
  const type = /type="(\w+)"/u.exec(info.stdout)?.[1]
  note(`main dock ${when}: lsappinfo type=${String(type)} app.dock.isVisible=${String(state.dock)}`)
  if (type !== 'UIElement' || state.dock !== false) return `main: the Dock has an icon ${when}: lsappinfo type ${String(type)}, app.dock.isVisible ${String(state.dock)}`
  return undefined
}

/** The pid of the app in front, from `lsappinfo front`, or undefined. */
async function frontPid() {
  const asn = (await capture('lsappinfo', ['front'])).stdout.trim()
  if (asn === '') return undefined
  return /pid = (\d+)/u.exec((await capture('lsappinfo', ['info', '-only', 'pid', asn])).stdout)?.[1]
}

/** A programmatic click on the menu bar icon: the click event of the Tray, with the bounds of the icon. */
function clickIconDeclaration() {
  return "function () { this.tray.emit('click', { altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, triggeredByAccessibility: false }, this.tray.getBounds()); return true }"
}

/**
 * Launch the app a second time with the launcher of the dev app, next to the executable of Electron main. The second
 * process finds the single-instance lock taken and quits; the first one gets `second-instance`.
 */
async function launchAgain(execPath, until) {
  const launcher = join(execPath, '..', 'HarnessDev')
  if (!existsSync(launcher)) return { error: `no launcher at ${launcher}` }
  const second = spawn(launcher, [], { cwd: root, detached: true, stdio: ['ignore', logFd, logFd], env: appEnv })
  if (second.pid !== undefined) {
    addGroup(String(second.pid))
    groupWatcher?.stdin.write(`${String(second.pid)}\n`)
  }
  const exit = await new Promise((resolve) => {
    const timer = setTimeout(() => { resolve({ timeout: true }) }, Math.max(1, until - Date.now()))
    second.once('exit', (code, signal) => { clearTimeout(timer); resolve({ code, signal }) })
    second.once('error', (error) => { clearTimeout(timer); resolve({ error: error.message }) })
  })
  note(`main second launch pid=${String(second.pid)} exit=${JSON.stringify(exit)}`)
  return exit
}

/**
 * The menu bar app and its panel (main_widget.menu_bar, main_widget.panel): no Dock icon, one icon, a click opens the
 * panel with the page of main, a click closes it, the menu opens it, a loss of focus closes it, and a second launch
 * opens it. The page checks of main.page run in the open panel.
 */
async function checkMain(deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  if (await findWidgetPage('sample', deadline) === undefined) return 'main: no window of sample'
  // smoke_main_menu_bar_race: getURL() gives the URL of a load that did not end, and the swap to about:blank below stops
  // a load that did not end. Thus the check waits for the end of the first load (main_widget.menu_bar.start).
  const start = await pollMenuBar(soon(), (value) => value.panel?.url === MAIN_PAGE_URL && value.panel.loading === false)
  note(`main menu bar start=${JSON.stringify(start.value)}`)
  if (!start.ok) return `main: no loaded panel at ${MAIN_PAGE_URL}: ${JSON.stringify(start.value)}`
  // start_poll_proxy_not_ready: a first load that failed also ends at the URL of the panel, with an error page. The
  // error page has the opaque origin "null", and the page of main has the widget origin of main.
  if (start.value.panel.origin !== 'dsh-app://w-main.widget') {
    return `main: the first load of the panel ended, but the panel has the origin ${JSON.stringify(start.value.panel.origin)}, so the first load failed: ${JSON.stringify(start.value.panel)}`
  }
  const atStart = start.value
  const dockStart = await checkNoDock(atStart, 'at start')
  if (dockStart !== undefined) return dockStart
  if (atStart.tray.destroyed || !(atStart.tray.bounds.width > 0 && atStart.tray.bounds.height > 0)) return `main: no menu bar icon: ${JSON.stringify(atStart.tray)}`
  if (JSON.stringify(atStart.items) !== '["Open berberine","About berberine","Quit berberine"]') return `main: the menu of the icon is ${JSON.stringify(atStart.items)}`
  if (atStart.panel.visible) return 'main: the panel shows before a click'

  // The baseline of the writes, with no page of main: the hidden panel shows about:blank for the time of the measure.
  await withMenuBar(deadline, "async function () { await this.panel.webContents.loadURL('about:blank'); return true }")
  const closed = await sampleWrites(deadline)
  await withMenuBar(deadline, `async function () { await this.panel.webContents.loadURL(${JSON.stringify(MAIN_PAGE_URL)}); return true }`)

  // A click on the icon opens the panel under the icon, with key focus.
  await withMenuBar(deadline, clickIconDeclaration())
  const opened = await pollMenuBar(soon(), (value) => value.panel?.visible === true)
  note(`main panel after click=${JSON.stringify(opened.value?.panel)}`)
  if (!opened.ok) return `main: a click on the icon did not open the panel: ${JSON.stringify(opened.value)}`
  const { panel, tray } = opened.value
  if (panel.bounds.width !== 420 || panel.bounds.height !== 600 || panel.resizable) return `main: the panel is not 420 by 600 and fixed: ${JSON.stringify(panel)}`
  // The panel top is the top of the work area, at the bottom of the menu bar; the icon button can be a few pixels taller.
  const iconCenter = tray.bounds.x + tray.bounds.width / 2
  if (Math.abs(panel.bounds.y - (tray.bounds.y + tray.bounds.height)) > 8 || iconCenter < panel.bounds.x || iconCenter > panel.bounds.x + panel.bounds.width) {
    return `main: the panel is not under the icon: panel ${JSON.stringify(panel.bounds)}, icon ${JSON.stringify(tray.bounds)}`
  }
  if (!panel.allSpaces) return 'main: the panel is not on all Spaces'
  const focused = await pollMenuBar(soon(), (value) => value.panel?.focused === true)
  if (!focused.ok) return `main: the open panel has no focus: ${JSON.stringify(focused.value?.panel)}`

  let target
  while (target === undefined && Date.now() < soon()) {
    const targets = await (await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json().catch(() => [])
    target = targets.find((item) => item?.type === 'page' && item.url === MAIN_PAGE_URL && typeof item.webSocketDebuggerUrl === 'string')
    if (target === undefined) await delay(250)
  }
  if (target === undefined) return `main: no page at ${MAIN_PAGE_URL}`
  // smoke_main_needs_focus: another app on this shared Mac can take the focus during the page checks, so the panel
  // keeps showing until they end. The check then sets the option back to the value of the app, so the mutant with no
  // hide on a loss of focus still fails at the focus step.
  const hideOnBlur = await withMenuBar(deadline, "function () { const value = this.menubar.getOption('hideOnBlur'); this.menubar.setOption('hideOnBlur', false); return value ?? null }")
  let page
  try {
    page = await checkMainPage(target, closed, deadline) ?? await checkMainSettings(target, deadline) ?? await checkMainTiles(target, deadline)
  } finally {
    await withMenuBar(deadline, `function () { this.menubar.setOption('hideOnBlur', ${JSON.stringify(hideOnBlur)} ?? undefined); return true }`)
  }
  if (page !== undefined) return page

  // A click when the panel is open closes it.
  await withMenuBar(deadline, clickIconDeclaration())
  const toggled = await pollMenuBar(soon(), (value) => value.panel?.visible === false)
  note(`main panel after second click=${JSON.stringify(toggled.value?.panel)}`)
  if (!toggled.ok) return `main: a click on the icon did not close the open panel: ${JSON.stringify(toggled.value)}`
  // panel_close_keeps_focus: the keys go back to another app, and the floating window of sample still shows.
  let front
  for (const until = Math.min(deadline, Date.now() + 5000); Date.now() < until; await delay(200)) {
    front = await frontPid()
    if (front !== undefined && front !== String(atStart.pid)) break
  }
  const sampleShown = await withWidgetWindows(deadline, "function () { return this.windows.get('sample')?.window?.isVisible() ?? null }")
  note(`main after the close: front pid=${String(front)} app pid=${String(atStart.pid)} sample window shown=${String(sampleShown)}`)
  if (front === undefined || front === String(atStart.pid)) return `main: after a click closed the panel, the app is still in front (pid ${String(front)})`
  if (sampleShown !== true) return `main: after a click closed the panel, the window of sample does not show (${String(sampleShown)})`
  const closedReads = await checkClosedPanelReads(target, deadline)
  if (closedReads.failed !== undefined) return closedReads.failed

  // "Open berberine" in the menu of the icon opens the panel.
  await withMenuBar(deadline, "function () { this.contextMenu.items.find((item) => item.label === 'Open berberine').click(); return true }")
  const menuOpened = await pollMenuBar(soon(), (value) => value.panel?.visible === true && value.panel.focused === true)
  note(`main panel after Open berberine=${JSON.stringify(menuOpened.value?.panel)}`)
  if (!menuOpened.ok) return `main: Open berberine did not open the panel with focus: ${JSON.stringify(menuOpened.value)}`
  // main_widget.refresh.open: the open reads the queries one time, and the open row of sample shows the last write.
  const caughtUp = await pollMain(target, soon(), (value) => value.rows?.find((row) => row.slug === 'sample')?.rev === String(closedReads.written))
  const openCalls = await countedCalls(target, deadline)
  note(`main after the open=${JSON.stringify({ row: caughtUp.value?.rows?.find((row) => row.slug === 'sample'), calls: openCalls })}`)
  if (!caughtUp.ok) return `main: after the panel opened, the row of sample does not show rev ${String(closedReads.written)}: ${JSON.stringify(caughtUp.value?.rows?.find((row) => row.slug === 'sample') ?? caughtUp.value)}`

  // A loss of focus closes it: another window takes the focus.
  try {
    const other = await withMenuBar(deadline, `async function () {
      const other = new (this.panel.constructor)({ width: 240, height: 120, show: false, title: 'berberine smoke focus' })
      globalThis.__berberineSmokeFocus = other
      other.show()
      other.focus()
      await new Promise((done) => { setTimeout(done, 300) })
      return { otherFocused: other.isFocused() }
    }`)
    const blurred = await pollMenuBar(Math.min(deadline, Date.now() + 5000), (value) => value.panel?.visible === false)
    note(`main panel after loss of focus=${JSON.stringify({ other, panel: blurred.value?.panel })}`)
    if (!blurred.ok) return `main: the panel did not close when it lost focus: ${JSON.stringify({ other, panel: blurred.value?.panel })}`
  } finally {
    await withMenuBar(deadline, 'function () { globalThis.__berberineSmokeFocus?.destroy(); delete globalThis.__berberineSmokeFocus; return true }').catch(() => undefined)
  }

  // A second launch opens the panel (widget.relaunch), on the Widgets tab (main_widget.provisional,
  // second_launch_keeps_tab). The hidden panel shows the Settings tab before it.
  await pressMainTab(target, SETTINGS_TAB, deadline)
  const tabBefore = await activeMainTab(target, deadline)
  if (tabBefore !== 'Settings') return `main: the hidden panel did not switch to Settings before the second launch: ${String(tabBefore)}`
  const second = await launchAgain(atStart.execPath, Math.min(deadline, Date.now() + 60_000))
  if (second.code !== 0) return `main: the second launch did not exit by itself with 0: ${JSON.stringify(second)}`
  const relaunched = await pollMenuBar(soon(), (value) => value.panel?.visible === true)
  note(`main panel after second launch=${JSON.stringify(relaunched.value?.panel)}`)
  if (!relaunched.ok) return `main: a second launch did not open the panel: ${JSON.stringify(relaunched.value)}`
  let tabAfter
  for (const until = soon(); Date.now() < until; await delay(200)) {
    tabAfter = await activeMainTab(target, deadline)
    if (tabAfter === 'Widgets') break
  }
  note(`main tab after second launch=${String(tabAfter)}`)
  if (tabAfter !== 'Widgets') return `main: a second launch opened the panel on the tab ${String(tabAfter)}, not on Widgets`

  const dockEnd = await checkNoDock(relaunched.value, 'after the panel opened')
  if (dockEnd !== undefined) return dockEnd
  await withMenuBar(deadline, clickIconDeclaration())
  const closedAtEnd = await pollMenuBar(soon(), (value) => value.panel?.visible === false)
  if (!closedAtEnd.ok) return `main: the panel did not close at the end: ${JSON.stringify(closedAtEnd.value)}`
  return await checkMainQuit(target, deadline)
}

/**
 * main_widget.panel: Quit at the end of the tab bar ends the dev app. The page calls the action quit of main, the host
 * sends berberine-quit to Electron main, and Electron main calls the quit function of the menu item, app.quit(). A
 * listener of before-quit in Electron main writes one line to the output of the app, so the check knows that the quit
 * went through before-quit. Each process of the app must end within 30 s. The step ends the app, so it runs last, and
 * only when no later check of the run needs the app.
 */
async function checkMainQuit(target, deadline) {
  // The smoke flags whose checks run after DSH_SMOKE_MAIN in the same run, and need the app.
  const after = ['DSH_SMOKE_CONNECT', 'DSH_SMOKE_WINDOWS', 'DSH_SMOKE_HOST_RESTART', 'DSH_SMOKE_CREATE', 'DSH_SMOKE_CANVAS', 'DSH_SMOKE_LOG', 'DSH_SMOKE_UISDK']
  const later = after.filter((flag) => (process.env[flag] ?? '') !== '')
  if (later.length > 0) {
    note(`main quit: skipped, the run also has ${later.join(', ')}`)
    return undefined
  }
  const mark = `berberine-smoke before-quit ${String(Date.now())}`
  await withMenuBar(deadline, `function () { this.menubar.app.once('before-quit', () => { console.log(${JSON.stringify(mark)}) }); return true }`)
  // The quit confirmation of before-quit shows a native box. The check logs the box and answers Quit in place of the operator.
  const box = `berberine-smoke quit-confirmation ${String(Date.now())}`
  await withMainInstance('DesktopQuitConfirmation', 'confirm', deadline, `function () { this.options.show = async (options) => { console.log(${JSON.stringify(box)} + ' ' + JSON.stringify(options.detail ?? '')); return { response: 0, checkboxChecked: false } }; return true }`)
  await withMenuBar(deadline, clickIconDeclaration())
  const opened = await pollMenuBar(Math.min(deadline, Date.now() + 15_000), (value) => value.panel?.visible === true)
  if (!opened.ok) return `main quit: the panel did not open: ${JSON.stringify(opened.value)}`
  const quitAt = Date.now()
  if (await clickMain(target, '[data-brne=quit]', deadline) !== true) return 'main quit: no Quit in the tab bar'
  let electron = []
  for (const until = quitAt + 30_000; Date.now() < until; await delay(250)) {
    electron = []
    for (const pid of await groupPids()) if (/Electron|desktop-host/u.test(await commandOf(pid))) electron.push(pid)
    if (electron.length === 0) break
  }
  const log = readFileSync(logPath, 'utf8')
  note(`main quit: ${String(Date.now() - quitAt)} ms, left=${electron.join(',')} before-quit=${String(log.includes(mark))} box=${log.split('\n').find((line) => line.startsWith(box)) ?? 'none'}`)
  if (electron.length > 0) return `main quit: Quit in the tab bar did not end the app in 30 s: ${electron.join(',')}`
  if (!log.includes(mark)) return 'main quit: the app ended, but not through before-quit'
  return undefined
}

/** Read the Connect tab of the page of main (connect.wizard): the active tab, and each row with its state and button. */
function connectReadExpression() {
  return `JSON.stringify({
  active: document.querySelector('[data-brne=tab][data-state=active]')?.textContent ?? null,
  rows: [...document.querySelectorAll('[data-brne=connect-app]')].map((row) => {
    const button = row.querySelector('[data-brne=connect], [data-brne=disconnect]')
    return {
      app: row.dataset.app, state: row.dataset.state, busy: row.dataset.busy, text: row.querySelector('[data-brne=connect-state]')?.textContent ?? null,
      button: button?.dataset.brne ?? null, disabled: button?.disabled ?? null,
      preview: row.querySelector('[data-brne=connect-preview]')?.textContent ?? null,
      afterAdd: row.querySelector('[data-brne=connect-after-add]')?.textContent ?? null,
      error: row.querySelector('[data-brne=connect-error]')?.textContent ?? null,
    }
  }),
  problems: [...document.querySelectorAll('[data-brne=main-problem], [data-brne=control-error], [data-brne=query-error], [data-brne=state-error]')].map((node) => node.textContent),
})`
}

/** Poll the Connect tab until `accept` takes the read value. */
async function pollConnect(target, until, accept) {
  let last
  while (Date.now() < until) {
    try {
      last = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, connectReadExpression(), until)))
      if (accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'evaluate failed' }
    }
    await delay(200)
  }
  return { value: last, ok: false }
}

/** The row of `app` in a read of the Connect tab. */
function connectRow(value, app) {
  return value?.rows?.find((row) => row.app === app)
}

/** The entry berberine of ~/.cursor/mcp.json in the HOME of the run, or the reason that it could not be read. */
function cursorEntry() {
  try {
    return JSON.parse(readFileSync(join(connectHome, '.cursor', 'mcp.json'), 'utf8')).mcpServers?.berberine ?? null
  } catch (error) {
    return { unreadable: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * Run the fixed path with `--app <app>`, as a chat app that the Finder starts, and send tools/list. Gives the names of
 * the tools in the answer, the output, and the exit code.
 */
async function adapterToolsList(app, until) {
  const script = join(home, 'bin', 'berberine-mcp')
  const adapter = spawn(script, ['--app', app], { stdio: ['pipe', 'pipe', 'pipe'], env: { HOME: connectHome, PATH: '/usr/bin:/bin' } })
  let out = ''
  let err = ''
  adapter.stdout.on('data', (chunk) => { out += chunk.toString() })
  adapter.stderr.on('data', (chunk) => { err += chunk.toString() })
  const exited = new Promise((done) => { adapter.once('exit', (code) => { done(code) }); adapter.once('error', (error) => { done(`spawn error: ${error.message}`) }) })
  adapter.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`)
  while (Date.now() < until && !out.includes('\n')) await delay(100)
  adapter.stdin.end()
  const code = await Promise.race([exited, delay(10_000).then(() => 'timeout')])
  if (code === 'timeout') adapter.kill('SIGKILL')
  let answer
  try { answer = JSON.parse(out.split('\n')[0] ?? '') } catch { answer = undefined }
  return { names: (answer?.result?.tools ?? []).map((tool) => tool.name), out: out.slice(0, 300), err: err.slice(-300), code }
}

/**
 * One round of Cursor in the Connect tab: Connect writes the entry, and the row shows Waiting for the first call. After
 * tools/list through the fixed path, the row shows Connected. Disconnect removes the entry, and the row shows Not
 * connected. Gives the failure text, or undefined.
 */
async function cursorRound(target, round, fixedPath, deadline, soon) {
  if (!await clickMain(target, '[data-brne=connect][data-app=cursor]', deadline)) return `connect (${round} round): no Connect button on the Cursor row`
  const waiting = await pollConnect(target, soon(), (value) => connectRow(value, 'cursor')?.state === 'waiting' && connectRow(value, 'cursor').busy === 'false')
  const written = cursorEntry()
  note(`connect ${round} round after Connect=${JSON.stringify({ row: connectRow(waiting.value, 'cursor'), written })}`)
  if (!waiting.ok) return `connect (${round} round): after Connect, the Cursor row did not show Waiting for the first call: ${JSON.stringify(connectRow(waiting.value, 'cursor') ?? waiting.value)}`
  const row = connectRow(waiting.value, 'cursor')
  if (row.text !== 'Waiting for the first call' || row.button !== 'disconnect' || typeof row.afterAdd !== 'string' || row.afterAdd === '') return `connect (${round} round): the waiting Cursor row has no Disconnect or no step after the add: ${JSON.stringify(row)}`
  if (written?.command !== fixedPath || JSON.stringify(written.args) !== '["--app","cursor"]') return `connect (${round} round): Connect did not write the entry of the fixed path to ~/.cursor/mcp.json: ${JSON.stringify(written)}`

  const listed = await adapterToolsList('cursor', soon(30_000))
  note(`connect ${round} round fixed path tools/list=${JSON.stringify(listed)}`)
  if (!listed.names.includes('widget_list') || listed.code !== 0) return `connect (${round} round): the fixed path did not answer tools/list with --app cursor: ${JSON.stringify(listed)}`
  const connected = await pollConnect(target, soon(), (value) => connectRow(value, 'cursor')?.state === 'connected')
  note(`connect ${round} round after the call=${JSON.stringify(connectRow(connected.value, 'cursor'))}`)
  if (!connected.ok || connectRow(connected.value, 'cursor').text !== 'Connected') return `connect (${round} round): after the call, the Cursor row did not show Connected: ${JSON.stringify(connectRow(connected.value, 'cursor') ?? connected.value)}`
  if (round === 'first') await shootMain('connect.png', deadline, CONNECT_SHOTS)

  if (!await clickMain(target, '[data-brne=disconnect][data-app=cursor]', deadline)) return `connect (${round} round): no Disconnect button on the Cursor row`
  const disconnected = await pollConnect(target, soon(), (value) => connectRow(value, 'cursor')?.state === 'not-connected' && connectRow(value, 'cursor').busy === 'false')
  const left = cursorEntry()
  note(`connect ${round} round after Disconnect=${JSON.stringify({ row: connectRow(disconnected.value, 'cursor'), left })}`)
  if (!disconnected.ok) return `connect (${round} round): after Disconnect, the Cursor row did not show Not connected: ${JSON.stringify(connectRow(disconnected.value, 'cursor') ?? disconnected.value)}`
  if (left !== null) return `connect (${round} round): Disconnect did not remove the entry from ~/.cursor/mcp.json: ${JSON.stringify(left)}`
  return undefined
}

/**
 * The Connect tab of main (connect.wizard) with the temporary HOME of DSH_SMOKE_CONNECT. The first start opens the panel
 * on the Connect tab and writes the marker. Then Cursor goes from Not connected to Waiting for the first call, to
 * Connected after the first call of the fixed path, and back to Not connected, two times in one host run. Then a change
 * of the stub claude runs while the query widgets of main answers.
 */
async function checkConnect(deadline) {
  const soon = (ms = 15_000) => Math.min(deadline, Date.now() + ms)
  const hideOnBlur = await connectHold
  try {
    return await checkConnectPanel(deadline, soon)
  } finally {
    await withMenuBar(deadline, `function () { this.menubar.setOption('hideOnBlur', ${JSON.stringify(hideOnBlur)} ?? undefined); return true }`)
  }
}

/** Set hideOnBlur of the panel to false as soon as Electron main has its menu bar. Gives the value of the app. */
async function holdPanelOpen(until) {
  let last
  while (Date.now() < until) {
    try {
      return await withMenuBar(Math.min(until, Date.now() + 5000), "function () { const value = this.menubar.getOption('hideOnBlur'); this.menubar.setOption('hideOnBlur', false); return value ?? null }")
    } catch (error) {
      last = error
    }
    await delay(100)
  }
  throw new Error(`connect: the run could not hold the panel open: ${last instanceof Error ? last.message : String(last)}`)
}

async function checkConnectPanel(deadline, soon) {
  const opened = await pollMenuBar(soon(60_000), (value) => value.panel?.visible === true && value.panel.url === MAIN_PAGE_URL)
  note(`connect panel at the first start=${JSON.stringify(opened.value)}`)
  if (!opened.ok) return `connect: the panel did not open by itself at the first start: ${JSON.stringify(opened.value)}`
  let target
  while (target === undefined && Date.now() < soon()) {
    const targets = await (await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })).json().catch(() => [])
    target = targets.find((item) => item?.type === 'page' && item.url === MAIN_PAGE_URL && typeof item.webSocketDebuggerUrl === 'string')
    if (target === undefined) await delay(250)
  }
  if (target === undefined) return `connect: no page at ${MAIN_PAGE_URL}`
  const fixedPath = join(home, 'bin', 'berberine-mcp')
  const first = await pollConnect(target, soon(60_000), (value) => value.active === 'Connect' && connectRow(value, 'cursor')?.state === 'not-connected')
  note(`connect first read=${JSON.stringify(first.value)}`)
  if (first.value?.active !== 'Connect') return `connect: the panel did not show the Connect tab at the first start: ${JSON.stringify(first.value)}`
  if (!first.ok) return `connect: the Cursor row does not show Not connected: ${JSON.stringify(connectRow(first.value, 'cursor') ?? first.value)}`
  const cursor = connectRow(first.value, 'cursor')
  if (cursor.text !== 'Not connected' || cursor.button !== 'connect' || cursor.disabled !== false || !String(cursor.preview).includes(fixedPath)) {
    return `connect: the Cursor row has no Connect button or no preview of the fixed path: ${JSON.stringify(cursor)}`
  }
  for (const until = soon(5000); !existsSync(connectSeen) && Date.now() < until;) await delay(200)
  if (!existsSync(connectSeen)) return `connect: Electron main did not write the marker ${connectSeen} after the panel showed the Connect tab`

  // stale_request_shows_connected: the second Connect follows a first call of Cursor in the same host run. The row must
  // wait for a new call.
  for (const round of ['first', 'second']) {
    const failed = await cursorRound(target, round, fixedPath, deadline, soon)
    if (failed !== undefined) return failed
  }

  // The stub claude must be the claude that the host finds, so no real claude of this Mac runs.
  const claude = await hostWidgets(deadline, `() => {
    const { existsSync } = process.getBuiltinModule('node:fs')
    return (process.env.PATH ?? '').split(':').find((dir) => dir.startsWith('/') && existsSync(dir + '/claude')) ?? null
  }`, [])
  if (claude !== connectBin) return `connect: the host finds claude in ${String(claude)}, not the stub in ${connectBin}`
  const idle = await pollConnect(target, soon(), (value) => connectRow(value, 'claude-code')?.button === 'connect')
  if (!idle.ok) return `connect: the Claude Code row has no Connect button: ${JSON.stringify(connectRow(idle.value, 'claude-code') ?? idle.value)}`
  if (!await clickMain(target, '[data-brne=connect][data-app=claude-code]', deadline)) return 'connect: no Connect button on the Claude Code row'
  const busy = await pollConnect(target, soon(5000), (value) => connectRow(value, 'claude-code')?.busy === 'true' && connectRow(value, 'claude-code').disabled === true)
  if (!busy.ok) return `connect: while the change of Claude Code runs, its button is not off: ${JSON.stringify(connectRow(busy.value, 'claude-code') ?? busy.value)}`
  const asked = Date.now()
  const widgets = await callMain(target, 'widgets', {}, deadline)
  const widgetsMs = Date.now() - asked
  const still = await pollConnect(target, soon(), () => true)
  note(`connect query widgets during the change=${JSON.stringify({ ms: widgetsMs, status: widgets.status, ok: widgets.body?.ok, row: connectRow(still.value, 'claude-code') })}`)
  if (widgets.status !== 200 || widgets.body?.ok !== true || widgetsMs > 2000) return `connect: while a change runs, the query widgets took ${String(widgetsMs)} ms or failed: ${JSON.stringify({ status: widgets.status, error: widgets.body?.error })}`
  if (connectRow(still.value, 'claude-code')?.busy !== 'true') return 'connect: the change of the stub claude ended before the query widgets answered; the check proves nothing'
  const ended = await pollConnect(target, soon(30_000), (value) => connectRow(value, 'claude-code')?.busy === 'false')
  const args = existsSync(connectCliLog) ? readFileSync(connectCliLog, 'utf8').trim() : ''
  note(`connect after the change of the stub=${JSON.stringify({ row: connectRow(ended.value, 'claude-code'), args })}`)
  if (!ended.ok) return `connect: the change of Claude Code did not end: ${JSON.stringify(connectRow(ended.value, 'claude-code') ?? ended.value)}`
  if (args !== `claude mcp add --scope user berberine -- ${fixedPath} --app claude-code`) return `connect: the stub claude got ${JSON.stringify(args)}`
  if (ended.value.problems.length > 0) return `connect: the page shows problems: ${JSON.stringify(ended.value.problems)}`
  return undefined
}

/** Press the tab `index` of the page of main. Radix activates a tab on mousedown. */
function pressMainTab(target, index, deadline) {
  return evaluate(target.webSocketDebuggerUrl, `(() => {
    document.querySelectorAll('[data-brne=tab]')[${String(index)}]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
    return true
  })()`, deadline)
}

/** The title of the active tab of the page of main. */
function activeMainTab(target, deadline) {
  return evaluate(target.webSocketDebuggerUrl, "document.querySelector('[data-brne=tab][data-state=active]')?.textContent ?? null", deadline)
}

/** Read the Settings tab of the page of main (main_widget.settings). */
function settingsReadExpression() {
  return `JSON.stringify({
  active: document.querySelector('[data-brne=tab][data-state=active]')?.textContent ?? null,
  modes: [...document.querySelectorAll('[data-brne=mode]')].map((row) => {
    const control = row.querySelector('[data-brne=mode-switch]')
    return { mode: row.dataset.mode, checked: control?.getAttribute('aria-checked') ?? null, disabled: control?.disabled ?? null, always: row.querySelector('[data-brne=mode-always-on]') !== null }
  }),
  modesDone: Number(document.querySelector('[data-brne=settings-modes]')?.dataset.done ?? 'NaN'),
  modesBusy: document.querySelector('[data-brne=settings-modes]')?.dataset.busy ?? null,
  settingsFile: document.querySelector('[data-brne=settings-file]')?.textContent ?? null,
  settingsError: document.querySelector('[data-brne=settings-error]')?.textContent ?? null,
  agents: document.querySelector('[data-brne=agents-note]')?.textContent ?? null,
  port: document.querySelector('[data-brne=mcp-port]')?.textContent ?? null,
  portFile: document.querySelector('[data-brne=mcp-port-file]')?.textContent ?? null,
  copies: [...document.querySelectorAll('[data-brne=copy-port], [data-brne=copy-port-file]')].map((node) => node.dataset.brne),
  login: (() => { const node = document.querySelector('[data-brne=login-switch]'); return node === null ? null : { checked: node.getAttribute('aria-checked'), disabled: node.disabled } })(),
  loginNote: document.querySelector('[data-brne=login-note]')?.textContent ?? null,
  loginStatus: document.querySelector('[data-brne=login-status]')?.textContent ?? null,
  problems: [...document.querySelectorAll('[data-brne=main-problem], [data-brne=control-error], [data-brne=query-error], [data-brne=state-error]')].map((node) => node.textContent),
})`
}

/** Poll the Settings tab until `accept` takes the read value. */
async function pollSettings(target, until, accept) {
  let last
  while (Date.now() < until) {
    try {
      last = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, settingsReadExpression(), until)))
      if (accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'evaluate failed' }
    }
    await delay(250)
  }
  return { value: last, ok: false }
}

/** Run `declaration` with `this` set to the one DesktopLoginItem instance of Electron main. Its `app` is the Electron app. */
function withLoginItem(deadline, declaration) {
  return withMainInstance('DesktopLoginItem', 'answer', deadline, declaration)
}

/** The settings file of the run, parsed, or the reason that it could not be read. */
function settingsFileValue() {
  try {
    return JSON.parse(readFileSync(join(home, 'berberine', 'settings.json'), 'utf8'))
  } catch (error) {
    return { unreadable: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * The Settings tab of main in the open panel (main_widget.settings). It shows the MCP modes with interact always on, the
 * note of the approved agents, the port and the path of mcp.json with copy buttons, and, in this dev run, the
 * launch-at-login switch off and disabled with its note. A set of the login item through main refuses with dev-run,
 * Electron main calls no setLoginItemSettings (a recorder stands in for it during the check), and macOS has no login
 * item for the dev app. The switch of create turns create off: widget_install gives mode-off, and the settings file has
 * "create": false. The switch turns create on again, and the install works. The switch of window turns window off
 * (window_manager.tools): window_set gives mode-off, and the settings file has "window": false. The switch turns window
 * on again, and window_set changes the layer of the installed widget.
 */
async function checkMainSettings(target, deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const settingsFile = join(home, 'berberine', 'settings.json')
  const portFile = join(home, 'berberine', 'mcp.json')
  const modeRow = (name) => (value) => value.modes?.find((mode) => mode.mode === name)
  const create = modeRow('create')
  const windowMode = modeRow('window')
  await pressMainTab(target, SETTINGS_TAB, deadline)
  const shown = await pollSettings(target, soon(), (value) => value.active === 'Settings' && create(value)?.checked === 'true' && value.port !== null && value.login !== null)
  note(`main settings first=${JSON.stringify(shown.value)}`)
  if (!shown.ok) return `main settings: the Settings tab did not show the modes, the port, and the login item: ${JSON.stringify(shown.value)}`
  const read = shown.value
  const mcpFile = JSON.parse(readFileSync(portFile, 'utf8'))
  if (read.problems.length > 0) return `main settings: the tab shows a problem: ${JSON.stringify(read.problems)}`
  const modes = read.modes.map((mode) => `${mode.mode}:${mode.always ? 'always' : String(mode.checked)}`)
  if (JSON.stringify(modes) !== '["interact:always","create:true","library:true","window:true"]') return `main settings: the modes are ${JSON.stringify(modes)}`
  if (read.settingsFile !== settingsFile) return `main settings: the settings file is ${String(read.settingsFile)}, not ${settingsFile}`
  if (read.agents === null || !read.agents.includes('not built yet')) return `main settings: no note of the approved agents: ${String(read.agents)}`
  if (read.port !== String(mcpFile.port) || read.portFile !== portFile) return `main settings: the tab shows the port ${String(read.port)} at ${String(read.portFile)}, mcp.json has ${String(mcpFile.port)} at ${portFile}`
  if (JSON.stringify(read.copies) !== '["copy-port","copy-port-file"]') return `main settings: the copy buttons are ${JSON.stringify(read.copies)}`
  if (read.login.checked !== 'false' || read.login.disabled !== true || read.loginNote === null || !read.loginNote.includes('packaged app')) {
    return `main settings: in a dev run, the launch-at-login switch must be off and disabled with its note: ${JSON.stringify({ login: read.login, note: read.loginNote })}`
  }

  // A dev run never registers a login item: a set through main refuses, and Electron main calls no setLoginItemSettings.
  await withLoginItem(deadline, `function () {
    const app = this.app
    globalThis.__berberineSmokeLogin = { calls: [], own: Object.getOwnPropertyDescriptor(app, 'setLoginItemSettings') }
    app.setLoginItemSettings = (...args) => { globalThis.__berberineSmokeLogin.calls.push(args) }
    return true
  }`)
  let login
  try {
    await clickMain(target, '[data-brne=login-switch]', deadline)
    const refused = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, `(async () => {
      const answer = await fetch('/api/widgets/main/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'setLoginItem', args: { open: true } }) })
      return JSON.stringify({ status: answer.status, body: await answer.json() })
    })()`, deadline, true)))
    await delay(300)
    login = await withLoginItem(deadline, `function () {
      const settings = this.app.getLoginItemSettings({ type: 'mainAppService' })
      return { calls: globalThis.__berberineSmokeLogin.calls.length, openAtLogin: settings.openAtLogin, status: settings.status ?? null }
    }`)
    note(`main settings login refused=${JSON.stringify(refused)} electron=${JSON.stringify(login)} shown=${String(read.loginStatus)}`)
    if (refused.body?.ok !== true || refused.body.result?.ok !== false || refused.body.result.code !== 'dev-run') return `main settings: a set of the login item in a dev run did not refuse with dev-run: ${JSON.stringify(refused)}`
  } finally {
    await withLoginItem(deadline, `function () {
      const saved = globalThis.__berberineSmokeLogin
      if (saved?.own === undefined) delete this.app.setLoginItemSettings
      else Object.defineProperty(this.app, 'setLoginItemSettings', saved.own)
      delete globalThis.__berberineSmokeLogin
      return true
    }`).catch(() => undefined)
  }
  if (login.calls !== 0) return `main settings: Electron main called setLoginItemSettings ${String(login.calls)} times in a dev run`
  if (login.openAtLogin !== false || login.status === 'enabled' || login.status === 'requires-approval') return `main settings: macOS has a login item for the dev app: ${JSON.stringify(login)}`
  if (read.loginStatus !== login.status) return `main settings: the tab shows the status ${String(read.loginStatus)}, macOS gives ${String(login.status)}`
  // main_widget.settings: the order of the sections. Widget kit and Approved agents sit under the closed line Advanced,
  // and Quit is the last row.
  const order = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, `JSON.stringify((() => {
    const names = ['settings-modes', 'settings-login', 'settings-shortcuts', 'settings-port', 'settings-advanced', 'settings-kit', 'settings-agents', 'settings-quit']
    const nodes = [...document.querySelectorAll(names.map((name) => '[data-brne=' + name + ']').join(', '))]
    const advanced = document.querySelector('[data-brne=settings-advanced]')
    return { order: nodes.map((node) => node.dataset.brne), open: advanced?.open ?? null,
      inside: ['settings-kit', 'settings-agents'].map((name) => advanced?.querySelector('[data-brne=' + name + ']') !== null && advanced !== null) }
  })())`, deadline)))
  note(`main settings order=${JSON.stringify(order)}`)
  if (JSON.stringify(order.order) !== '["settings-modes","settings-login","settings-shortcuts","settings-port","settings-advanced","settings-kit","settings-agents","settings-quit"]'
    || order.open !== false || JSON.stringify(order.inside) !== '[true,true]') {
    return `main settings: the sections are not in the order of main_widget.settings, with the kit and the agents under a closed Advanced and Quit last: ${JSON.stringify(order)}`
  }
  await shootMain('settings.png', deadline, SETTINGS_SHOTS)
  // The kit checks below read and press the controls of the kit section, so Advanced opens.
  await evaluate(target.webSocketDebuggerUrl, "(() => { const node = document.querySelector('[data-brne=settings-advanced]'); if (node !== null) node.open = true; return true })()", deadline)

  // The switch of create writes the settings file, and the next widget_install reads it.
  const call = await mcpClient(deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const template = await tool('widget_template', { slug: 'smoke-settings', title: 'Smoke Settings' })
  const dir = join(temp, 'smoke-settings')
  for (const file of template.body?.files ?? []) {
    await mkdir(join(dir, file.path, '..'), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  if (!existsSync(join(dir, 'src', 'index.ts'))) return `main settings: widget_template gave no src/index.ts: ${JSON.stringify(template.body).slice(0, 300)}`
  const turn = async (mode = 'create') => {
    const before = (await pollSettings(target, soon(), () => true)).value?.modesDone
    if (await clickMain(target, `[data-brne=mode-switch][data-mode=${mode}]`, deadline) !== true) return `no switch of ${mode}`
    const ended = await pollSettings(target, soon(), (value) => value.modesDone === before + 1 && value.modesBusy === 'false')
    return ended.ok ? undefined : `the call of the switch did not end: ${JSON.stringify(ended.value)}`
  }
  const off = await turn()
  if (off !== undefined) return `main settings: create off: ${off}`
  const refused = await tool('widget_install', { dir })
  const fileOff = settingsFileValue()
  note(`main settings create off install=${JSON.stringify(refused.body?.error ?? refused.body?.application)} file=${JSON.stringify(fileOff)}`)
  if (!refused.isError || refused.body?.error?.code !== 'mode-off') {
    if (!refused.isError) await tool('widget_remove', { slug: 'smoke-settings' }).catch(() => undefined)
    return `main settings: with create off in the Settings tab, widget_install still works: ${JSON.stringify(refused.body?.error ?? refused.body?.application)}`
  }
  if (fileOff?.modes?.create !== false) return `main settings: with create off, the settings file is ${JSON.stringify(fileOff)}`
  const offShown = await pollSettings(target, soon(), (value) => create(value)?.checked === 'false')
  if (!offShown.ok) return `main settings: the switch of create does not show off: ${JSON.stringify(offShown.value)}`
  const on = await turn()
  if (on !== undefined) return `main settings: create on: ${on}`
  const fileOn = settingsFileValue()
  const installed = await tool('widget_install', { dir })
  note(`main settings create on install=${JSON.stringify(installed.body?.error ?? installed.body?.application)} file=${JSON.stringify(fileOn)}`)
  if (fileOn?.modes?.create !== true) return `main settings: with create on, the settings file is ${JSON.stringify(fileOn)}`
  if (installed.isError || installed.body?.application !== 'applied') return `main settings: with create on again, widget_install failed: ${JSON.stringify(installed.body?.error ?? installed.body)}`

  // window_manager.tools: the switch of window writes the settings file, and the next window_set reads it.
  const windowOff = await turn('window')
  if (windowOff !== undefined) return `main settings: window off: ${windowOff}`
  const refusedSet = await tool('window_set', { slug: 'smoke-settings', layer: 'normal' })
  const windowFileOff = settingsFileValue()
  note(`main settings window off set=${JSON.stringify(refusedSet.body?.error ?? refusedSet.body)} file=${JSON.stringify(windowFileOff)}`)
  if (!refusedSet.isError || refusedSet.body?.error?.code !== 'mode-off' || refusedSet.body.error.mode !== 'window') return `main settings: with window off in the Settings tab, window_set still works: ${JSON.stringify(refusedSet.body)}`
  if (windowFileOff?.modes?.window !== false || windowFileOff.modes.create !== true) return `main settings: with window off, the settings file is ${JSON.stringify(windowFileOff)}`
  const windowOffShown = await pollSettings(target, soon(), (value) => windowMode(value)?.checked === 'false')
  if (!windowOffShown.ok) return `main settings: the switch of window does not show off: ${JSON.stringify(windowOffShown.value)}`
  const windowOn = await turn('window')
  if (windowOn !== undefined) return `main settings: window on: ${windowOn}`
  const windowFileOn = settingsFileValue()
  const changed = await tool('window_set', { slug: 'smoke-settings', layer: 'normal' })
  note(`main settings window on set=${JSON.stringify(changed.body?.error ?? changed.body?.window)} file=${JSON.stringify(windowFileOn)}`)
  if (windowFileOn?.modes?.window !== true) return `main settings: with window on, the settings file is ${JSON.stringify(windowFileOn)}`
  if (changed.isError || changed.body?.window?.layer !== 'normal' || changed.body.window.chosen?.includes('layer') !== false) return `main settings: with window on again, window_set did not change the layer: ${JSON.stringify(changed.body)}`
  const windowOnShown = await pollSettings(target, soon(), (value) => windowMode(value)?.checked === 'true')
  if (!windowOnShown.ok) return `main settings: the switch of window does not show on: ${JSON.stringify(windowOnShown.value)}`

  const removed = await tool('widget_remove', { slug: 'smoke-settings' })
  if (removed.isError) return `main settings: widget_remove of smoke-settings failed: ${JSON.stringify(removed.body?.error)}`
  const onShown = await pollSettings(target, soon(), (value) => create(value)?.checked === 'true' && value.problems.length === 0)
  if (!onShown.ok) return `main settings: the switch of create does not show on, or the tab shows a problem: ${JSON.stringify(onShown.value)}`
  const kit = await checkMainKit(target, deadline)
  if (kit !== undefined) return kit
  await pressMainTab(target, 0, deadline)
  return undefined
}

/** Read the section "Widget kit" of the Settings tab (kit.pane.view), or null when the page has no such section. */
function kitReadExpression() {
  return `JSON.stringify((() => {
  const section = document.querySelector('[data-brne=settings-kit]')
  if (section === null) return null
  const last = section.querySelector('[data-brne=kit-last]')
  const off = (selector) => [...section.querySelectorAll(selector)].map((node) => node.disabled)
  return {
    status: section.querySelector('[data-brne=kit-status]')?.dataset.status ?? null,
    version: section.querySelector('[data-brne=kit-version]')?.textContent ?? null,
    core: [...section.querySelectorAll('[data-brne=kit-core]')].map((row) => ({ name: row.dataset.name, lock: row.querySelector('[data-brne=kit-lock]') !== null })),
    extras: [...section.querySelectorAll('[data-brne=kit-extra]')].map((row) => row.dataset.name),
    refuse: [...section.querySelectorAll('[data-brne=kit-refuse-row]')].map((row) => row.dataset.name),
    change: section.querySelector('[data-brne=kit-change]')?.textContent ?? null,
    last: last === null ? null : { kind: last.dataset.kind, ok: last.dataset.ok, code: last.dataset.code, text: last.textContent },
    refuseNote: section.querySelector('[data-brne=kit-refuse-note]')?.textContent ?? null,
    fields: { add: section.querySelector('[data-brne=kit-add-field]')?.value ?? null, refuse: section.querySelector('[data-brne=kit-refuse-add-field]')?.value ?? null },
    addOff: section.querySelector('[data-brne=kit-add]')?.disabled ?? null,
    refuseAddOff: section.querySelector('[data-brne=kit-refuse-add]')?.disabled ?? null,
    removeOff: off('[data-brne=kit-remove]'),
    refuseRemoveOff: off('[data-brne=kit-refuse-remove]'),
    problems: [...section.querySelectorAll('[data-brne=main-problem], [data-brne=control-error], [data-brne=kit-refuse-error], [data-brne=kit-unavailable]')].map((node) => node.textContent),
  }
})())`
}

/** Poll the section "Widget kit" until `accept` takes the read value. */
async function pollKit(target, until, accept) {
  let last
  while (Date.now() < until) {
    try {
      last = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, kitReadExpression(), until)))
      if (accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'evaluate failed' }
    }
    await delay(250)
  }
  return { value: last, ok: false }
}

/** Type `text` into the field at `selector` of the kit section, as a key press does: React reads the input event. */
function typeKitField(target, selector, text, deadline) {
  return evaluate(target.webSocketDebuggerUrl, `(() => {
    const input = document.querySelector(${JSON.stringify(selector)})
    if (input === null) return false
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(text)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`, deadline)
}

/** Call the action `action` of main from its page, as a control does. Gives the HTTP status and the body. */
async function callMain(target, action, args, deadline) {
  return JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, `(async () => {
    const answer = await fetch('/api/widgets/main/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify({ action, args }))} })
    return JSON.stringify({ status: answer.status, body: await answer.json() })
  })()`, deadline, true)))
}

/**
 * kit.pane.view: put text into the Add field and the refuse field, then read the section. A control that does nothing
 * keeps its button off also with text in its field.
 */
async function readKitControls(target, deadline) {
  await typeKitField(target, '[data-brne=kit-add-field]', 'ms@^2', deadline)
  await typeKitField(target, '[data-brne=kit-refuse-add-field]', 'core-js', deadline)
  await delay(150)
  return JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, kitReadExpression(), deadline)))
}

/**
 * True when each control of the kit section is off, with text in both fields: Add, each Remove, and the refuse list. A
 * function declaration, because the checks run before the module reaches a const of this part.
 */
function kitControlsOff(kit) {
  return kit?.fields?.add === 'ms@^2' && kit.fields.refuse === 'core-js' && kit.addOff === true && kit.refuseAddOff === true
    && kit.removeOff.every(Boolean) && kit.refuseRemoveOff.every(Boolean)
}

/**
 * kit.pane.actions: the panel page opened while the kit start waits for the lock of kitLockHolder. The section shows
 * the status starting, and its controls do nothing, also the Remove button of a name in the refuse list. Then the
 * holder ends, and the page must show ready within 5 s after the start ends. No event tells the page about the end of
 * the start, so only its read of the query settings each second can show it.
 */
async function checkMainKitStart(target, deadline) {
  if (kitLockHolder === undefined) return 'main kit: no process holds the kit lock'
  // The action writes the refuse list also during the start. Only the controls of the page do nothing.
  const listed = await callMain(target, 'setRefuseBuilds', { names: ['left-pad'] }, deadline)
  if (listed.body?.result?.ok !== true) return `main kit: setRefuseBuilds during the kit start failed: ${JSON.stringify(listed)}`
  const starting = await pollKit(target, Math.min(deadline, Date.now() + 15_000), (kit) => kit?.status === 'starting' && kit.refuse.includes('left-pad'))
  if (!starting.ok) return `main kit: while the kit start waits for the lock, the section does not show starting with the refuse list: ${JSON.stringify(starting.value)}`
  const controls = await readKitControls(target, deadline)
  note(`main kit starting controls=${JSON.stringify(controls)}`)
  if (controls.status !== 'starting' || !kitControlsOff(controls) || controls.refuseRemoveOff.length === 0) return `main kit: while the kit starts, a control of the section is on: ${JSON.stringify(controls)}`
  const logFrom = readFileSync(logPath, 'utf8').length
  kitLockHolder.kill('SIGKILL')
  // The start takes the lock over and makes kit version 1. Its log line in the output of the app marks the end of the start.
  let endedAt
  for (const until = Math.min(deadline, Date.now() + 60_000); endedAt === undefined && Date.now() < until; await delay(100)) {
    if (/kit: (?:made kit version 1|kit version \d+ is ready)/u.test(readFileSync(logPath, 'utf8').slice(logFrom))) endedAt = Date.now()
  }
  if (endedAt === undefined) return 'main kit: the kit start did not end after the holder of the lock ended'
  const ready = await pollKit(target, Math.min(deadline, endedAt + 5_000), (kit) => kit?.status === 'ready' && kit.core.length === 10)
  note(`main kit ready ${String(Date.now() - endedAt)} ms after the start ended=${JSON.stringify(ready.value)}`)
  if (!ready.ok) return `main kit: the page does not show ready within 5 s after the kit start ended: ${JSON.stringify(ready.value)}`
  return undefined
}

/**
 * The section "Widget kit" of the Settings tab (kit.pane.view). After the start (checkMainKitStart), the section shows
 * the status ready, and 10 core rows, each with a lock mark. An add of date-fns@^4 through the page shows the status
 * changing, then its row. While a change runs, each control of the section is off: an add of ms@^2 runs while date-fns
 * has its Remove button. Remove in the row of date-fns takes it away, and the remove button of left-pad empties the
 * refuse list. Each change runs pnpm online. The check saves $TMPDIR/berberine-main-settings/settings-kit.png with
 * the row of date-fns.
 */
async function checkMainKit(target, deadline) {
  const start = await checkMainKitStart(target, deadline)
  if (start !== undefined) return start
  const change = () => Math.min(deadline, Date.now() + 120_000)
  const first = await pollKit(target, change(), (kit) => kit?.status === 'ready' && kit.core.length === 10)
  note(`main kit first=${JSON.stringify(first.value)}`)
  if (!first.ok) return `main kit: the section Widget kit does not show the status ready with 10 core rows: ${JSON.stringify(first.value)}`
  if (!first.value.core.every((row) => row.lock)) return `main kit: a core row has no lock mark: ${JSON.stringify(first.value.core)}`
  if (first.value.extras.length > 0 || first.value.problems.length > 0) return `main kit: the section starts with an extra or a problem: ${JSON.stringify(first.value)}`
  if (first.value.refuseNote === null || !first.value.refuseNote.includes('whole package')) return `main kit: no note of the refuse list: ${String(first.value.refuseNote)}`

  // An add through the page. While it runs, the controls are off.
  const add = async (spec) => {
    if (await typeKitField(target, '[data-brne=kit-add-field]', spec, deadline) !== true) return { problem: 'no Add field' }
    await delay(200)
    if (await clickMain(target, '[data-brne=kit-add]', deadline) !== true) return { problem: 'no Add button' }
    const started = await pollKit(target, Math.min(deadline, Date.now() + 15_000), (kit) => kit?.status === 'changing' || kit?.extras?.includes(spec.split('@')[0]) === true)
    const controls = await readKitControls(target, deadline)
    const added = await pollKit(target, change(), (kit) => kit?.status === 'ready' && kit.extras.includes(spec.split('@')[0]))
    note(`main kit add ${spec} started=${JSON.stringify(started.value)} controls=${JSON.stringify(controls)} added=${JSON.stringify(added.value)}`)
    return { started, controls, added }
  }
  const dateFns = await add('date-fns@^4')
  if (dateFns.problem !== undefined) return `main kit: ${dateFns.problem}`
  if (!dateFns.started.ok || dateFns.started.value.status !== 'changing' || dateFns.started.value.change === null) return `main kit: after Add, the section does not show the change: ${JSON.stringify(dateFns.started.value)}`
  if (dateFns.controls.status !== 'changing' || !kitControlsOff(dateFns.controls)) return `main kit: while the add of date-fns runs, a control of the section is on: ${JSON.stringify(dateFns.controls)}`
  if (!dateFns.added.ok) return `main kit: after Add, the row of date-fns does not show with the status ready: ${JSON.stringify(dateFns.added.value)}`
  if (dateFns.added.value.last?.kind !== 'add' || dateFns.added.value.last.ok !== 'true' || dateFns.added.value.problems.length > 0) return `main kit: the last change of the add is not clean: ${JSON.stringify(dateFns.added.value)}`
  // The screenshot shows the fields empty, not the text of the control reads.
  await typeKitField(target, '[data-brne=kit-add-field]', '', deadline)
  await typeKitField(target, '[data-brne=kit-refuse-add-field]', '', deadline)
  await evaluate(target.webSocketDebuggerUrl, "(() => { document.querySelector('[data-brne=kit-extra][data-name=\"date-fns\"]')?.scrollIntoView({ block: 'center' }); return true })()", deadline)
  await delay(300)
  await shootMain('settings-kit.png', deadline, SETTINGS_SHOTS)

  // While a second add runs, the Remove button of date-fns is off too.
  const ms = await add('ms@^2')
  if (ms.problem !== undefined) return `main kit: ${ms.problem}`
  if (ms.controls.status !== 'changing' || !kitControlsOff(ms.controls) || ms.controls.removeOff.length === 0) return `main kit: while the add of ms runs, a control of the section is on: ${JSON.stringify(ms.controls)}`
  if (!ms.added.ok) return `main kit: after Add, the row of ms does not show with the status ready: ${JSON.stringify(ms.added.value)}`

  if (await clickMain(target, '[data-brne=kit-remove][data-name="date-fns"]', deadline) !== true) return 'main kit: no Remove in the row of date-fns'
  const removed = await pollKit(target, change(), (kit) => kit?.status === 'ready' && !kit.extras.includes('date-fns') && kit.last?.kind === 'remove')
  note(`main kit removed=${JSON.stringify(removed.value)}`)
  if (!removed.ok) return `main kit: after Remove, the row of date-fns is still there: ${JSON.stringify(removed.value)}`
  if (removed.value.last.ok !== 'true' || removed.value.problems.length > 0) return `main kit: the last change of the remove is not clean: ${JSON.stringify(removed.value)}`

  if (await clickMain(target, '[data-brne=kit-refuse-remove][data-name="left-pad"]', deadline) !== true) return 'main kit: no remove button in the row of left-pad'
  const cleared = await pollKit(target, Math.min(deadline, Date.now() + 15_000), (kit) => kit?.refuse?.length === 0 && kit.problems.length === 0)
  if (!cleared.ok) return `main kit: the remove button of left-pad did not empty the refuse list: ${JSON.stringify(cleared.value)}`
  await typeKitField(target, '[data-brne=kit-add-field]', '', deadline)
  await typeKitField(target, '[data-brne=kit-refuse-add-field]', '', deadline)
  await evaluate(target.webSocketDebuggerUrl, "(() => { window.scrollTo(0, 0); return true })()", deadline)
  return undefined
}

/**
 * The boot added @berberine/widget-main to the profile of DSH_SMOKE_OLD_PROFILE, in its template place, and Electron
 * main logged the change. With DSH_SMOKE_MAIN=1, the panel then shows the main widget.
 */
function checkOldProfile() {
  const bundles = JSON.parse(readFileSync(join(desktopProfile, 'package.json'), 'utf8')).dsh?.profile?.bundles
  const logged = readFileSync(logPath, 'utf8').includes('berberine-profile: added the template bundles @berberine/widget-main to ')
  note(`old profile bundles=${JSON.stringify(bundles)} logged=${String(logged)}`)
  if (JSON.stringify(bundles) !== JSON.stringify(PROFILE_BUNDLES)) return `old profile: the bundles are ${JSON.stringify(bundles)}`
  return logged ? undefined : 'old profile: Electron main did not log the added bundle'
}

/** The page checks of main.page, in the open panel. `closed` is the baseline of the writes with no page of main. */
async function checkMainPage(target, closed, deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const sampleRow = (value) => value.rows?.find((row) => row.slug === 'sample')
  const first = await pollMain(target, soon(), (value) => value.dw?.stream === 'open' && sampleRow(value) !== undefined)
  note(`main first=${JSON.stringify(first.value)}`)
  if (!first.ok) return `main: no row of sample: ${JSON.stringify(first.value)}`
  const read = first.value
  if (read.dw.catalog !== 'berberine-main@1') return `main: the page has the catalog ${String(read.dw.catalog)}`
  if (read.rows.some((row) => row.slug === 'main')) return 'main: the page has a row for main'
  if (read.problems.length > 0) return `main: the page shows a problem: ${JSON.stringify(read.problems)}`
  if (JSON.stringify(read.tabs) !== '["Widgets","Connect","Settings"]') return `main: the tabs are ${JSON.stringify(read.tabs)}`
  await shootMain('main-page.png', deadline)
  await shootMain('panel.png', deadline, PANEL_SHOTS)
  const prefetch = await openRowWithPrefetch(target, 'sample', deadline)
  if (prefetch !== undefined) return prefetch

  // A state write of sample that does not come from the page: only the stream of main can tell the page.
  const before = Number(sampleRow((await pollMain(target, soon(), () => true)).value).rev)
  const written = await hostWidgets(deadline, `async (widgets) => {
    await widgets.update('sample', (state) => ({ count: state.count + 1 }), { by: 'smoke-main' })
    return widgets.get('sample').rev
  }`, [])
  note(`main sample write rev=${String(written)} before=${String(before)}`)
  if (typeof written !== 'number' || written <= before) return `main: the state write of sample gave rev ${String(written)}`
  const shown = await pollMain(target, Math.min(deadline, Date.now() + 10_000), (value) => sampleRow(value)?.rev === String(written))
  note(`main after-write=${JSON.stringify(shown.value)}`)
  if (!shown.ok) return `main: the row of sample did not show rev ${String(written)}: ${JSON.stringify(sampleRow(shown.value) ?? shown.value)}`

  // The state viewer of sample, and its controls: a built-in widget has Turn off and no Remove.
  const opened = await pollMain(target, soon(), (value) => sampleRow(value)?.open === 'true' && sampleRow(value)?.viewer === true)
  note(`main opened=${JSON.stringify(sampleRow(opened.value))}`)
  if (!opened.ok) return `main: the state of sample did not open: ${JSON.stringify(sampleRow(opened.value) ?? opened.value)}`
  if (!sampleRow(opened.value).turnOff || sampleRow(opened.value).remove) return `main: the controls of sample are wrong: ${JSON.stringify(sampleRow(opened.value))}`
  // control_state_lost_on_close: a switch to Settings and back keeps the row open (the tab panels stay mounted).
  // Radix activates a tab on mousedown.
  const pressTab = (index) => evaluate(target.webSocketDebuggerUrl, `(() => {
    document.querySelectorAll('[data-brne=tab]')[${String(index)}]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
    return true
  })()`, deadline)
  const activeTab = () => evaluate(target.webSocketDebuggerUrl, "document.querySelector('[data-brne=tab][data-state=active]')?.textContent ?? null", deadline)
  await pressTab(SETTINGS_TAB)
  await delay(300)
  const switched = await activeTab()
  await pressTab(0)
  await delay(300)
  if (switched !== 'Settings' || await activeTab() !== 'Widgets') return `main: the tabs did not switch: ${String(switched)}`
  const kept = await pollMain(target, soon(), (value) => sampleRow(value)?.open === 'true')
  note(`main tab switch tabs=${String(switched)} row=${JSON.stringify(sampleRow(kept.value))}`)
  if (!kept.ok) return `main: a switch of the tab closed the row of sample: ${JSON.stringify(sampleRow(kept.value))}`
  await shootMain('main-page-state.png', deadline)

  // Turn off and Turn on from the page: the status of the row follows, and the row stays open.
  for (const [button, status] of [['turn-off', 'turned-off'], ['turn-on', 'live']]) {
    if (await clickMain(target, `[data-brne=widget-row][data-slug=sample] [data-brne=${button}]`, deadline) !== true) {
      const now = await pollMain(target, Date.now() + 1000, () => true)
      const bar = await withMenuBar(deadline, menuBarReadDeclaration()).catch((error) => ({ error: String(error) }))
      return `main: no ${button} in the row of sample: ${JSON.stringify({ page: now.value, panel: bar.panel ?? bar })}`
    }
    const changed = await pollMain(target, soon(), (value) => sampleRow(value)?.status === status)
    note(`main ${button}=${JSON.stringify({ row: sampleRow(changed.value), problems: changed.value?.problems })}`)
    if (!changed.ok) return `main: after ${button}, the status of sample is not ${status}: ${JSON.stringify(changed.value)}`
  }

  // main_widget.window_state: Hide in the row of sample hides its floating window, and the row shows Hidden with Show.
  // Show shows the window again, and the row shows Shown with Hide.
  for (const [button, window, text, visible] of [['hide', 'hidden', 'Hidden', false], ['show', 'shown', 'Shown', true]]) {
    if (await clickMain(target, `[data-brne=widget-row][data-slug=sample] [data-brne=${button}]`, deadline) !== true) {
      return `main: no ${button} in the row of sample: ${JSON.stringify(sampleRow((await pollMain(target, Date.now() + 1000, () => true)).value))}`
    }
    const other = button === 'hide' ? 'show' : 'hide'
    const changed = await pollMain(target, soon(), (value) => sampleRow(value)?.window === window && sampleRow(value)?.windowText === text && sampleRow(value)?.[other] === true)
    const shown = await waitWindowShown('sample', visible, soon())
    note(`main ${button}=${JSON.stringify({ row: sampleRow(changed.value), problems: changed.value?.problems, windowShown: shown })}`)
    if (!changed.ok) return `main: after ${button}, the row of sample does not show ${text} with ${other}: ${JSON.stringify(sampleRow(changed.value) ?? changed.value)}`
    if (shown !== visible) return `main: after ${button}, the window of sample ${visible ? 'does not show' : 'still shows'} (${String(shown)})`
  }
  // window_manager.header: Close in the more menu of the header of sample hides the window, and the row shows Hidden
  // with Show. Show in the row shows the window again.
  const headerClosed = await wmMain(deadline, `
    const failed = await click('close')
    if (failed !== undefined) return { failed }
    return until((wm) => !wm.visible && wm.pending === null, 5000)`)
  await withWidgetWindows(deadline, wmUnhover()).catch(() => undefined)
  if (headerClosed?.failed !== undefined) return `main: ${String(headerClosed.failed)}`
  const closedRow = await pollMain(target, soon(), (value) => sampleRow(value)?.window === 'hidden' && sampleRow(value)?.windowText === 'Hidden' && sampleRow(value)?.show === true)
  note(`main header close=${JSON.stringify({ window: headerClosed?.ok, row: sampleRow(closedRow.value) })}`)
  if (headerClosed?.ok !== true || !closedRow.ok) {
    const panelState = await mainPanelState(target, deadline)
    note(`main header close panel=${JSON.stringify(panelState)}`)
    if (headerClosed?.ok !== true) return `main: Close in the menu of the header did not hide the window of sample: ${JSON.stringify(headerClosed?.value ?? headerClosed)}; panel ${JSON.stringify(panelState)}`
    return `main: after Close in the menu of the header, the row of sample does not show Hidden with Show: ${JSON.stringify(sampleRow(closedRow.value) ?? closedRow.value)}; panel ${JSON.stringify(panelState)}`
  }
  if (await clickMain(target, '[data-brne=widget-row][data-slug=sample] [data-brne=show]', deadline) !== true) return 'main: no show in the row of sample after Close in the header'
  const reshown = await waitWindowShown('sample', true, soon())
  if (reshown !== true) return `main: after Close in the header and Show in the row, the window of sample does not show (${String(reshown)})`
  // panel_row_silent_on_chip: Minimise in the menu of the header makes the row show Minimised with Hide, and a click on
  // the chip makes the row show Shown again.
  const headerMinimised = await wmMain(deadline, `
    const failed = await click('minimise')
    if (failed !== undefined) return { failed }
    hover({ x: -100000, y: -100000 })
    return until((wm) => !wm.visible && wm.chip?.shown === true && wm.pending === null && wm.host?.minimised === true, 5000)`)
  await withWidgetWindows(deadline, wmUnhover()).catch(() => undefined)
  if (headerMinimised?.failed !== undefined) return `main: ${String(headerMinimised.failed)}`
  const minimisedRow = await pollMain(target, soon(), (value) => sampleRow(value)?.window === 'minimised' && sampleRow(value)?.windowText === 'Minimised' && sampleRow(value)?.hide === true && sampleRow(value)?.show === false)
  note(`main header minimise=${JSON.stringify({ window: headerMinimised?.ok, row: sampleRow(minimisedRow.value) })}`)
  if (headerMinimised?.ok !== true) return `main: Minimise in the menu of the header did not make sample a chip: ${JSON.stringify(headerMinimised?.value ?? headerMinimised)}`
  if (!minimisedRow.ok) return `main: while sample is minimised, the row of sample does not show Minimised with Hide: ${JSON.stringify(sampleRow(minimisedRow.value) ?? minimisedRow.value)}`
  const unminimised = await wmMain(deadline, `
    const pressed = await pressChip({ x: 0, y: 0 })
    if (typeof pressed === 'string') return { failed: pressed }
    hover({ x: -100000, y: -100000 })
    return until((wm) => wm.visible && wm.chip === null && wm.pending === null && wm.host?.minimised === false, 5000)`)
  await withWidgetWindows(deadline, wmUnhover()).catch(() => undefined)
  if (unminimised?.failed !== undefined || unminimised?.ok !== true) return `main: a click on the chip of sample did not show the window again: ${JSON.stringify(unminimised)}`
  const unminimisedRow = await pollMain(target, soon(), (value) => sampleRow(value)?.window === 'shown' && sampleRow(value)?.windowText === 'Shown' && sampleRow(value)?.hide === true)
  if (!unminimisedRow.ok) return `main: after a click on the chip, the row of sample does not show Shown: ${JSON.stringify(sampleRow(unminimisedRow.value) ?? unminimisedRow.value)}`
  return await checkMainWindowControls(target, deadline) ?? await checkMainWrites(target, closed, deadline) ?? await checkMainCatchUp(target, deadline)
}

/** Read the Widgets tab of the page of main (main_widget.widgets): the grid, each tile, each card, and the head. */
function tilesReadExpression() {
  return `JSON.stringify((() => {
  const grid = document.querySelector('[data-brne=grid]')
  const face = (node) => ({
    slug: node.dataset.slug, face: node.dataset.face, lead: node.dataset.lead, open: node.dataset.open, hidden: node.hidden,
    eye: node.querySelector('[data-brne=eye]')?.dataset.action ?? null,
    power: node.querySelector('[data-brne=power]')?.getAttribute('aria-checked') ?? null,
    strip: node.querySelector('[data-brne=tile-strip]') !== null,
    status: node.querySelector('[data-brne=status]')?.dataset.kind ?? null,
    reason: node.querySelector('[data-brne=card-reason]')?.textContent ?? null,
    reload: node.querySelector('[data-brne=reload]') !== null,
    busy: node.querySelector('[data-brne=row-busy]') !== null,
    width: Math.round(node.getBoundingClientRect().width),
  })
  return {
    open: document.querySelector('[data-brne=widget-table]')?.dataset.open ?? null,
    columns: grid?.dataset.columns ?? null,
    compact: grid?.dataset.compact ?? null,
    drawnColumns: grid === null ? null : getComputedStyle(grid).gridTemplateColumns.split(' ').filter((part) => part !== '').length,
    gridWidth: grid === null ? null : Math.round(grid.getBoundingClientRect().width),
    tiles: [...document.querySelectorAll('[data-brne=grid] > [data-brne=widget-row]:not([data-face=card])')].map(face),
    cards: [...document.querySelectorAll('[data-brne=grid] > [data-brne=widget-row][data-face=card]')].map(face),
    onScreen: document.querySelector('[data-brne=on-screen]')?.textContent ?? null,
    showAll: document.querySelector('[data-brne=show-all]')?.disabled ?? null,
    hideAll: document.querySelector('[data-brne=hide-all]')?.disabled ?? null,
    filter: document.querySelector('[data-brne=widget-filter]') !== null,
    problems: [...document.querySelectorAll('[data-brne=main-problem], [data-brne=control-error]')].map((node) => node.textContent),
  }
})())`
}

/** Poll the Widgets tab of the page of main until `accept` takes the read value. */
async function pollTiles(target, until, accept) {
  let last
  while (Date.now() < until) {
    try {
      last = JSON.parse(String(await evaluate(target.webSocketDebuggerUrl, tilesReadExpression(), until)))
      if (accept(last)) return { value: last, ok: true }
    } catch (error) {
      last = { error: error instanceof Error ? error.message : 'evaluate failed' }
    }
    await delay(250)
  }
  return { value: last, ok: false }
}

/**
 * A widget bundle for the grid checks: the slug `smoke-tile-<n>` in the row `berberine-widget-smoke-tile-<n>`, with
 * one query. It installs through the plugin manager with no gates, as the fixture of the blame check. Gives its folder.
 */
function writeTileBundle(n) {
  const name = `berberine-widget-smoke-tile-${String(n)}`
  const folder = join(temp, 'tiles', `tile-${String(n)}`)
  return mkdir(folder, { recursive: true }).then(() => {
    writeFileSync(join(folder, 'package.json'), `${JSON.stringify({ name, version: '1.0.0', type: 'module', exports: './index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } }, null, 2)}\n`)
    writeFileSync(join(folder, 'cordis.patch.yml'), `- insert:\n    - id: ${name}\n      name: ${name}\n`)
    writeFileSync(join(folder, 'index.js'), `export const name = ${JSON.stringify(name)}
export const inject = ['widgets']
export function apply(ctx) {
  ctx.widgets.register({
    slug: 'smoke-tile-${String(n)}',
    title: 'Tile ${String(n)}',
    program: 'root = Card([CardHeader("Tile ${String(n)}", "grid check")])\\n',
    initialState: { n: ${String(n)} },
    actions: [{ name: 'get', kind: 'query', handler: (_args, w) => w.state }],
  })
}
`)
    return { name, folder }
  })
}

/** Remove the bundle `name` through the plugin manager of the host. */
async function removeBundle(name, deadline) {
  return withHostLoader(deadline, async (session, loaderId) => {
    const call = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: loaderId,
      awaitPromise: true,
      returnByValue: true,
      arguments: [{ value: name }],
      functionDeclaration: pinnedFunction(`async function (name) {
        if (this.length !== 1) throw new Error("Loader instances " + this.length);
        const manager = this[0].ctx?.get?.("pluginManager") ?? this[0].ctx?.pluginManager;
        if (manager === undefined || typeof manager.removeBundle !== "function") throw new Error("no pluginManager on Loader ctx");
        const hmr = this[0].ctx?.get?.("hmr");
        return await (hmr === undefined ? manager.removeBundle(name) : hmr.executing.exit(() => manager.removeBundle(name)));
      }`),
    })
    if (call?.exceptionDetails) throw new Error(String(call.exceptionDetails.exception?.description ?? call.exceptionDetails.text ?? 'remove failed'))
    return call?.result?.value
  })
}

/** Save a PNG of the Widgets tab of the open panel in TILES_SHOTS, with the page at its top. */
async function shootTiles(target, name, deadline) {
  await evaluate(target.webSocketDebuggerUrl, '(() => { window.scrollTo(0, 0); return true })()', deadline)
  await delay(300)
  return shootMain(name, deadline, TILES_SHOTS)
}

/**
 * main_widget.widgets (unit main.tiles): the tiles of the Widgets tab. With only sample, the grid has one tile that
 * spans the row. The eye of sample hides and shows its window, and the switch turns it off and on. The eye of a tile that
 * is off calls nothing. With 5 tiles the grid has two columns and no lead tile; Hide all hides each window, and Show all
 * shows each one. With 8 tiles the grid has three compact columns. The detail of sample has its controls. An agent
 * widget whose timer throws crashes the host, and the next host shows it as a card with the reason. After a change of
 * its source, Reload in the card reinstalls it, and it is a tile again. The check saves grid-1.png, grid-5.png,
 * grid-8.png, detail.png, and failed.png in $TMPDIR/berberine-main-tiles/.
 */
async function checkMainTiles(target, deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const tile = (value, slug) => value.tiles?.find((item) => item.slug === slug)
  const inTile = (slug, control) => `[data-brne=widget-row][data-slug="${slug}"] [data-brne=${control}]`
  await pressMainTab(target, 0, deadline)
  await clickMain(target, '[data-brne=detail-back]', deadline)

  // One tile: sample spans the row, on screen, with its strip.
  const one = await pollTiles(target, soon(), (value) => value.open === 'false' && value.tiles?.length === 1 && tile(value, 'sample')?.face === 'shown')
  note(`main tiles one=${JSON.stringify(one.value)}`)
  if (!one.ok) return `main tiles: the Widgets tab does not show one tile of sample on screen: ${JSON.stringify(one.value)}`
  const lone = tile(one.value, 'sample')
  if (lone.lead !== 'true' || lone.width !== one.value.gridWidth || lone.strip !== true || lone.eye !== 'hide' || lone.power !== 'true' || one.value.cards.length !== 0
    || one.value.onScreen !== 'On screen · 1 of 1' || one.value.filter) {
    return `main tiles: with one widget, the tile of sample does not span the row on screen with its strip, its eye, and its switch: ${JSON.stringify(one.value)}`
  }
  await shootTiles(target, 'grid-1.png', deadline)

  // The eye hides and shows the window of sample.
  for (const [face, action, visible] of [['hidden', 'show', false], ['shown', 'hide', true]]) {
    if (await clickMain(target, inTile('sample', 'eye'), deadline) !== true) return 'main tiles: no eye on the tile of sample'
    const changed = await pollTiles(target, soon(), (value) => tile(value, 'sample')?.face === face && tile(value, 'sample').eye === action && !tile(value, 'sample').busy)
    const shown = await waitWindowShown('sample', visible, soon())
    note(`main tiles eye ${face}=${JSON.stringify({ tile: tile(changed.value, 'sample'), shown })}`)
    if (!changed.ok || shown !== visible) return `main tiles: after a click of the eye, the tile of sample is not ${face} or its window ${visible ? 'does not show' : 'still shows'}: ${JSON.stringify({ tile: tile(changed.value, 'sample') ?? changed.value, shown })}`
    if (face === 'hidden' && (tile(changed.value, 'sample').strip || changed.value.onScreen !== 'On screen · 0 of 1')) return `main tiles: a hidden tile keeps its strip or the count: ${JSON.stringify(changed.value)}`
  }

  // The switch turns sample off: the tile is off, and its eye calls nothing. Then the switch turns it on again.
  if (await clickMain(target, inTile('sample', 'power'), deadline) !== true) return 'main tiles: no switch on the tile of sample'
  const off = await pollTiles(target, soon(), (value) => tile(value, 'sample')?.face === 'off' && tile(value, 'sample').power === 'false' && tile(value, 'sample').status === 'turned-off' && !tile(value, 'sample').busy)
  note(`main tiles off=${JSON.stringify(tile(off.value, 'sample') ?? off.value)}`)
  if (!off.ok) return `main tiles: the switch did not turn sample off: ${JSON.stringify(tile(off.value, 'sample') ?? off.value)}`
  await evaluate(target.webSocketDebuggerUrl, countCallsSource(), deadline)
  if (await clickMain(target, inTile('sample', 'eye'), deadline) !== true) return 'main tiles: no eye on the tile of sample while it is off'
  await delay(1000)
  const offCalls = await countedCalls(target, deadline)
  const offWindow = await windowShown('sample', deadline)
  note(`main tiles eye while off calls=${JSON.stringify(offCalls)} window=${String(offWindow)}`)
  if ((offCalls?.show ?? 0) > 0 || (offCalls?.hide ?? 0) > 0 || offWindow === true) return `main tiles: the eye of a tile that is off called ${JSON.stringify(offCalls)}, and the window shows ${String(offWindow)}`
  if (await clickMain(target, inTile('sample', 'power'), deadline) !== true) return 'main tiles: no switch on the tile of sample while it is off'
  const on = await pollTiles(target, soon(), (value) => tile(value, 'sample')?.face === 'shown' && tile(value, 'sample').power === 'true' && tile(value, 'sample').status === 'live')
  if (!on.ok || await waitWindowShown('sample', true, soon()) !== true) return `main tiles: the switch did not turn sample on with its window: ${JSON.stringify(tile(on.value, 'sample') ?? on.value)}`

  // Five tiles: two columns, no lead tile. Hide all and Show all.
  const bundles = []
  try {
    for (let n = 1; n <= 7; n += 1) bundles.push(await writeTileBundle(n))
    for (const bundle of bundles.slice(0, 4)) {
      const installed = await installBundle(bundle.folder, deadline)
      if (installed?.application !== 'applied') return `main tiles: the bundle ${bundle.name} did not apply: ${JSON.stringify(installed)}`
    }
    const five = await pollTiles(target, soon(), (value) => value.tiles?.length === 5 && value.tiles.every((item) => item.face === 'shown'))
    note(`main tiles five=${JSON.stringify(five.value)}`)
    if (!five.ok) return `main tiles: the tab does not show 5 tiles on screen: ${JSON.stringify(five.value)}`
    if (five.value.columns !== '2' || five.value.drawnColumns !== 2 || five.value.compact !== 'false' || five.value.tiles.some((item) => item.lead === 'true')) {
      return `main tiles: with 5 tiles, the grid does not have two columns and no lead tile: ${JSON.stringify(five.value)}`
    }
    await shootTiles(target, 'grid-5.png', deadline)
    const slugs = five.value.tiles.map((item) => item.slug)
    for (const [button, face, visible, count] of [['hide-all', 'hidden', false, 0], ['show-all', 'shown', true, 5]]) {
      if (await clickMain(target, `[data-brne=${button}]`, deadline) !== true) return `main tiles: no ${button}`
      const all = await pollTiles(target, soon(), (value) => value.tiles?.length === 5 && value.tiles.every((item) => item.face === face) && value.onScreen === `On screen · ${String(count)} of 5`)
      const windows = []
      for (const slug of slugs) windows.push(await waitWindowShown(slug, visible, soon()))
      note(`main tiles ${button}=${JSON.stringify({ tiles: all.value?.tiles?.map((item) => item.face), onScreen: all.value?.onScreen, windows })}`)
      if (!all.ok || windows.some((shown) => shown !== visible)) return `main tiles: ${button} did not make each of the 5 windows ${face}: ${JSON.stringify({ read: all.value, windows })}`
    }

    // Eight tiles: three compact columns.
    for (const bundle of bundles.slice(4)) {
      const installed = await installBundle(bundle.folder, deadline)
      if (installed?.application !== 'applied') return `main tiles: the bundle ${bundle.name} did not apply: ${JSON.stringify(installed)}`
    }
    const eight = await pollTiles(target, soon(), (value) => value.tiles?.length === 8)
    note(`main tiles eight=${JSON.stringify({ columns: eight.value?.columns, drawn: eight.value?.drawnColumns, compact: eight.value?.compact, tiles: eight.value?.tiles?.length })}`)
    if (!eight.ok || eight.value.columns !== '3' || eight.value.drawnColumns !== 3 || eight.value.compact !== 'true' || eight.value.filter) {
      return `main tiles: with 8 tiles, the grid does not have three compact columns: ${JSON.stringify(eight.value)}`
    }
    await shootTiles(target, 'grid-8.png', deadline)

    // The detail of sample: the controls, the window, and the closed line Details.
    if (await clickMain(target, inTile('sample', 'row-toggle'), deadline) !== true) return 'main tiles: no body on the tile of sample'
    const detail = await pollMain(target, soon(), (value) => {
      const row = value.rows?.find((item) => item.slug === 'sample')
      return row?.open === 'true' && /^\d+$/u.test(row.rev ?? '') && row.turnOff && row.hide && row.layerSwitch !== null && row.lockSwitch !== null && row.window === 'shown'
    })
    note(`main tiles detail=${JSON.stringify(detail.value?.rows?.find((item) => item.slug === 'sample') ?? detail.value)}`)
    if (!detail.ok) return `main tiles: the detail of sample does not show its controls, its window, and its state rev: ${JSON.stringify(detail.value?.rows?.find((item) => item.slug === 'sample') ?? detail.value)}`
    await shootTiles(target, 'detail.png', deadline)
    await clickMain(target, '[data-brne=detail-back]', deadline)
    const back = await pollTiles(target, soon(), (value) => value.open === 'false' && value.tiles?.length === 8)
    if (!back.ok) return `main tiles: the back control of the detail did not show the grid again: ${JSON.stringify(back.value)}`

    const failing = await checkFailedCard(target, deadline)
    if (failing !== undefined) return failing
  } finally {
    for (const bundle of bundles) await removeBundle(bundle.name, deadline).catch((error) => { note(`main tiles: remove ${bundle.name}: ${error instanceof Error ? error.message : String(error)}`) })
  }
  const cleaned = await pollTiles(target, soon(), (value) => value.tiles?.length === 1 && value.cards?.length === 0)
  if (!cleaned.ok) return `main tiles: after the removes, the tab does not show only sample: ${JSON.stringify(cleaned.value)}`
  // The steps after this one read the state rev in the open detail of sample.
  if (await clickMain(target, inTile('sample', 'row-toggle'), deadline) !== true) return 'main tiles: no body on the tile of sample at the end'
  const reopened = await pollMain(target, soon(), (value) => value.rows?.find((item) => item.slug === 'sample')?.open === 'true')
  if (!reopened.ok) return `main tiles: the detail of sample did not open at the end: ${JSON.stringify(reopened.value)}`
  return undefined
}

/**
 * A failed widget card with Reload (main_widget.widgets): the agent widget smoke-failing has a timer that throws 8 s after
 * it loads, after the gates and the install end. The throw ends the host, and the next host keeps the row in
 * quarantine: the tab shows a card with the reason. The check removes the throw from the source folder, and Reload in
 * the card runs the gates again and replaces the bundle. The widget is a tile again, and the host does not crash.
 */
async function checkFailedCard(target, deadline) {
  const until = Math.min(deadline, Date.now() + 150_000)
  const slug = 'smoke-failing'
  const card = (value) => value.cards?.find((item) => item.slug === slug)
  const throwLine = "  ctx.timeout(() => { throw new Error('smoke-failing: the timer threw') }, 8000)\n"
  let call = await mcpClient(deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const template = await tool('widget_template', { slug, title: 'Smoke Failing' })
  const dir = join(temp, slug)
  for (const file of template.body?.files ?? []) {
    await mkdir(join(dir, file.path, '..'), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  const source = join(dir, 'src', 'index.ts')
  if (!existsSync(source)) return `main tiles: widget_template gave no src/index.ts: ${JSON.stringify(template.body).slice(0, 300)}`
  const text = readFileSync(source, 'utf8')
  const head = 'export function apply(ctx: WidgetContext): void {\n'
  if (!text.includes(head)) return 'main tiles: the template has no apply function to change'
  writeFileSync(source, text.replace(head, head + throwLine))
  const start = Date.now()
  const oldPid = hostPid
  const installed = await tool('widget_install', { dir })
  note(`main tiles failing install=${JSON.stringify(installed.body?.error ?? installed.body?.application)}`)
  if (installed.isError || installed.body?.application !== 'applied') return `main tiles: widget_install of ${slug} failed: ${JSON.stringify(installed.body?.error ?? installed.body)}`
  const crash = await waitForSupervisor(start, (event) => event.event === 'host-failed', until)
  note(`main tiles failing host-failed=${JSON.stringify(crash)}`)
  if (crash === undefined) return `main tiles: the timer of ${slug} did not end the host`
  if (!await waitForNewHost(oldPid, until)) return 'main tiles: no new host after the crash'
  const failed = await pollTiles(target, until, (value) => card(value)?.status === 'failed' && (card(value).reason ?? '').includes('the timer threw') && card(value).reload)
  note(`main tiles failed card=${JSON.stringify(card(failed.value) ?? failed.value)}`)
  if (!failed.ok) return `main tiles: after the crash, the tab does not show a failed card of ${slug} with the reason and Reload: ${JSON.stringify(failed.value)}`
  if (failed.value.tiles.some((item) => item.slug === slug)) return `main tiles: the failed widget ${slug} also has a tile`
  await shootTiles(target, 'failed.png', deadline)

  // A changed source lifts the quarantine at a successful install: Reload runs the gates again on the source folder.
  writeFileSync(source, readFileSync(source, 'utf8').replace(throwLine, ''))
  const reloadAt = Date.now()
  if (await clickMain(target, `[data-brne=widget-row][data-slug="${slug}"] [data-brne=reload]`, deadline) !== true) return `main tiles: no Reload in the card of ${slug}`
  const live = await pollTiles(target, until, (value) => value.tiles?.find((item) => item.slug === slug)?.status === 'live' && card(value) === undefined)
  note(`main tiles after reload=${JSON.stringify({ tile: live.value?.tiles?.find((item) => item.slug === slug), cards: live.value?.cards, problems: live.value?.problems })}`)
  if (!live.ok) return `main tiles: Reload in the card did not bring ${slug} back as a live tile: ${JSON.stringify(live.value)}`
  await delay(10_000)
  const again = noCrashSince(reloadAt, 'after Reload')
  if (again !== undefined) return `main tiles: ${again}`
  call = await mcpClient(deadline)
  const removed = await tool('widget_remove', { slug })
  if (removed.isError) return `main tiles: widget_remove of ${slug} failed: ${JSON.stringify(removed.body?.error)}`
  return undefined
}

/** The checks of the window controls in the row of sample (window_manager.panel). The hover hook goes back at the end. */
async function checkMainWindowControls(target, deadline) {
  try {
    return await checkMainWindowSteps(target, deadline)
  } finally {
    await withWidgetWindows(deadline, wmUnhover()).catch(() => undefined)
  }
}

/**
 * window_manager.panel: the open row of sample shows the layer top, no lock, and the default position. The layer switch
 * in the row makes isAlwaysOnTop() and isVisibleOnAllWorkspaces() of the window false, and does not move it. A second
 * click makes them true. The lock switch makes isMovable() false, then true. The header has no lock control: while the
 * lock switch is on, the header shows no pin mark, the menu has no Lock Position, and a drag on the header does not move
 * the window. After a drag on the header, the row shows the position. Two clicks of the layer switch then keep the window at that position, and the record keeps the
 * position and its choice. Reset position in the row moves the window to the default position: the frame of the Host
 * and the query `widgets` of main have no position. The check saves $TMPDIR/berberine-wm-panel/row.png while the row shows a stored position.
 */
async function checkMainWindowSteps(target, deadline) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const sampleRow = (value) => value.rows?.find((row) => row.slug === 'sample')
  const inRow = (control) => `[data-brne=widget-row][data-slug=sample] [data-brne=${control}]`
  const first = await pollMain(target, soon(), (value) => sampleRow(value)?.layer === 'top' && sampleRow(value).layerSwitch === 'true'
    && sampleRow(value).locked === 'false' && sampleRow(value).lockSwitch === 'false' && sampleRow(value).position === 'default' && sampleRow(value).resetDisabled === true)
  note(`main window fields=${JSON.stringify(sampleRow(first.value))}`)
  if (!first.ok) return `main: the row of sample does not show the layer top, no lock, and the default position: ${JSON.stringify(sampleRow(first.value) ?? first.value)}`
  const start = await wmMain(deadline, 'return until((wm) => wm.visible && wm.loaded && wm.barLoaded && wm.top && wm.allSpaces && wm.movable && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 10000)')
  if (start?.ok !== true) return `main: the window of sample is not on top, movable, and at the default position before the row controls: ${JSON.stringify(start)}`

  // The layer switch of the row: the layer changes on the window, and the window does not move.
  for (const [layer, top] of [['normal', false], ['top', true]]) {
    const before = start.value.bounds
    if (await clickMain(target, inRow('layer-switch'), deadline) !== true) return 'main: no layer switch in the row of sample'
    const row = await pollMain(target, soon(), (value) => sampleRow(value)?.layer === layer && sampleRow(value).layerSwitch === String(top) && sampleRow(value).busy === false)
    const window = await wmMain(deadline, `return until((wm) => wm.top === ${String(top)} && wm.allSpaces === ${String(top)} && wm.host?.layer === ${JSON.stringify(layer)}, 5000)`)
    note(`main layer ${layer}=${JSON.stringify({ row: sampleRow(row.value), problems: row.value?.problems, window: window?.value === undefined ? window : { top: window.value.top, allSpaces: window.value.allSpaces, host: window.value.host?.layer, bounds: window.value.bounds } })}`)
    if (!row.ok) return `main: after a click of the layer switch, the row of sample does not show the layer ${layer}: ${JSON.stringify(sampleRow(row.value) ?? row.value)}`
    if (window?.ok !== true) return `main: after a click of the layer switch, isAlwaysOnTop() or isVisibleOnAllWorkspaces() of the window of sample is not ${String(top)}: ${JSON.stringify(window)}`
    // check_marks_not_checked_after_change: the menu and the all-desktops mark of the header show the layer of the panel.
    const shownMarks = await wmMain(deadline, 'return marks()')
    note(`main layer ${layer} marks=${JSON.stringify(shownMarks)}`)
    if (shownMarks?.layer !== String(top) || shownMarks.layerMark !== top || shownMarks.closed !== true) return `main: after a click of the layer switch, the header does not show Show on All Desktops ${top ? 'with' : 'without'} a check mark and its mark: ${JSON.stringify(shownMarks)}`
    const after = window.value.bounds
    if (after.x !== before.x || after.y !== before.y) return `main: a click of the layer switch moved the window of sample: ${JSON.stringify({ before, after })}`
  }

  // The lock switch of the row: the window can not move, then it can again.
  for (const locked of [true, false]) {
    if (await clickMain(target, inRow('lock-switch'), deadline) !== true) return 'main: no lock switch in the row of sample'
    const row = await pollMain(target, soon(), (value) => sampleRow(value)?.locked === String(locked) && sampleRow(value).lockSwitch === String(locked) && sampleRow(value).busy === false)
    const window = await wmMain(deadline, `return until((wm) => wm.movable === ${String(!locked)} && wm.host?.locked === ${String(locked)}, 5000)`)
    note(`main lock ${String(locked)}=${JSON.stringify({ row: sampleRow(row.value), movable: window?.value?.movable, host: window?.value?.host?.locked })}`)
    if (!row.ok) return `main: after a click of the lock switch, the row of sample does not show ${locked ? 'Locked' : 'Not locked'}: ${JSON.stringify(sampleRow(row.value) ?? row.value)}`
    if (window?.ok !== true) return `main: after a click of the lock switch, isMovable() of the window of sample is not ${String(!locked)}: ${JSON.stringify(window)}`
    // window_manager.header: the header has no lock control. While the lock switch is on, the header shows no pin mark,
    // the menu has no Lock Position, and a drag on the header does not move the window.
    const shown = await wmMain(deadline, `
      const menu = await marks()
      const held = ${String(locked)} ? await drag({ x: 60, y: 45 }) : null
      return { menu, held, lockParts: (await header()).lockParts }`)
    note(`main lock ${String(locked)} header=${JSON.stringify(shown)}`)
    if (shown?.menu?.lock !== null || shown.menu.lockMark !== false || shown.lockParts !== 0 || shown.menu.closed !== true) {
      return `main: with the lock switch ${locked ? 'on' : 'off'}, the header shows a pin mark or the menu shows Lock Position: ${JSON.stringify(shown)}`
    }
    const held = shown.held
    if (locked && (typeof held === 'string' || held?.started !== false || held.after.x !== held.before.x || held.after.y !== held.before.y)) {
      return `main: a drag on the header moved the window of sample that the lock switch locked: ${JSON.stringify(held)}`
    }
  }

  // A drag on the header stores a position, and the row shows it. Reset position in the row deletes it.
  const dragged = await wmMain(deadline, `
    const moved = await drag({ x: 60, y: 45 })
    if (typeof moved === 'string') return { failed: moved }
    const stored = await until((wm) => wm.pending === null && wm.host?.position?.x === wm.bounds.x && wm.host?.position?.y === wm.bounds.y, 5000)
    return { moved, stored: stored.ok, host: stored.value.host?.position, home: stored.value.home }`)
  note(`main drag=${JSON.stringify(dragged)}`)
  if (dragged?.failed !== undefined) return `main: ${String(dragged.failed)}`
  const { moved } = dragged ?? {}
  if (moved?.started !== true || moved.after.x !== moved.before.x + 60 || moved.after.y !== moved.before.y + 45 || dragged.stored !== true) {
    return `main: a drag on the header did not move the window of sample by 60, 45 and store its position: ${JSON.stringify(dragged)}`
  }
  const position = `${String(dragged.host.x)}, ${String(dragged.host.y)}`
  const placed = await pollMain(target, soon(), (value) => sampleRow(value)?.position === position && sampleRow(value).resetDisabled === false)
  note(`main position=${JSON.stringify(sampleRow(placed.value))}`)
  if (!placed.ok) return `main: after a drag, the row of sample does not show the position ${position}: ${JSON.stringify(sampleRow(placed.value) ?? placed.value)}`

  // layer_no_move_check_vacuous: with a stored position, the layer switch keeps the window in place, and the record
  // keeps the position and its choice.
  const sampleWindowData = () => hostWidgets(deadline, "async (widgets) => (await widgets.call('main', 'widgets', {}, { caller: 'smoke-main' })).result?.widgets?.find((row) => row.slug === 'sample')?.windowData ?? null", [])
  for (const [layer, top] of [['normal', false], ['top', true]]) {
    if (await clickMain(target, inRow('layer-switch'), deadline) !== true) return 'main: no layer switch in the row of sample'
    const row = await pollMain(target, soon(), (value) => sampleRow(value)?.layer === layer && sampleRow(value).busy === false)
    const window = await wmMain(deadline, `return until((wm) => wm.top === ${String(top)} && wm.allSpaces === ${String(top)} && wm.host?.layer === ${JSON.stringify(layer)}, 5000)`)
    const record = await sampleWindowData()
    note(`main layer ${layer} at ${position}=${JSON.stringify({ row: sampleRow(row.value), window: window?.value === undefined ? window : { top: window.value.top, bounds: window.value.bounds, host: window.value.host?.position }, record })}`)
    if (!row.ok) return `main: with a stored position, the layer switch did not change the row of sample to ${layer}: ${JSON.stringify(sampleRow(row.value) ?? row.value)}`
    if (window?.ok !== true) return `main: with a stored position, after a click of the layer switch, isAlwaysOnTop() of the window of sample is not ${String(top)}: ${JSON.stringify(window)}`
    const { bounds, host } = window.value
    if (bounds.x !== dragged.host.x || bounds.y !== dragged.host.y || host?.position?.x !== dragged.host.x || host.position.y !== dragged.host.y) {
      return `main: a click of the layer switch moved the window of sample from its stored position ${position}: ${JSON.stringify({ bounds, host: host?.position ?? null })}`
    }
    if (sampleRow(row.value).position !== position || record?.x !== dragged.host.x || record.y !== dragged.host.y || record.chosen?.includes('x') !== true || !record.chosen.includes('y')) {
      return `main: a click of the layer switch deleted the stored position ${position} of sample or its choice: ${JSON.stringify({ row: sampleRow(row.value)?.position, record })}`
    }
  }
  await evaluate(target.webSocketDebuggerUrl, `(() => { document.querySelector(${JSON.stringify(inRow('window-layer'))})?.scrollIntoView({ block: 'center' }); return true })()`, deadline)
  await delay(200)
  await shootMain('row.png', deadline, WM_PANEL_SHOTS)
  if (await clickMain(target, inRow('reset-position'), deadline) !== true) return 'main: no Reset position in the row of sample'
  const reset = await wmMain(deadline, 'return until((wm) => wm.host?.position === null && wm.bounds.x === wm.home.x && wm.bounds.y === wm.home.y, 5000)')
  const resetRow = await pollMain(target, soon(), (value) => sampleRow(value)?.position === 'default' && sampleRow(value).resetDisabled === true)
  const record = await sampleWindowData()
  note(`main reset=${JSON.stringify({ window: reset?.value === undefined ? reset : { bounds: reset.value.bounds, home: reset.value.home, host: reset.value.host?.position }, row: sampleRow(resetRow.value), record })}`)
  if (reset?.ok !== true) return `main: Reset position did not move the window of sample to the default position: ${JSON.stringify({ bounds: reset?.value?.bounds, home: reset?.value?.home, host: reset?.value?.host?.position })}`
  if (record === null || record.x !== undefined || record.y !== undefined || record.chosen?.includes('x') !== false) return `main: after Reset position, the record of sample still has a position: ${JSON.stringify(record)}`
  if (!resetRow.ok) return `main: after Reset position, the row of sample does not show the default position: ${JSON.stringify(sampleRow(resetRow.value) ?? resetRow.value)}`
  return undefined
}

async function checkHello(page, deadline) {
  let text = ''
  while (Date.now() < deadline && text !== 'hello') {
    try {
      text = String(await evaluate(page.webSocketDebuggerUrl,
        "document.querySelector('[data-berberine-hello]')?.textContent ?? ''", deadline) ?? '')
    } catch (error) {
      note(`hello evaluate error=${error instanceof Error ? error.message : 'unknown'}`)
    }
    if (text !== 'hello') await delay(250)
  }
  const targets = await (await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`)).json()
  const welcome = targets.map((target) => String(target?.url)).filter((url) => url.includes('welcome'))
  note(`hello text=${text || 'missing'} welcome=${welcome.join(',') || 'none'}`)
  if (text !== 'hello') return `hello text: ${text || 'missing'}`
  return welcome.length === 0 ? undefined : `hello: welcome window ${welcome.join(',')}`
}

function traceReadExpression() {
  return `(async () => {
  const id = \`\${Date.now().toString(36)}\${Math.random().toString(36).slice(2, 6)}\`
  const prefix = \`smoke-trace-\${id}-\`
  const T = Date.now()
  const messages = []
  const out = {}
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, 10000)
  let reader
  const decode = new TextDecoder()
  let buffer = ''
  const takeFrame = (frame) => {
    const line = frame.split('\\n').find((item) => item.startsWith('data: '))
    if (line === undefined) return
    messages.push(JSON.parse(line.slice(6)))
  }
  const STEPS = ['app-ready', 'host-started', 'host-ready', 'main-window-open', 'trace-window-open']
  const bootIds = () => (window.__DSH_BOOT__?.entries ?? []).map((entry) => entry.id)
  const hasStep = (name) => messages.some((message) => message.process === 'main' && message.kind === 'step' && message.name === name && message.state === 'done')
  const hasClientRow = (id) => messages.some((message) => message.process === 'client' && message.kind === 'plugin' && message.name === id)
  const hasClientLoader = () => messages.some((message) => message.process === 'client' && message.kind === 'service' && message.name === 'loader' && message.state === 'up')
  const hasSources = () => STEPS.every(hasStep) && bootIds().length > 0 && bootIds().every(hasClientRow) && hasClientLoader()
  const pull = async (done) => {
    while (!done()) {
      if (reader === undefined) return false
      let step
      try {
        step = await reader.read()
      } catch (error) {
        if (error && error.name === 'AbortError') return false
        throw error
      }
      if (step.done) return false
      buffer += decode.decode(step.value, { stream: true })
      let split = buffer.indexOf('\\n\\n')
      while (split !== -1) {
        takeFrame(buffer.slice(0, split))
        buffer = buffer.slice(split + 2)
        split = buffer.indexOf('\\n\\n')
      }
    }
    return true
  }
  try {
    const response = await fetch('api/trace', { signal: controller.signal })
    out.status = response.status
    out.type = response.headers.get('content-type')
    if (response.status === 200) {
      reader = response.body.getReader()
      const hasWeb = () => messages.some((message) => message.process === 'host' && message.kind === 'service' && message.name === 'webServer' && message.state === 'up')
      await pull(hasWeb)
      out.found = hasWeb()
      if (out.found === true) {
        const page = await fetch('trace')
        out.page = page.status
        out.pageType = page.headers.get('content-type')
        const mixed = { time: T, process: 'main', kind: 'step', name: prefix + 'mixed', state: 'done' }
        const main = { time: T, process: 'main', kind: 'step', name: prefix + 'main', state: 'done', detail: 'smoke' }
        const client = { time: T, process: 'client', window: 'main', kind: 'service', name: prefix + 'client', state: 'up' }
        const post = async (body) => fetch('api/trace', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        const empty = await post([])
        out.postEmpty = empty.status
        const bad = await post([{ process: 'host' }])
        out.postBad = bad.status
        const mixedAnswer = await post([mixed, { process: 'host' }])
        out.postMixed = mixedAnswer.status
        const good = await post([{ seq: 0, ...main }, client])
        out.postGood = good.status
        if (good.status === 200) out.added = (await good.json()).added
        const hasClient = () => messages.some((message) => message.name === prefix + 'client')
        await pull(() => hasClient() && hasSources())
        const mainCopy = messages.find((message) => message.name === prefix + 'main')
        const clientCopy = messages.find((message) => message.name === prefix + 'client')
        const withoutSeq = (message) => {
          const copy = { ...message }
          delete copy.seq
          return JSON.stringify(copy)
        }
        out.leak = messages.some((message) => message.name === prefix + 'mixed')
        out.echoMain = mainCopy !== undefined && withoutSeq(mainCopy) === JSON.stringify(main)
        out.echoClient = clientCopy !== undefined && withoutSeq(clientCopy) === JSON.stringify(client)
        out.echoSeq = mainCopy !== undefined && clientCopy !== undefined && clientCopy.seq === mainCopy.seq + 1
      }
    }
  } catch (error) {
    if (!(error && error.name === 'AbortError')) out.error = error instanceof Error ? error.message : String(error)
  } finally {
    clearTimeout(timer)
    controller.abort()
    out.count = messages.length
    out.seqOk = messages.every((message, index) => message.seq === index + 1)
    const processes = []
    for (const message of messages) {
      if (typeof message.name === 'string' && message.name.startsWith('smoke-trace-')) continue
      if (!processes.includes(message.process)) processes.push(message.process)
    }
    out.processes = processes
    out.steps = STEPS.filter(hasStep)
    const windows = []
    for (const message of messages) {
      if (message.process !== 'client') continue
      if (typeof message.name === 'string' && message.name.startsWith('smoke-trace-')) continue
      if (!windows.includes(message.window)) windows.push(message.window)
    }
    out.clientWindows = windows
    const ids = bootIds()
    out.bootCount = ids.length
    out.clientMissing = ids.filter((id) => !hasClientRow(id))
    out.clientLoader = hasClientLoader()
    const web = messages.find((message) => message.process === 'host' && message.kind === 'service' && message.name === 'webServer' && message.state === 'up')
    out.webSeq = web ? web.seq : undefined
    out.snapshotPlugins = messages.filter((message) => message.snapshot === true && message.kind === 'plugin').length
    out.snapshotServices = messages.filter((message) => message.snapshot === true && message.kind === 'service').length
    if (reader !== undefined) {
      try { await reader.cancel() } catch { /* the stream is already closed */ }
    }
  }
  return JSON.stringify(out)
})()`
}

function traceReason(result) {
  const rules = [
    [result.status === 200, `status ${String(result.status)}`],
    [String(result.type ?? '').startsWith('text/event-stream'), `content type ${String(result.type)}`],
    [result.seqOk === true, 'seq out of order'],
    [result.found === true, `no host service webServer up in ${String(result.count)} messages`],
    [result.page === 200 && String(result.pageType ?? '').startsWith('text/html'), `page status ${String(result.page)}`],
    [result.postEmpty === 200 && result.postBad === 400, `post status ${String(result.postEmpty)},${String(result.postBad)}`],
    [result.postMixed === 400, `post mixed status ${String(result.postMixed)}`],
    [result.postGood === 200 && result.added === 2, `post good status ${String(result.postGood)} added ${String(result.added)}`],
    [result.leak === false, 'mixed batch added a message'],
    [result.echoMain === true && result.echoClient === true && result.echoSeq === true, `posted messages not in stream ${String(result.echoMain)},${String(result.echoClient)},${String(result.echoSeq)}`],
    [['host', 'main', 'client'].every((name) => Array.isArray(result.processes) && result.processes.includes(name)), `processes ${String(result.processes)}`],
    [Array.isArray(result.steps) && result.steps.length === 5, `main steps ${String(result.steps)}`],
    [Array.isArray(result.clientWindows) && result.clientWindows.length === 1 && result.clientWindows[0] === 'main', `client windows ${String(result.clientWindows)}`],
    [result.bootCount > 0 && Array.isArray(result.clientMissing) && result.clientMissing.length === 0, `client rows missing ${String(result.clientMissing?.length)} of ${String(result.bootCount)}: ${String(result.clientMissing?.[0])}`],
    [result.clientLoader === true, 'no client service loader up'],
  ]
  for (let index = 0; index < rules.length; index += 1) {
    if (rules[index][0]) continue
    if (typeof result.error === 'string' && result.error !== '' && index >= 3) return `error ${result.error}`
    return rules[index][1]
  }
  return undefined
}

async function checkTrace(page, deadline) {
  let reason = 'missing'
  while (Date.now() < deadline) {
    const tryDeadline = Math.min(deadline, Date.now() + 15_000)
    try {
      const value = await evaluate(page.webSocketDebuggerUrl, traceReadExpression(), tryDeadline, true)
      note(`trace try=${String(value)}`)
      if (typeof value === 'string') {
        const result = JSON.parse(value)
        const next = traceReason(result)
        if (next === undefined) return checkTracePage(deadline)
        reason = next
      }
    } catch (error) {
      note(`trace evaluate error=${error instanceof Error ? error.message : 'unknown'}`)
    }
    if (Date.now() >= deadline) break
    await delay(500)
  }
  return `trace: ${reason}`
}

function tracePageExpression() {
  return `JSON.stringify((() => {
  const rows = [...document.querySelectorAll('tr[data-trace-row]')].filter((row) => !row.dataset.name.startsWith('smoke-trace-'))
  const processes = [...new Set(rows.map((row) => row.dataset.process))]
  const opened = rows.some((row) => row.dataset.process === 'main' && row.dataset.kind === 'step'
    && row.dataset.name === 'trace-window-open' && row.textContent.includes('trace-window-open'))
  return { rows: rows.length, processes, opened }
})())`
}
async function checkTracePage(deadline) {
  let reason = 'no page dsh-app://app/trace'
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${String(rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) })
      const targets = response.ok ? await response.json() : []
      const trace = Array.isArray(targets)
        ? targets.find((target) => target?.type === 'page' && target.url === 'dsh-app://app/trace' && typeof target.webSocketDebuggerUrl === 'string')
        : undefined
      if (trace !== undefined) {
        const result = JSON.parse(String(await evaluate(trace.webSocketDebuggerUrl, tracePageExpression(), Math.min(deadline, Date.now() + 5000))))
        note(`trace page=${JSON.stringify(result)}`)
        if (['main', 'host', 'client'].every((name) => result.processes.includes(name)) && result.opened === true) return undefined
        reason = `rows ${String(result.rows)} processes ${result.processes.join(',')} opened ${String(result.opened)}`
      }
    } catch (error) {
      note(`trace page error=${error instanceof Error ? error.message : 'unknown'}`)
    }
    await delay(500)
  }
  return `trace page: ${reason}`
}

function stripRowLine(line) {
  const hash = line.indexOf('#')
  return (hash === -1 ? line : line.slice(0, hash)).trim()
}

function readRowLists(folder) {
  const hostLines = readFileSync(join(folder, 'rows.host.txt'), 'utf8').split('\n').map(stripRowLine).filter((line) => line !== '')
  const client = new Set(readFileSync(join(folder, 'rows.client.txt'), 'utf8').split('\n').map(stripRowLine).filter((line) => line !== ''))
  const host = new Set()
  for (const line of hostLines) {
    const pending = /^(\S+) pending (\S+)$/.exec(line)
    if (pending !== null) {
      host.add(`${pending[1]}=pending(${pending[2]})`)
      continue
    }
    if (/^\S+$/.test(line)) {
      host.add(`${line}=active`)
      continue
    }
    return { bad: line, host, client }
  }
  return { host, client }
}

function isRootHostRow(row) {
  return row.id === 'include' && row.name === 'cordis:include'
}

function keptHostRows(rows) {
  return rows.filter((row) => !isRootHostRow(row) && row.disabled !== true)
}

function hostKey(row) {
  return typeof row.id === 'string' && row.id.startsWith('include:') ? row.optionsId : `name:${row.name}`
}

function stateWord(row) {
  const state = row.state
  if (state === 0) return `pending(${(row.missing ?? []).join(',')})`
  if (state === 1) return 'loading'
  if (state === 2) return 'active'
  if (state === 3) return 'failed'
  if (state === 4) return 'disposed'
  if (state === 5) return 'unloading'
  if (state === null) return 'nofiber'
  return `state${String(state)}`
}

function hostItem(row) {
  return `${hostKey(row)}=${stateWord(row)}`
}

function diffSets(actual, expected) {
  const extra = [...actual].filter((item) => !expected.has(item)).sort()
  const missing = [...expected].filter((item) => !actual.has(item)).sort()
  if (extra.length === 0 && missing.length === 0) return undefined
  const extraText = extra.length === 0 ? 'none' : extra.join(' ')
  const missingText = missing.length === 0 ? 'none' : missing.join(' ')
  return `extra ${extraText}, missing ${missingText}`
}

function compareHostSnapshot(file, folder) {
  const lists = readRowLists(folder)
  if (lists.bad !== undefined) return `rows list: bad line ${lists.bad}`
  const rows = JSON.parse(readFileSync(file, 'utf8'))
  if (!Array.isArray(rows)) return 'host rows: snapshot is not an array'
  const diff = diffSets(new Set(keptHostRows(rows).map((row) => hostItem(row))), lists.host)
  return diff === undefined ? undefined : `host rows: ${diff}`
}

function cdpSession(url, deadline) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const waiting = new Map()
    let next = 0
    const timer = setTimeout(() => {
      socket.close()
      for (const item of waiting.values()) item.reject(new Error('debugger timeout'))
      reject(new Error('debugger timeout'))
    }, Math.max(1, deadline - Date.now()))
    socket.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          next += 1
          const id = next
          socket.send(JSON.stringify({ id, method, params }))
          return new Promise((done, fail) => { waiting.set(id, { resolve: done, reject: fail }) })
        },
        close() {
          clearTimeout(timer)
          socket.close()
        },
      })
    })
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data))
      const item = waiting.get(message.id)
      if (item === undefined) return
      waiting.delete(message.id)
      if (message.error) item.reject(new Error(message.error.message ?? 'cdp error'))
      else if (message.result?.exceptionDetails) {
        const details = message.result.exceptionDetails
        item.reject(new Error(details.exception?.description ?? details.text ?? 'evaluate failed'))
      }       else item.resolve(message.result)
    })
    socket.addEventListener('error', () => {
      clearTimeout(timer)
      for (const item of waiting.values()) item.reject(new Error('debugger connection failed'))
      reject(new Error('debugger connection failed'))
    })
  })
}

async function cdpCall(session, method, params) {
  try {
    return await session.send(method, params)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown'
    throw new Error(`${method}: ${message}`)
  }
}

async function withHostLoader(deadline, run) {
  let targets
  try {
    const response = await fetch(`http://127.0.0.1:${String(hostInspectPort)}/json/list`, { signal: AbortSignal.timeout(3000) })
    if (!response.ok) throw new Error(`status ${String(response.status)}`)
    targets = await response.json()
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown'
    throw new Error(`GET /json/list: ${message}`)
  }
  if (!Array.isArray(targets) || typeof targets[0]?.webSocketDebuggerUrl !== 'string') {
    throw new Error('GET /json/list: no target')
  }
  const session = await cdpSession(targets[0].webSocketDebuggerUrl, deadline)
  try {
    const proto = await cdpCall(session, 'Runtime.evaluate', { expression: 'Function.prototype' })
    const protoId = proto?.result?.objectId
    if (typeof protoId !== 'string') throw new Error('Runtime.evaluate: no objectId')
    const functions = await cdpCall(session, 'Runtime.queryObjects', { prototypeObjectId: protoId })
    const functionId = functions?.objects?.objectId
    if (typeof functionId !== 'string') throw new Error('Runtime.queryObjects: no objectId')
    const loaderProto = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: functionId,
      functionDeclaration: 'function () { const found = this.filter((fn) => fn.name === "Loader" && typeof fn.prototype?.showLog === "function" && typeof fn.prototype?.locate === "function"); if (found.length !== 1) throw new Error("Loader functions " + found.length); return found[0].prototype }',
    })
    const loaderProtoId = loaderProto?.result?.objectId
    if (typeof loaderProtoId !== 'string') throw new Error('Runtime.callFunctionOn: no Loader prototype')
    const loaders = await cdpCall(session, 'Runtime.queryObjects', { prototypeObjectId: loaderProtoId })
    const loaderId = loaders?.objects?.objectId
    if (typeof loaderId !== 'string') throw new Error('Runtime.queryObjects: no Loader objectId')
    return await run(session, loaderId)
  } finally {
    session.close()
  }
}

async function readHostSnapshot(deadline) {
  return withHostLoader(deadline, async (session, loaderId) => {
    const rows = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: loaderId,
      returnByValue: true,
      functionDeclaration: 'function () { if (this.length !== 1) throw new Error("Loader instances " + this.length); const loader = this[0]; return [...loader.entries()].map((e) => { const state = e.fiber?.state ?? null; return { id: e.id, optionsId: e.options.id, name: e.options.name, disabled: e.disabled, state, missing: state === 0 ? Object.keys(e.fiber.inject).filter((service) => e.fiber.ctx.get(service) === undefined).sort() : [] } }) }',
    })
    if (!Array.isArray(rows?.result?.value)) throw new Error('Runtime.callFunctionOn: host rows are not an array')
    return rows.result.value
  })
}

async function checkInstall(deadline) {
  const fixture = process.env.DSH_SMOKE_INSTALL ?? ''
  if (fixture === '') return 'install: empty DSH_SMOKE_INSTALL'
  if (!existsSync(fixture)) return `install: missing fixture ${fixture}`
  const spec = fixture.startsWith('file:') || fixture.includes(':') ? fixture : `file:${fixture}`
  const started = Date.now()
  const result = await withHostLoader(deadline, async (session, loaderId) => {
    const call = await cdpCall(session, 'Runtime.callFunctionOn', {
      objectId: loaderId,
      awaitPromise: true,
      returnByValue: true,
      arguments: [{ value: spec }],
      functionDeclaration: pinnedFunction(`async function (spec) {
        if (this.length !== 1) throw new Error("Loader instances " + this.length);
        const loader = this[0];
        const manager = loader.ctx?.get?.("pluginManager") ?? loader.ctx?.pluginManager;
        if (manager === undefined || typeof manager.installBundle !== "function") {
          throw new Error("no pluginManager on Loader ctx");
        }
        // The inspector call can inherit the hmr transaction store of host work in flight; leave it, as hmr.watchConfig does.
        const hmr = loader.ctx?.get?.("hmr");
        const install = await (hmr === undefined ? manager.installBundle(spec) : hmr.executing.exit(() => manager.installBundle(spec)));
        const marker = loader.ctx?.get?.("widgetRowsInstallMarker");
        return { install, marker: marker === undefined ? null : marker };
      }`),
    })
    if (call?.exceptionDetails) {
      const text = call.exceptionDetails.exception?.description
        ?? call.exceptionDetails.text
        ?? 'install call failed'
      throw new Error(String(text))
    }
    return call?.result?.value
  })
  note(`install ms=${String(Date.now() - started)} result=${JSON.stringify(result)}`)
  const install = result?.install
  if (install === undefined || typeof install !== 'object' || install === null) {
    return `install: bad result ${JSON.stringify(result)}`
  }
  if (install.application !== 'applied') {
    return `install: want applied got ${JSON.stringify(install)}`
  }
  if (result.marker !== 'ran') {
    return `install: plugin did not run marker=${JSON.stringify(result.marker)}`
  }
  return undefined
}

async function readClientRows(page, deadline) {
  let ids = []
  while (Date.now() < deadline) {
    try {
      const value = await evaluate(page.webSocketDebuggerUrl,
        'JSON.stringify((window.__DSH_BOOT__?.entries ?? []).map((entry) => entry.id))', deadline)
      const parsed = JSON.parse(String(value))
      if (Array.isArray(parsed)) {
        ids = parsed.map((id) => String(id))
        if (ids.length > 0) return ids
      }
    } catch (error) {
      note(`client rows error=${error instanceof Error ? error.message : 'unknown'}`)
    }
    if (Date.now() >= deadline) break
    await delay(250)
  }
  return ids
}

async function checkRows(page, deadline) {
  const lists = readRowLists(process.env.DSH_SMOKE_ROWS ?? '')
  if (lists.bad !== undefined) return `rows list: bad line ${lists.bad}`
  let rows
  let unsettled = []
  do {
    const started = Date.now()
    rows = await readHostSnapshot(deadline)
    note(`host rows read ms=${String(Date.now() - started)} count=${String(rows.length)}`)
    unsettled = keptHostRows(rows).filter((row) => row.state === 1 || row.state === 5)
    if (unsettled.length === 0 || Date.now() >= deadline) break
    await delay(500)
  } while (Date.now() < deadline)
  const save = process.env.DSH_SMOKE_ROWS_SAVE ?? ''
  if (save !== '') writeFileSync(save, JSON.stringify(rows))
  if (unsettled.length > 0) return `host rows: not settled ${unsettled.map((row) => hostItem(row)).sort().join(' ')}`
  const hostActual = new Set(keptHostRows(rows).map((row) => hostItem(row)))
  const client = await readClientRows(page, deadline)
  note(`host rows=${[...hostActual].sort().join(' ')}`)
  note(`client rows=${[...client].sort().join(' ')}`)
  const hostDiff = diffSets(hostActual, lists.host)
  if (hostDiff !== undefined) return `host rows: ${hostDiff}`
  const clientDiff = diffSets(new Set(client), lists.client)
  if (clientDiff !== undefined) return `client rows: ${clientDiff}`
  return undefined
}
