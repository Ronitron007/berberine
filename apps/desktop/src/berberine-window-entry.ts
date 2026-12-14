/**
 * The entry of one widget window of `apps/desktop/src/berberine-windows.ts`, and the document of its current load.
 * @module berberine-window-entry
 */
import type { BrowserWindow, WebContentsView } from 'electron'
import type { WidgetPageMode } from './berberine-origin.ts'
import type { WidgetBar } from './berberine-window-bar.ts'

/**
 * The main-frame document of the current load of a window (`agent_library.serving.failures`). Each new document has
 * its own render frame, so an event of the document that the load replaced does not count for it.
 */
export interface LoadDocument {
  readonly url: string
  readonly processId: number
  readonly routingId: number
  /** True after `did-frame-finish-load` of this render frame: the document loaded. */
  done: boolean
}

/** One open panel window and the page that it shows. */
export interface WidgetWindow {
  readonly window: BrowserWindow
  /** `page` for the built page of the slug, `shell` for the shared shell, `failed` for the shell with the notice. */
  mode: WidgetPageMode
  /** The stamp of the page link that the window shows, or undefined for no page link. */
  stamp: string | undefined
  /** The count of loads. The result of an older load is not used. */
  loads: number
  /** The last load whose failure the policy counted. Each load attempt counts one failure at most. */
  counted: number
  /** The times of the recent failures of the agent page. */
  failures: number[]
  /** The shown state that the Host gave (`main_widget.window_state`). A hidden window loads, but it does not show. */
  shown: boolean
  /** True after a load of the window ended: a Show can show it at once. */
  loaded?: true
  /** The place of the window in the default column. */
  readonly row: number
  /** The view of the page, under the header. Its webContents loads the page of the slug. */
  readonly page: WebContentsView
  /** The header over the top of the window (`window_manager.header`). */
  readonly bar: WidgetBar
  /**
   * True from a `will-move`, which comes only for a move by the operator, such as a drag area of the page. A move of
   * this module and a change of the displays set it false: on macOS, `moved` also comes for a move from code and for a
   * move of macOS (`window_manager.move`).
   */
  nativeMove: boolean
  /**
   * True after a `moved` of the move that `nativeMove` marks. Only then does a frame wait for the drop of the operator.
   * Thus a frame waits at most {@link NATIVE_MOVE_SETTLE_MS} after the last `moved`, when `nativeMoved` ends the mark. A
   * `will-move` with no `moved` never stops a frame (stale_move_mark_blocks_frames).
   */
  nativeMoving: boolean
  /** The timer that sends the end position of a move with a drag area of the page. */
  nativeMoveTimer?: ReturnType<typeof setTimeout>
  /** The main-frame document that committed after the current load began. An error page or a failed load clears it. */
  document?: LoadDocument | undefined
  /** After a rejection with errno -3: the check that runs when the window stops loading. */
  settle?: (() => void) | undefined
}
