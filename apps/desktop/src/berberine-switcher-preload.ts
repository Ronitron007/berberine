import { contextBridge, ipcRenderer } from 'electron'
import { parseSwitcherMessage, SWITCHER_PAGE_PATH, WIDGET_SWITCHER_IPC, type SwitcherMessage } from './berberine-switcher-protocol.ts'

export interface SwitcherBridge {
  onState(listener: (message: SwitcherMessage) => void): () => void
  step(session: number, step: 1 | -1): void
  pick(session: number, slug?: string): void
  close(session: number): void
}

export function isSwitcherPage(href: string): boolean {
  return href.startsWith(`dsh-app://app${SWITCHER_PAGE_PATH}`)
}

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
