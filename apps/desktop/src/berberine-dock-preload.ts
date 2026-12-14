/**
 * The dock part of the bar preload (`dock.window` in `docs/specs/dock.md`). The dock window loads the dock page of the
 * shell build with the bar preload, and only there does this part give the page its bridge, `berberineDock`: the last
 * state of Electron main, the click on an item, and the right click on an item. The header and the widget pages never get it: a header page is a
 * `data:` URL, and a widget page has no preload.
 * @module berberine-dock-preload
 */
import { contextBridge, ipcRenderer } from 'electron'
import { DOCK_PAGE_PATH, parseDockMessage, WIDGET_DOCK_IPC, type DockMessage } from './berberine-dock-protocol.ts'

/** The bridge of the dock page. */
export interface DockBridge {
  /**
   * Call `listener` with the last state at once, when there is one, and with each next state.
   * @returns a function that ends the calls.
   */
  onState(listener: (message: DockMessage) => void): () => void
  /** Ask Electron main to open the window of the item of `slug`. */
  open(slug: string): void
  /** Ask Electron main to show the menu of the item of `slug` at the mouse point (`dock.window.menu`). */
  menu(slug: string): void
}

/**
 * True when this preload runs in the dock page: the file of the shell build on the origin `app`.
 * @param href - the URL of the document.
 */
export function isDockPage(href: string): boolean {
  return href.startsWith(`dsh-app://app${DOCK_PAGE_PATH}`)
}

/** Give the dock page its bridge. The page subscribes after its first render, so the last state waits for it. */
export function exposeDock(): void {
  let last: DockMessage | undefined
  const listeners = new Set<(message: DockMessage) => void>()
  ipcRenderer.on(WIDGET_DOCK_IPC.state, (_event, value: unknown) => {
    const message = parseDockMessage(value)
    if (message === undefined) return
    last = message
    for (const listener of listeners) listener(message)
  })
  const bridge: DockBridge = {
    onState: (listener) => {
      listeners.add(listener)
      if (last !== undefined) listener(last)
      return () => { listeners.delete(listener) }
    },
    open: (slug) => { if (typeof slug === 'string') ipcRenderer.send(WIDGET_DOCK_IPC.command, { open: slug }) },
    menu: (slug) => { if (typeof slug === 'string') ipcRenderer.send(WIDGET_DOCK_IPC.command, { menu: slug }) },
  }
  contextBridge.exposeInMainWorld('berberineDock', bridge)
}
