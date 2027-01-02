import { contextBridge, ipcRenderer } from 'electron'
import { WIDGET_BACK_IPC, type BackCommand } from './berberine-window-back-protocol.ts'

const send = (command: BackCommand): void => { ipcRenderer.send(WIDGET_BACK_IPC.command, command) }

export function exposeBack(): void {
  contextBridge.exposeInMainWorld('berberineBack', { ready: () => { send('ready') }, done: () => { send('done') } })
}

export function exposeFlip(): void {
  contextBridge.exposeInMainWorld('berberineFlip', {
    onStage: (listener: (stage: unknown) => void) => { ipcRenderer.on(WIDGET_BACK_IPC.stage, (_event, stage: unknown) => { listener(stage) }) },
    onGo: (listener: () => void) => { ipcRenderer.on(WIDGET_BACK_IPC.go, () => { listener() }) },
    drawn: () => { send('drawn') },
  })
}
