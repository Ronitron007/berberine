import { contextBridge, ipcRenderer } from 'electron'
import { DOCK_PAGE_PATH, parseDockMessage, WIDGET_DOCK_IPC, type DockMessage } from './berberine-dock-protocol.ts'

export interface DockBridge {
  onState(listener: (message: DockMessage) => void): () => void
  open(slug: string): void
  menu(slug: string): void
}

export function isDockPage(href: string): boolean {
  return href.startsWith(`dsh-app://app${DOCK_PAGE_PATH}`)
}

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
