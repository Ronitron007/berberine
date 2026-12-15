/**
 * The switcher part of the bar preload (`switcher.window` in `docs/specs/switcher.md`), as the dock part
 * (`berberine-dock-preload.ts`). The switcher window loads the switcher page of the shell build with the bar preload, and
 * only there does this part give the page its bridge, `berberineSwitcher`: the last state of Electron main and the
 * commands of the page. The header, the dock, and the widget pages never get it.
 * @module berberine-switcher-preload
 */
import { contextBridge, ipcRenderer } from 'electron'
import { parseSwitcherMessage, SWITCHER_PAGE_PATH, WIDGET_SWITCHER_IPC, type SwitcherMessage } from './berberine-switcher-protocol.ts'

/** The bridge of the switcher page. Each command names the open of the state that the page shows. */
export interface SwitcherBridge {
  /**
   * Call `listener` with the last state at once, when there is one, and with each next state.
   * @returns a function that ends the calls.
   */
  onState(listener: (message: SwitcherMessage) => void): () => void
  /** Move the selection: 1 to the next item, -1 to the item before. */
  step(session: number, step: 1 | -1): void
  /** Pick the selection, or the item of `slug` for a click. */
  pick(session: number, slug?: string): void
  /** Close the switcher with no pick. */
  close(session: number): void
}

/**
 * True when this preload runs in the switcher page: the file of the shell build on the origin `app`.
 * @param href - the URL of the document.
 */
export function isSwitcherPage(href: string): boolean {
  return href.startsWith(`dsh-app://app${SWITCHER_PAGE_PATH}`)
}

/** Give the switcher page its bridge. The page subscribes after its first render, so the last state waits for it. */
export function exposeSwitcher(): void {
  let last: SwitcherMessage | undefined
  const listeners = new Set<(message: SwitcherMessage) => void>()
  ipcRenderer.on(WIDGET_SWITCHER_IPC.state, (_event, value: unknown) => {
    const message = parseSwitcherMessage(value)
    if (message === undefined) return
    last = message
    for (const listener of listeners) listener(message)
  })
  const send = (command: object): void => { ipcRenderer.send(WIDGET_SWITCHER_IPC.command, command) }
  const bridge: SwitcherBridge = {
    onState: (listener) => {
      listeners.add(listener)
      if (last !== undefined) listener(last)
      return () => { listeners.delete(listener) }
    },
    step: (session, step) => { if (step === 1 || step === -1) send({ session, step }) },
    pick: (session, slug) => { send({ session, pick: typeof slug === 'string' ? slug : true }) },
    close: (session) => { send({ session, close: true }) },
  }
  contextBridge.exposeInMainWorld('berberineSwitcher', bridge)
}
