import { contextBridge, ipcRenderer } from 'electron'
import { parseBackTurn, WIDGET_BACK_IPC, type BackCommand, type BackTurn } from './berberine-window-back-protocol.ts'

export interface BackBridge {
  onTurn(listener: (turn: BackTurn) => void): () => void
  ready(): void
  turning(): void
  done(): void
}

export function exposeBack(): void {
  const listeners = new Set<(turn: BackTurn) => void>()
  ipcRenderer.on(WIDGET_BACK_IPC.turn, (_event, value: unknown) => {
    const turn = parseBackTurn(value)
    if (turn === undefined) return
    for (const listener of listeners) listener(turn)
  })
  const send = (command: BackCommand): void => { ipcRenderer.send(WIDGET_BACK_IPC.command, command) }
  const bridge: BackBridge = {
    onTurn: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    ready: () => { send('ready') },
    turning: () => { send('turning') },
    done: () => { send('done') },
  }
  contextBridge.exposeInMainWorld('berberineBack', bridge)
}
